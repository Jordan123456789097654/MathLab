import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SHAPE, openStore } from "../../db.js";

// Stands in for PostgreSQL: keeps the records table in a Map that outlives each store.
function fakePool(table, writes = []) {
	async function query(sql, args = []) {
		if (sql.startsWith("SELECT")) {
			const rows = [...table.values()].map((r) => ({ ...r, data: JSON.parse(r.json) }));
			rows.sort((a, b) => (a.scope < b.scope ? -1 : a.scope > b.scope ? 1 : a.pos - b.pos));
			return { rows };
		}
		if (sql.trim().startsWith("INSERT")) {
			for (let i = 0; i < args.length; i += 4) {
				const [scope, key, pos, json] = args.slice(i, i + 4);
				writes.push(scope);
				table.set(scope + "|" + key, { scope, key, pos, json });
			}
		}
		if (sql.startsWith("DELETE")) table.delete(args[0] + "|" + args[1]);
		return { rows: [] };
	}
	return { query, on() {}, async connect() { return { query, release() {} }; }, async end() {} };
}

const open = (table, writes) => openStore("postgres://test", { createPool: () => fakePool(table, writes) });

async function restart(db) {
	const table = new Map();
	const first = await open(table);
	await first.load();
	await first.save(db);
	await first.close();
	return (await open(table)).load();
}

test("data that used to vanish survives a restart", async () => {
	const db = {
		banAppeals: [{ id: "apl_1", username: "a", status: "pending" }],
		supportChats: [{ id: "s1", user: "a", messages: [{ text: "hi" }] }],
		leaderboards: { snake: [{ username: "a", score: 5, at: 1 }], "2048": [] },
		osSync: { a: { data: { theme: "dark" }, updatedAt: 1 } },
		webhooks: { "mod-logs": { url: "https://example.test/hook", enabled: true } },
		proxyThrottles: { users: { a: { throttled: true } }, domains: ["example.test"] },
		autoBackups: [{ id: "b2", at: 2, snapshot: { users: {} } }, { id: "b1", at: 1, snapshot: { users: {} } }],
		ai: {
			logs: [{ id: "l1" }], modActions: [{ id: "m1" }], reportReviews: [{ id: "r1" }],
			chatModeration: { enabled: false, sensitivity: "balanced" },
		},
		chatV2: {
			automod: { customPhrases: ["x"], burstLimit: 9 }, customEmojis: [{ id: "e1", name: "yay" }],
			scheduledMessages: [{ id: "m1", sendAt: 99 }], roles: [{ id: "r1" }],
		},
	};
	assert.deepEqual(await restart(db), db);
});

test("a section nobody listed in SHAPE is still saved, updated and removed", async () => {
	const table = new Map();
	const store = await open(table);
	const db = { brandNew: { a: 1 }, chatV2: { alsoNew: [1, 2] } };
	await store.save(db);
	assert.deepEqual(await (await open(table)).load(), db);
	db.brandNew.a = 2;
	delete db.chatV2.alsoNew;
	await store.save(db);
	assert.deepEqual(await (await open(table)).load(), { brandNew: { a: 2 } });
});

test("unchanged data, including backup snapshots, is not rewritten", async () => {
	const table = new Map();
	const writes = [];
	const db = { autoBackups: [{ id: "b1", snapshot: { users: {} } }], osSync: { a: { n: 1 } } };
	await (await open(table)).save(db);
	const store = await open(table, writes);
	const loaded = await store.load();
	await store.save(loaded);
	assert.deepEqual(writes, []);
	loaded.autoBackups.unshift({ id: "b2", snapshot: { users: {} } });
	loaded.autoBackups.length = 1;
	await store.save(loaded);
	assert.deepEqual((await (await open(table)).load()).autoBackups.map((b) => b.id), ["b2"]);
});

test("every section normalize() fills in is listed in SHAPE", () => {
	const src = fs.readFileSync(new URL("../../server.js", import.meta.url), "utf8");
	const body = src.slice(src.indexOf("function normalize("), src.indexOf("function defaultBellSchedule("));
	const roots = [...body.matchAll(/^\t\t([a-zA-Z0-9]+):/gm)].map((m) => m[1]);
	assert.ok(roots.length > 20);
	const listed = new Set(Object.keys(SHAPE).map((s) => s.split(".")[0]));
	assert.deepEqual(roots.filter((r) => !listed.has(r)), []);
});

test("a failed transaction rejects saves and readiness, then retries on the next save", async () => {
	const table = new Map();
	const pool = fakePool(table);
	const connect = pool.connect.bind(pool);
	let fail = true;
	let rolledBack = false;
	pool.connect = async () => {
		const client = await connect();
		const query = client.query.bind(client);
		client.query = async (sql, args) => {
			if (sql === "ROLLBACK") rolledBack = true;
			if (sql.trim().startsWith("INSERT") && fail) throw new Error("database unavailable");
			return query(sql, args);
		};
		return client;
	};
	const store = await openStore("postgres://test", { createPool: () => pool });
	await store.load();
	const db = { users: { alice: { name: "Alice" } } };
	await assert.rejects(store.save(db), /database unavailable/);
	await assert.rejects(store.flush(), /database unavailable/);
	await assert.rejects(store.ready(), /database unavailable/);
	assert.equal(rolledBack, true);
	fail = false;
	await store.save(db);
	assert.deepEqual(await (await open(table)).load(), db);
	await store.close();
});

test("changes to an existing backup are persisted", async () => {
	const table = new Map();
	const store = await open(table);
	await store.load();
	const db = { autoBackups: [{ id: "b1", snapshot: { users: {} } }] };
	await store.save(db);
	db.autoBackups[0].snapshot.users.alice = { name: "Alice" };
	await store.save(db);
	assert.deepEqual(await (await open(table)).load(), db);
	await store.close();
});
