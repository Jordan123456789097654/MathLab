// PostgreSQL storage.
//
// The server keeps its data in memory as one object (the same shape as before), and this module
// keeps Postgres in step with it. Each saved change is written as rows in one table, `records`:
//   scope = which part of the data (for example "users", "chat.messages")
//   key   = the record's name inside that part (username, id, or a content hash for plain lists)
//   pos   = position inside a list, so order is kept
//   data  = the record as JSONB
//
// save() writes only what changed since the last save, in one transaction. A failed save is kept
// and retried on the next save, so nothing is dropped silently.
import crypto from "node:crypto";
import pg from "pg";

// Which parts of the data are maps (keyed by name), lists (arrays), or single values.
export const SHAPE = {
	users: "map",
	codes: "map",
	sessions: "map",
	extensions: "map",
	reports: "list",
	audit: "list",
	signIns: "list",
	feedback: "list",
	contacts: "list",
	config: "single",
	"chat.messages": "list",
	"chat.reports": "list",
	"chat.files": "list",
	"chat.filter": "single",
	"chat.lastPurgeWeek": "single",
	"dm.threads": "map",
	"dm.messages": "list",
	"dm.reports": "list",
	"files.items": "map",
	"files.versions": "map",
	"files.links": "map",
	"store.apps": "map",
	"store.reviews": "map",
	"store.packages": "map",
	"ai.enabled": "single",
	"ai.defaultModel": "single",
	"ai.allowedModels": "single",
	"ai.systemPrompt": "single",
	"ai.dailyLimit": "single",
	"ai.temperature": "single",
	"ai.maxTokens": "single",
	"ai.allowScreenshare": "single",
	"ai.allowImages": "single",
	"ai.groqKeys": "list",
	"ai.blockedTopics": "list",
	"ai.chats": "map",
	"ai.settings": "map",
	"ai.flags": "list",
	"ai.usage": "map",
	"ai.presets": "map",
	"ai.resources": "map",
	"ai.blocked": "single",
	"forum.topics": "map",
	"forum.posts": "list",
	"forum.reports": "list",
	"adminOs.crashReports": "list",
	"adminOs.accessLog": "list",
	"adminOs.killList": "list",
	"browserState": "map",
	"adminOs.userLimits": "map",
	"chatV2.channels": "list",
	"chatV2.messages": "list",
	"chatV2.dmMessages": "list",
	"chatV2.dms": "map",
	"chatV2.files": "list",
	"chatV2.friends": "map",
	"chatV2.friendRequests": "list",
	"chatV2.reports": "list",
	"chatV2.auditLog": "list",
	"chatV2.mutes": "map",
	"chatV2.bans": "map",
	"chatV2.readReceipts": "map",
	"chatV2.followedThreads": "map",
	"chatV2.groups": "map",
	"chatV2.groupMessages": "list",
	"chatV2.events": "list",
	"chatV2.lastPurgeWeek": "single",
	blocklist: "list",
	bypassCode: "single",
	customPages: "list",
	"shop.items": "list",
	"shop.orders": "list",
	"shop.raffles": "list",
	"shop.ledger": "list",
	gameReports: "list",
	themes: "list",
	supportChats: "list",
	banAppeals: "list",
	autoBackups: "list",
	leaderboards: "map",
	osSync: "map",
	webhooks: "map",
	proxyThrottles: "single",
	"ai.logs": "list",
	"ai.modActions": "list",
	"ai.reportReviews": "list",
	"ai.chatModeration": "single",
	"chatV2.automod": "single",
	"chatV2.customEmojis": "list",
	"chatV2.scheduledMessages": "list",
	"chatV2.roles": "list",
};

const SHAPE_ROOTS = new Set(Object.keys(SHAPE).filter((s) => s.includes(".")).map((s) => s.split(".")[0]));

// Parts of the data that SHAPE does not list. They are stored whole, as single values, so a new
// feature's data still survives a restart when nobody remembered to add it to SHAPE.
export function unlistedScopes(db) {
	const out = [];
	for (const [root, value] of Object.entries(db)) {
		if (value === undefined || SHAPE[root]) continue;
		if (!SHAPE_ROOTS.has(root)) {
			out.push(root);
		} else if (value && typeof value === "object" && !Array.isArray(value)) {
			for (const [sub, v] of Object.entries(value)) {
				if (v !== undefined && !SHAPE[root + "." + sub]) out.push(root + "." + sub);
			}
		}
	}
	return out;
}

const SEP = "\u0000";

// PostgreSQL jsonb rejects NUL bytes (\u0000). Strip them defensively so one bad input can never wedge all saves.
function stripNul(v) {
	if (typeof v === "string") return v.includes("\u0000") ? v.replace(/\u0000/g, "") : v;
	if (Array.isArray(v)) {
		let changed = false;
		const out = v.map((x) => {
			const c = stripNul(x);
			if (c !== x) changed = true;
			return c;
		});
		return changed ? out : v;
	}
	if (v && typeof v === "object") {
		let changed = false;
		const out = {};
		for (const [k, val] of Object.entries(v)) {
			const ck = k.includes("\u0000") ? k.replace(/\u0000/g, "") : k;
			const cv = stripNul(val);
			if (ck !== k || cv !== val) changed = true;
			out[ck] = cv;
		}
		return changed ? out : v;
	}
	return v;
}

function getAt(obj, dotted) {
	return dotted.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function setAt(obj, dotted, value) {
	const parts = dotted.split(".");
	let o = obj;
	for (const k of parts.slice(0, -1)) {
		o[k] ??= {};
		o = o[k];
	}
	o[parts.at(-1)] = value;
}

// Stable JSON: keys sorted, so the same data always gives the same text.
function canonical(v) {
	if (Array.isArray(v)) return "[" + v.map((x) => canonical(x ?? null)).join(",") + "]";
	if (v && typeof v === "object") {
		return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
	}
	return JSON.stringify(v) ?? "null";
}

function listKey(item, seen) {
	if (item && typeof item === "object" && item.id !== undefined && item.id !== null) return "id:" + String(item.id);
	const h = crypto.createHash("sha1").update(canonical(item)).digest("hex");
	const n = seen.get(h) || 0;
	seen.set(h, n + 1);
	return "h:" + h + ":" + n;
}

function fingerprint(scope, pos, data) {
	return crypto.createHash("sha256").update(canonical([pos, data])).digest("hex");
}

// Turns the in-memory object into a flat map of records, each with a fingerprint and frozen JSON snapshot.
function flatten(db) {
	const out = new Map();
	const add = (scope, key, pos, data) => {
		const safeKey = String(key).replace(/\u0000/g, "");
		const clean = stripNul(data ?? null);
		const json = JSON.stringify(clean);
		out.set(scope + SEP + safeKey, { scope, key: safeKey, pos, json, fp: fingerprint(scope, pos, clean) });
	};
	for (const [scope, shape] of Object.entries(SHAPE)) {
		const value = getAt(db, scope);
		if (value === undefined) continue;
		if (shape === "map") {
			for (const [k, v] of Object.entries(value || {})) add(scope, k, 0, v);
		} else if (shape === "list") {
			const seen = new Map();
			(value || []).forEach((item, i) => add(scope, listKey(item, seen), i, item));
		} else {
			add(scope, "_", 0, value);
		}
	}
	for (const scope of unlistedScopes(db)) add(scope, "_", 0, getAt(db, scope));
	return out;
}

// createPool can be replaced in tests.
export async function openStore(connectionString, { createPool = (options) => new pg.Pool(options) } = {}) {
	if (!connectionString) {
		throw new Error("DATABASE_URL is not set. Add a PostgreSQL database and set DATABASE_URL (see README).");
	}
	// Optional local JSON file backend when DATABASE_URL=file:<path> (useful for local development/testing).
	if (connectionString.startsWith("file:")) {
		const fs = await import("node:fs");
		const path = await import("node:path");
		const filePath = connectionString.slice(5);
		const store = { empty: true };
		let chain = Promise.resolve();
		let lastSave = chain;
		let dirty = false;
		let latestDb = null;
		store.load = async function load() {
			if (!fs.existsSync(filePath)) {
				store.empty = true;
				return {};
			}
			const raw = fs.readFileSync(filePath, "utf8");
			store.empty = !raw.trim();
			return store.empty ? {} : JSON.parse(raw);
		};
		async function writeFileOnce(dbObj) {
			fs.mkdirSync(path.dirname(filePath), { recursive: true });
			const tmp = filePath + ".tmp";
			fs.writeFileSync(tmp, JSON.stringify(stripNul(dbObj)), "utf8");
			fs.renameSync(tmp, filePath);
		}
		store.save = function save(dbObj) {
			latestDb = dbObj;
			if (dirty) return lastSave;
			dirty = true;
			const job = chain.then(async () => {
				dirty = false;
				if (latestDb) await writeFileOnce(latestDb);
			});
			lastSave = job;
			chain = job.catch((err) => console.error("File database save failed:", err.message));
			return job;
		};
		store.flush = () => lastSave;
		store.ready = () => lastSave;
		store.close = async () => { await chain; };
		return store;
	}
	const pool = createPool({
		connectionString,
		max: 4,
		connectionTimeoutMillis: 10000,
		ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" } : undefined,
	});
	pool.on("error", (err) => console.error("Database connection error:", err.message));
	await pool.query(`
		CREATE TABLE IF NOT EXISTS records (
			scope text NOT NULL,
			key text NOT NULL,
			pos integer NOT NULL DEFAULT 0,
			data jsonb NOT NULL,
			PRIMARY KEY (scope, key)
		)`);

	// Fingerprints of what is currently stored, so save() can tell what changed.
	let saved = new Map();
		let chain = Promise.resolve();
	let lastSave = chain;
	let dirty = false;
	let latestDb = null;
	const store = { empty: true };

	// Reads everything back into one object. Missing parts are left for the caller to fill in.
	store.load = async function load() {
		const { rows } = await pool.query("SELECT scope, key, pos, data FROM records ORDER BY scope, pos, key");
		const db = {};
		saved = new Map();
		store.empty = rows.length === 0;
		for (const r of rows) {
			// Unlisted parts are stored as one "_" row. Any other unlisted row is left over from a removed feature.
			const shape = SHAPE[r.scope] || (r.key === "_" ? "single" : null);
			if (!shape) continue;
			saved.set(r.scope + SEP + r.key, fingerprint(r.scope, r.pos, r.data));
			if (shape === "single") {
				setAt(db, r.scope, r.data);
				continue;
			}
			if (getAt(db, r.scope) === undefined) setAt(db, r.scope, shape === "list" ? [] : {});
			const container = getAt(db, r.scope);
			if (shape === "list") container.push(r.data);
			else container[r.key] = r.data;
		}
		return db;
	};

	async function flushOnce(db) {
		const current = flatten(db);
		const upserts = [];
		const deletes = [];
		for (const [id, rec] of current) if (saved.get(id) !== rec.fp) upserts.push([id, rec]);
		for (const id of saved.keys()) if (!current.has(id)) deletes.push(id);
		if (upserts.length === 0 && deletes.length === 0) return;

		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			for (let offset = 0; offset < upserts.length; offset += 100) {
				const batch = upserts.slice(offset, offset + 100);
				const values = [];
				const slots = batch.map(([, rec], i) => {
					values.push(rec.scope, rec.key, rec.pos, rec.json);
					const n = i * 4;
					return `($${n + 1}, $${n + 2}, $${n + 3}, $${n + 4}::jsonb)`;
				});
				await client.query(`INSERT INTO records (scope, key, pos, data) VALUES ${slots.join(", ")}
					ON CONFLICT (scope, key) DO UPDATE SET pos = EXCLUDED.pos, data = EXCLUDED.data`, values);
			}
			for (const id of deletes) {
				const sepIdx = id.indexOf(SEP);
				const scope = id.slice(0, sepIdx);
				const key = id.slice(sepIdx + 1);
				await client.query("DELETE FROM records WHERE scope = $1 AND key = $2", [scope, key]);
			}
			await client.query("COMMIT");
		} catch (err) {
			await client.query("ROLLBACK").catch(() => {});
			throw err;
		} finally {
			client.release();
		}
		for (const [id, rec] of upserts) saved.set(id, rec.fp);
		for (const id of deletes) saved.delete(id);
	}

	// Coalesces rapid save() calls so bursts don't queue redundant full-DB walks.
	store.save = function save(db) {
		latestDb = db;
		if (dirty) return lastSave;
		dirty = true;
		const job = chain.then(async () => {
			dirty = false;
			if (latestDb) await flushOnce(latestDb);
		});
		lastSave = job;
		chain = job.catch((err) => console.error("Database save failed:", err.message));
		return job;
	};

	// Resolves once every queued save has finished.
	store.flush = () => lastSave;
	store.ready = async () => { await lastSave; await pool.query("SELECT 1"); };

	store.close = async () => {
		await chain;
		await pool.end();
	};

	return store;
}
