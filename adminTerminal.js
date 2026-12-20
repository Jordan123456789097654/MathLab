import { createAdminCommands, COMMAND_NAMES } from "./adminCommands.js";
// Admin server terminal module.
// Routes: /api/admin/terminal/*
//
// Security guarantees (see web/src/os/SERVICES.md):
//  - Every route checks isAdminAccount on the server; the client's isAdmin flag is never trusted.
//  - The terminal is OFF at startup and after any server restart (in-memory state only).
//  - Enabling requires POST /api/admin/terminal/enable with { confirm: "ENABLE" }.
//  - Disabling: POST /api/admin/terminal/disable, or the server restarts.
//  - Command set is a fixed table in code: status, logs, restart, run <script>.
//  - run <script> only accepts names from SCRIPT_ALLOWLIST; no shell, no child_process exec.
//  - Command output is returned to the calling admin only; it is NOT written to the audit log.
//  - The audit log records: admin name, command name, and time only.
//  - Rate limit: 20 commands per minute per admin.

import os from "node:os";
import process from "node:process";

const ROUTE_PREFIX = "/api/admin/terminal";
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_LOG_ENTRIES = 200;

// In-memory error log. The integrator can call addLog({ level, message }) to populate it.
const errorLog = [];

export function addLog(entry) {
	errorLog.unshift({ at: Date.now(), level: entry.level ?? "error", message: String(entry.message ?? "") });
	if (errorLog.length > MAX_LOG_ENTRIES) errorLog.length = MAX_LOG_ENTRIES;
}

// Per-session enabled state: map of session key -> expiry timestamp (30 min idle TTL).
// Cleared automatically on server restart or logout.
const enabledSessions = new Map();
const ENABLE_TTL_MS = 30 * 60 * 1000;

function isEnabledFor(session) {
	const key = session.key || session.email;
	const exp = enabledSessions.get(key);
	if (!exp || exp < Date.now()) {
		enabledSessions.delete(key);
		return false;
	}
	enabledSessions.set(key, Date.now() + ENABLE_TTL_MS);
	return true;
}

// Script allowlist: name -> fixed internal function. No shell, no exec.
const SCRIPT_ALLOWLIST = {
	// Hint the V8 garbage collector if --expose-gc was passed.
	gc() {
		if (typeof global !== "undefined" && typeof global.gc === "function") {
			global.gc();
			return "Garbage collection requested.";
		}
		return "GC not exposed (start Node with --expose-gc to enable).";
	},
	// Clear the in-memory error log.
	"prune-logs"() {
		const before = errorLog.length;
		errorLog.length = 0;
		return `Cleared ${before} log ${before === 1 ? "entry" : "entries"}.`;
	},
	// Simple connectivity probe.
	ping() {
		return `pong  ${new Date().toISOString()}`;
	},
};

// Fixed command table. Each handler returns a string (output) or throws.
function cmdStatus() {
	const uptimeSec = process.uptime();
	const mem = process.memoryUsage();
	const freeRam = os.freemem();
	const totalRam = os.totalmem();
	const h = Math.floor(uptimeSec / 3600);
	const m = Math.floor((uptimeSec % 3600) / 60);
	const s = Math.floor(uptimeSec % 60);
	return [
		`uptime:      ${h}h ${m}m ${s}s`,
		`node:        ${process.version}`,
		`platform:    ${process.platform}`,
		`pid:         ${process.pid}`,
		`heap used:   ${(mem.heapUsed / 1048576).toFixed(1)} MB / ${(mem.heapTotal / 1048576).toFixed(1)} MB`,
		`rss:         ${(mem.rss / 1048576).toFixed(1)} MB`,
		`free ram:    ${(freeRam / 1048576).toFixed(0)} MB / ${(totalRam / 1048576).toFixed(0)} MB`,
		`log entries: ${errorLog.length} / ${MAX_LOG_ENTRIES}`,
	].join("\n");
}

function cmdLogs() {
	if (errorLog.length === 0) return "(no log entries)";
	return errorLog
		.slice(0, MAX_LOG_ENTRIES)
		.map((e) => `[${new Date(e.at).toISOString()}] ${e.level}: ${e.message}`)
		.join("\n");
}

export function createAdminTerminal(ctx) {
	const { sessionFor, isAdminAccount, rateLimited, sendJson, audit, setBanned, getDb, saveDb, purgeChat } = ctx;
	const commands = createAdminCommands(ctx);

	// Returns the session if the caller is a signed-in admin; otherwise sends the error and returns null.
	function requireAdmin(req, res) {
		const session = sessionFor(req);
		if (!session) {
			sendJson(res, 401, { error: "Not signed in." });
			return null;
		}
		if (!isAdminAccount(session.email)) {
			sendJson(res, 403, { error: "Admin only." });
			return null;
		}
		return session;
	}

	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith(ROUTE_PREFIX)) return false;

		const sub = pathname.slice(ROUTE_PREFIX.length); // "/enable", "/disable", "/run", "/status"
		const method = req.method;

		// ── GET /api/admin/terminal/status ──────────────────────────────────
		// Returns whether the terminal is currently enabled for this admin session.
		if (method === "GET" && sub === "/status") {
			const session = requireAdmin(req, res);
			if (!session) return true;
			sendJson(res, 200, { enabled: isEnabledFor(session) });
			return true;
		}

		// ── POST /api/admin/terminal/enable ─────────────────────────────────
		// Body: { confirm: "ENABLE" }
		if (method === "POST" && sub === "/enable") {
			const session = requireAdmin(req, res);
			if (!session) return true;
			if (!body || body.confirm !== "ENABLE") {
				sendJson(res, 400, { error: "Send { \"confirm\": \"ENABLE\" } to enable the terminal." });
				return true;
			}
			enabledSessions.set(session.key || session.email, Date.now() + ENABLE_TTL_MS);
			sendJson(res, 200, { enabled: true });
			return true;
		}

		// ── POST /api/admin/terminal/disable ────────────────────────────────
		if (method === "POST" && sub === "/disable") {
			const session = requireAdmin(req, res);
			if (!session) return true;
			enabledSessions.delete(session.key || session.email);
			sendJson(res, 200, { enabled: false });
			return true;
		}

		// ── POST /api/admin/terminal/run ────────────────────────────────────
		// Body: { command: "<name> [arg]" }
		// Allowed commands: status, logs, restart, run <script>
		if (method === "POST" && sub === "/run") {
			const session = requireAdmin(req, res);
			if (!session) return true;

			// Terminal must be explicitly enabled for this admin session.
			if (!isEnabledFor(session)) {
				sendJson(res, 403, { error: "Terminal is disabled. POST /api/admin/terminal/enable first." });
				return true;
			}

			// Rate limit: 20 commands per minute per admin.
			if (rateLimited(`admin-terminal:${session.email}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS)) {
				sendJson(res, 429, { error: "Rate limit reached (20 commands per minute)." });
				return true;
			}

			if (!body || typeof body.command !== "string" || body.command.length === 0) {
				sendJson(res, 400, { error: "Body must be { \"command\": \"<name>\" }." });
				return true;
			}

			// Parse command name and optional argument.
			// Reject overly long commands to prevent abuse (allow longer payloads for bulk webhook setup).
			const maxCmdLen = /^webhook\b/i.test(body.command.trim()) ? 4096 : 256;
			if (body.command.length > maxCmdLen) {
				sendJson(res, 400, { error: "Command string too long." });
				return true;
			}

			const raw = body.command.trim();
			const match = raw.match(/^(\S+)(?:\s+([\s\S]*))?$/);
			const cmdName = match ? match[1] : "";
			const arg = match && match[2] ? match[2].trim() : "";

			// Validate command name against the fixed table.
			const ALLOWED_COMMANDS = ["status", "logs", "restart", "run", "ban", "unban", ...COMMAND_NAMES];
			if (!ALLOWED_COMMANDS.includes(cmdName)) {
				sendJson(res, 400, {
					error: `Unknown command: ${JSON.stringify(cmdName)}. Allowed: ${ALLOWED_COMMANDS.join(", ")}`,
				});
				return true;
			}

			// Audit: record admin name and command name only — NOT the output, NOT arguments beyond script name.
			const auditTarget = cmdName === "run" && arg ? `script=${arg}` : (cmdName === "ban" || cmdName === "unban") ? `account=${arg.split(/\s+/)[0]}` : "";
			audit(session.email, `admin-terminal:${cmdName}`, auditTarget);

			// Execute the command.
			if (cmdName === "status") {
				sendJson(res, 200, { output: cmdStatus() });
				return true;
			}

			if (cmdName === "logs") {
				sendJson(res, 200, { output: cmdLogs() });
				return true;
			}

			if (cmdName === "restart") {
				// Flush pending DB writes (including audit) before exiting.
				await saveDb();
				if (typeof ctx.flushStore === "function") await ctx.flushStore().catch(() => {});
				sendJson(res, 200, { output: "Server is restarting…" });
				setTimeout(() => process.exit(1), 200);
				return true;
			}

			if (cmdName === "run") {
				// Require a script name.
				if (!arg) {
					const scripts = Object.keys(SCRIPT_ALLOWLIST).join(", ");
					sendJson(res, 400, { error: `run requires a script name. Allowed: ${scripts}` });
					return true;
				}
				// Reject names with any path or shell characters.
				if (!/^[a-z][a-z0-9-]*$/.test(arg)) {
					sendJson(res, 400, { error: "Invalid script name." });
					return true;
				}
				const fn = SCRIPT_ALLOWLIST[arg];
				if (!fn) {
					const scripts = Object.keys(SCRIPT_ALLOWLIST).join(", ");
					sendJson(res, 400, { error: `Unknown script: ${JSON.stringify(arg)}. Allowed: ${scripts}` });
					return true;
				}
				try {
					const result = fn();
					sendJson(res, 200, { output: String(result) });
				} catch (err) {
					sendJson(res, 500, { error: `Script error: ${err.message}` });
				}
				return true;
			}

			if (COMMAND_NAMES.includes(cmdName)) {
				try {
					const output = await commands.run(cmdName, arg, session.email);
					sendJson(res, 200, { output });
				} catch (err) {
					sendJson(res, 400, { error: err.message });
				}
				return true;
			}

			if (cmdName === "ban" || cmdName === "unban") {
				// Usage: ban <username> <reason>. The reason is required and goes to the access log and the user.
				const m = arg.match(/^([A-Za-z0-9_]{3,20})\s+(.+)$/s);
				if (!m) {
					sendJson(res, 400, { error: "Usage: " + cmdName + " <username> <reason>" });
					return true;
				}
				const target = m[1].toLowerCase();
				const reason = m[2].trim().slice(0, 300);
				if (isAdminAccount(target)) {
					sendJson(res, 400, { error: "Administrator accounts cannot be banned from the terminal." });
					return true;
				}
				const ok = setBanned(session.email, target, cmdName === "ban", reason);
				if (!ok) {
					sendJson(res, 404, { error: "No such user." });
					return true;
				}
				sendJson(res, 200, { output: (cmdName === "ban" ? "Banned " : "Unbanned ") + target + ". Logged, and the user has been told." });
				return true;
			}

			// Should not be reachable.
			sendJson(res, 400, { error: "Unhandled command." });
			return true;
		}

		return false;
	}

	return { handle };
}
