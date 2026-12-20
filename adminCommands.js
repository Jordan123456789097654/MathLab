// Admin terminal commands for managing MathLabOS. The terminal checks that the caller is an
// administrator, and that the terminal is switched on, before any command here runs.
//
// Rules for every command in this file:
//   - Output never includes passwords, session tokens, session IDs or file contents.
//   - Actions on accounts need a reason. The reason goes to the access log and the user.
//   - Administrator accounts are never changed from the terminal.
//   - The audit log records the command name only (not its output).
import crypto from "node:crypto";
import * as railway from "./railway.js";
import { keyStatus } from "./ai.js";
import { maskWebhookUrl } from "./lib/webhooks.js";

const MAX_OUTPUT = 8000;
const NAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const REASON_MAX = 300;
const APP_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

// Shown by the "help" command. Keep in step with the commands below.
export const COMMAND_HELP = [
	"status                       uptime, Node version, memory",
	"logs                         last 200 in-memory error log entries",
	"version                      MathLabOS version",
	"env                          which settings are configured (names only, never values)",
	"stats                        counts of accounts, chat, direct messages, forum and store",
	"online                       accounts with a session seen in the last 5 minutes",
	"users [all|admins|mods|suspended|banned|muted]",
	"user <name>                  one account's details",
	"sessions                     active sign-in sessions",
	"storage                      file storage used and the largest accounts",
	"audit [n]                    last n audit entries (default 20, max 50)",
	"accesslog [n]                last n admin access records (default 20, max 50)",
	"crashes [n]                  last n crash reports (codes and app names)",
	"killlist                     apps force-closed for everyone",
	"kill <appId> <reason>        force-close an app for everyone",
	"unkill <appId> <reason>      allow an app again",
	"maintenance [on|off] [why]   show or change maintenance mode",
	"announce <text>|clear        set or clear the site announcement",
	"mute <name> <minutes> <why>  mute an account in chat (0 minutes unmutes)",
	"unmute <name> <reason>       remove a chat mute",
	"suspend <name> <reason>      block an account from using MathLabOS",
	"unsuspend <name> <reason>    lift a suspension",
	"signout <name> <reason>      end all of an account's sessions",
	"mod <name> <reason>          make an account a chat moderator",
	"unmod <name> <reason>        remove chat moderator rights",
	"ban <name> <reason>          ban an account (ends sessions, blocks sign-in)",
	"unban <name> <reason>        lift a ban",
	"chatpurge PURGE              delete all chat messages except pinned ones",
	"railway status               the latest Railway deployments of this server",
	"railway deploys [n]          last n deployments (default 5, max 20)",
	"railway logs [n]             last n log lines from the latest deployment (default 50, max 200)",
	"railway restart RESTART      restart the server on Railway (the site is down for a moment)",
	"resetpw <name> <reason>      issue a temporary password (shown once here); the user must change it",
	"signins                      sign-ins in the last hour and the last 24 hours",
	"feedback [n]                 last n feedback messages (default 10, max 50)",
	"contacts [n]                 last n contact-form messages (default 10, max 50)",
	"reports                      open chat and direct-message reports, and store submissions waiting",
	"store pending                apps waiting for approval",
	"store feature <appId> on|off show or hide an app in the store's featured row",
	"store remove <appId> <reason> take an app out of the store",
	"config                       site settings that are safe to show (no secrets)",
	"ai flags                     AI safety flags this week, open ones, and counts by category",
	"ai keys                      Groq keys: which are cooling down and when they reset (keys are masked)",
	"webhook list                 show Discord webhook channels, status, and masked URLs",
	"webhook set <ch> <url>       set a Discord webhook URL for a channel and enable it",
	"webhook set-many <ch>=<url> ...  set and enable multiple webhooks at once (also: setmany, bulk)",
	"webhook test <ch>            send a test Discord embed and report HTTP status",
	"webhook enable|disable <ch>  enable or disable a webhook channel",
	"webhook clear <ch>           clear a webhook URL and disable it",
];

export const COMMAND_NAMES = [
	"version", "env", "stats", "online", "users", "user", "sessions", "storage", "audit", "accesslog",
	"crashes", "killlist", "kill", "unkill", "maintenance", "announce", "mute", "unmute", "suspend",
	"unsuspend", "signout", "mod", "unmod", "chatpurge", "help",
	"railway", "resetpw", "signins", "feedback", "contacts", "reports", "store", "config", "ai", "webhook",
];

function clip(text) {
	return text.length > MAX_OUTPUT ? text.slice(0, MAX_OUTPUT) + "\n… (output shortened)" : text;
}

function countArg(value, fallback, max) {
	if (value === undefined || value === "") return fallback;
	const n = Number(value);
	if (!Number.isInteger(n) || n < 1) throw new Error("Give a whole number of 1 or more.");
	return Math.min(n, max);
}

function when(ts) {
	return ts ? new Date(ts).toISOString().replace("T", " ").slice(0, 19) : "never";
}

export function createAdminCommands(ctx) {
	const { getDb, saveDb, isAdminAccount, audit, purgeChat, resetPassword, webhooks } = ctx;
	const VERSION = '0.1 "Chalkboard"';
	let currentActor = "";
	let queue = Promise.resolve();

	function db() {
		const d = getDb();
		d.adminOs ??= {};
		d.adminOs.accessLog ??= [];
		d.adminOs.killList ??= [];
		d.adminOs.crashReports ??= [];
		return d;
	}

	// Splits "name rest of the text" into the account name and the reason, and validates both.
	function nameAndReason(arg) {
		const m = (arg || "").match(/^(\S+)(?:\s+(.+))?$/s);
		if (!m) throw new Error("Give an account name and a reason.");
		const target = m[1].toLowerCase();
		if (!NAME_RE.test(target)) throw new Error("Bad username.");
		const reason = (m[2] || "").trim();
		if (!reason) throw new Error("A reason is required.");
		return { target, reason: reason.slice(0, REASON_MAX) };
	}

	function account(name) {
		const u = db().users[name];
		if (!u) throw new Error("No such user.");
		return u;
	}

	// Refuses to change an administrator account from the terminal.
	function changeable(name) {
		if (isAdminAccount(name)) throw new Error("Administrator accounts cannot be changed from the terminal.");
	}

	function writeAccess(admin, target, action, reason) {
		const d = db();
		d.adminOs.accessLog.unshift({ id: crypto.randomBytes(8).toString("hex"), admin, target, action, reason, at: Date.now() });
		if (d.adminOs.accessLog.length > 2000) d.adminOs.accessLog.length = 2000;
		const user = d.users[target];
		if (user) {
			user.notices ??= [];
			user.notices.unshift({
				id: crypto.randomBytes(8).toString("hex"),
				from: "admin",
				text: `An administrator performed "${action}" on your account. Reason: ${reason}`,
				at: Date.now(),
			});
			if (user.notices.length > 100) user.notices.length = 100;
		}
	}

	function dropSessions(name) {
		for (const [key, s] of Object.entries(db().sessions)) if (s.email === name) delete db().sessions[key];
	}

	// Applies one change to an account, logs it, notifies the user and saves.
	function accountAction(actor, arg, action, change) {
		const { target, reason } = nameAndReason(arg);
		changeable(target);
		const user = account(target);
		change(user, target);
		writeAccess(actor, target, action, reason);
		saveDb();
		return `${action} ${target}: done. Logged, and the user has been told.`;
	}

	function summary(name) {
		const u = db().users[name];
		const role = isAdminAccount(name) ? "admin" : u.role === "mod" ? "moderator" : "user";
		return `${name}  role=${role}  suspended=${!!u.suspended}  banned=${!!u.banned}  chatMuted=${(u.chatMutedUntil || 0) > Date.now()}  joined=${when(u.createdAt)}  lastSignIn=${when(u.lastSignInAt)}`;
	}

	const handlers = {
		help: () => COMMAND_HELP.join("\n"),

		version: () => `MathLabOS ${VERSION}`,

		env: () => {
			const names = ["PORT", "HOST", "DATA_DIR", "DATABASE_URL", "DATABASE_SSL", "PUBLIC_ORIGIN", "ADMIN_USERNAMES", "FILES_POOL_BYTES"];
			return names.map((n) => `${n.padEnd(18)} ${process.env[n] ? "set" : "not set"}`).join("\n") + "\n(values are never shown)";
		},

		stats: () => {
			const d = db();
			return [
				`accounts          ${Object.keys(d.users).length}`,
				`chat messages     ${(d.chat?.messages || []).length}`,
				`direct messages   ${(d.dm?.messages || []).length} in ${Object.keys(d.dm?.threads || {}).length} conversations`,
				`forum topics      ${Object.keys(d.forum?.topics || {}).length}`,
				`store apps        ${Object.keys(d.store?.apps || {}).length}`,
				`file items        ${Object.keys(d.files?.items || {}).length}`,
				`active sessions   ${Object.values(d.sessions).filter((s) => s.expires > Date.now()).length}`,
			].join("\n");
		},

		online: () => {
			const cutoff = Date.now() - 5 * 60 * 1000;
			const names = new Set(Object.values(db().sessions).filter((s) => (s.lastSeen || 0) > cutoff).map((s) => s.email));
			return `${names.size} account(s) seen in the last 5 minutes${names.size ? ": " + [...names].join(", ") : ""}`;
		},

		users: (arg) => {
			const filter = (arg || "all").toLowerCase();
			const d = db();
			const now = Date.now();
			const names = Object.keys(d.users).sort().filter((name) => {
				const u = d.users[name];
				if (filter === "admins") return isAdminAccount(name);
				if (filter === "mods") return !isAdminAccount(name) && u.role === "mod";
				if (filter === "suspended") return !!u.suspended;
				if (filter === "banned") return !!u.banned;
				if (filter === "muted") return (u.chatMutedUntil || 0) > now;
				if (filter === "all") return true;
				throw new Error("Filters: all, admins, mods, suspended, banned, muted.");
			});
			if (!names.length) return "No accounts match.";
			return names.slice(0, 100).map(summary).join("\n") + (names.length > 100 ? `\n… ${names.length - 100} more` : "");
		},

		user: (arg) => {
			const name = (arg || "").trim().toLowerCase();
			if (!NAME_RE.test(name)) throw new Error("Usage: user <name>");
			account(name);
			const d = db();
			const sessions = Object.values(d.sessions).filter((s) => s.email === name && s.expires > Date.now()).length;
			const bytes = Object.values(d.files?.items || {})
				.filter((i) => i.owner === name && i.type === "file" && !i.trashedAt)
				.reduce((sum, i) => sum + (i.size || 0), 0);
			const u = d.users[name];
			return [
				summary(name),
				`sessions=${sessions}  storageBytes=${bytes}  storageLimit=${d.adminOs.userLimits?.[name]?.bytes ?? "shared pool"}`,
				`chatBanned=${!!u.chatBanned}  notices=${(u.notices || []).length}`,
			].join("\n");
		},

		sessions: () => {
			const now = Date.now();
			const live = Object.values(db().sessions).filter((s) => s.expires > now);
			return `${live.length} active session(s) across ${new Set(live.map((s) => s.email)).size} account(s).`;
		},

		storage: () => {
			const d = db();
			const usage = {};
			let total = 0;
			for (const item of Object.values(d.files?.items || {})) {
				if (item.owner && item.type === "file" && !item.trashedAt) {
					usage[item.owner] = (usage[item.owner] || 0) + (item.size || 0);
					total += item.size || 0;
				}
			}
			const pool = parseInt(process.env.FILES_POOL_BYTES ?? "", 10) || 5 * 1024 * 1024 * 1024;
			const top = Object.entries(usage).sort((a, b) => b[1] - a[1]).slice(0, 10);
			return [
				`used ${total} of ${pool} bytes (${((total / pool) * 100).toFixed(1)}%)`,
				...top.map(([name, bytes]) => `${name.padEnd(22)} ${bytes}`),
			].join("\n");
		},

		audit: (arg) => {
			const n = countArg(arg, 20, 50);
			return (getDb().audit || []).slice(0, n).map((e) => `${when(e.at)}  ${e.actor}  ${e.action}  ${e.target || ""}`).join("\n") || "No audit entries.";
		},

		accesslog: (arg) => {
			const n = countArg(arg, 20, 50);
			return db().adminOs.accessLog.slice(0, n).map((e) => `${when(e.at)}  ${e.admin}  ${e.action}  ${e.target}  (${e.reason})`).join("\n") || "No access records.";
		},

		crashes: (arg) => {
			const n = countArg(arg, 20, 50);
			return db().adminOs.crashReports.slice(0, n).map((c) => `${when(c.at)}  ${c.account}  ${c.appId}  ${c.code}  ${c.message}`).join("\n") || "No crash reports.";
		},

		killlist: () => db().adminOs.killList.map((k) => `${k.appId}  by ${k.killedBy}  ${when(k.at)}  (${k.reason})`).join("\n") || "No apps are force-closed.",

		kill: (arg) => {
			const m = (arg || "").match(/^(\S+)\s+(.+)$/s);
			if (!m || !APP_ID_RE.test(m[1])) throw new Error("Usage: kill <appId> <reason>");
			const appId = m[1];
			const reason = m[2].trim().slice(0, REASON_MAX);
			const d = db();
			d.adminOs.killList = d.adminOs.killList.filter((k) => k.appId !== appId);
			d.adminOs.killList.push({ id: crypto.randomBytes(8).toString("hex"), appId, reason, killedBy: currentActor, at: Date.now() });
			if (d.adminOs.killList.length > 200) d.adminOs.killList.splice(0, d.adminOs.killList.length - 200);
			writeAccess(currentActor, "app:" + appId, "kill", reason);
			saveDb();
			return `${appId} is force-closed for everyone.`;
		},

		unkill: (arg) => {
			const m = (arg || "").match(/^(\S+)\s+(.+)$/s);
			if (!m || !APP_ID_RE.test(m[1])) throw new Error("Usage: unkill <appId> <reason>");
			const appId = m[1];
			const reason = m[2].trim().slice(0, REASON_MAX);
			const d = db();
			d.adminOs.killList = d.adminOs.killList.filter((k) => k.appId !== appId);
			writeAccess(currentActor, "app:" + appId, "unkill", reason);
			saveDb();
			return `${appId} is allowed again.`;
		},

		maintenance: (arg) => {
			const d = getDb();
			const [word, ...rest] = (arg || "").trim().split(/\s+/);
			if (!word) {
				return `maintenance ${d.config.maintenance ? "ON" : "off"}${d.config.maintenanceUntil ? "  expected back " + when(d.config.maintenanceUntil) : ""}`;
			}
			if (word !== "on" && word !== "off") throw new Error("Usage: maintenance [on|off] [reason]");
			if (word === "on") {
				d.config.maintenance = true;
			} else {
				d.config.maintenance = false;
				d.config.maintenanceUntil = null;
			}
			const reason = rest.join(" ").trim().slice(0, REASON_MAX) || "no reason given";
			audit(currentActor, "maintenance-" + word, reason);
			saveDb();
			return `Maintenance mode is now ${word.toUpperCase()}.`;
		},

		announce: (arg) => {
			const d = getDb();
			if (!arg) throw new Error("Usage: announce <text> | announce clear");
			d.config.announcement = arg === "clear" ? "" : arg.slice(0, 300);
			audit(currentActor, "announcement", arg === "clear" ? "cleared" : "set");
			saveDb();
			return arg === "clear" ? "Announcement cleared." : "Announcement set.";
		},

		mute: (arg) => {
			const m = (arg || "").match(/^(\S+)\s+(\d+)\s+(.+)$/s);
			if (!m) throw new Error("Usage: mute <name> <minutes> <reason>");
			const minutes = Math.max(0, Math.min(10080, Number(m[2])));
			const { target, reason } = nameAndReason(`${m[1]} ${m[3]}`);
			changeable(target);
			const user = account(target);
			user.chatMutedUntil = minutes > 0 ? Date.now() + minutes * 60 * 1000 : 0;
			writeAccess(currentActor, target, minutes ? `mute ${minutes} min` : "unmute", reason);
			saveDb();
			return minutes ? `${target} is muted in chat for ${minutes} minute(s).` : `${target} is unmuted.`;
		},

		unmute: (arg) => accountAction(currentActor, arg, "unmute", (user) => {
			user.chatMutedUntil = 0;
		}),

		suspend: (arg) => accountAction(currentActor, arg, "suspend", (user, target) => {
			user.suspended = true;
			dropSessions(target);
		}),

		unsuspend: (arg) => accountAction(currentActor, arg, "unsuspend", (user) => {
			user.suspended = false;
		}),

		signout: (arg) => accountAction(currentActor, arg, "sign-out", (user, target) => {
			dropSessions(target);
		}),

		mod: (arg) => accountAction(currentActor, arg, "make-mod", (user) => {
			user.role = "mod";
		}),

		unmod: (arg) => accountAction(currentActor, arg, "remove-mod", (user) => {
			user.role = "user";
		}),

		railway: async (arg) => {
				const [sub = "status", ...rest] = (arg || "").trim().split(/\s+/);
				const tail = rest.join(" ");
				if (!railway.railwayConfigured()) {
					throw new Error("Railway is not set up on this server. Set RAILWAY_API_TOKEN, RAILWAY_SERVICE_ID and RAILWAY_ENVIRONMENT_ID.");
				}
				if (sub === "status" || sub === "deploys") {
					const list = await railway.deployments(sub === "status" ? 3 : countArg(tail, 5, 20));
					if (!list.length) return "No deployments found.";
					return list.map((d) => `${when(Date.parse(d.createdAt))}  ${d.status.padEnd(10)} ${d.id.slice(0, 8)}`).join("\n");
				}
				if (sub === "logs") {
					const lines = await railway.logs(countArg(tail, 50, 200));
					return lines.join("\n") || "No log lines.";
				}
				if (sub === "restart") {
					if (tail !== "RESTART") throw new Error("Type railway restart RESTART to confirm. The site is down for a moment.");
					const ok = await railway.restart();
					return ok ? "Restart requested on Railway. The site will be back in about a minute." : "Railway did not confirm the restart.";
				}
				throw new Error("Usage: railway status | deploys [n] | logs [n] | restart RESTART");
			},

			resetpw: (arg) => {
				const { target, reason } = nameAndReason(arg);
				changeable(target);
				account(target);
				const temporary = resetPassword(target);
				dropSessions(target);
				writeAccess(currentActor, target, "reset-password", reason);
				saveDb();
				return `Temporary password for ${target}: ${temporary}\nThey must choose a new password at their next sign-in. Shown only here. Logged, and the user has been told.`;
			},

			signins: () => {
				const now = Date.now();
				const list = getDb().signIns || [];
				const hour = list.filter((t) => now - t < 60 * 60 * 1000).length;
				const day = list.filter((t) => now - t < 24 * 60 * 60 * 1000).length;
				return `sign-ins in the last hour: ${hour}\nsign-ins in the last 24 hours: ${day}`;
			},

			feedback: (arg) => {
				const n = countArg(arg, 10, 50);
				return (getDb().feedback || []).slice(-n).reverse()
					.map((f) => `${when(f.createdAt)}  ${f.from || "?"}  ${String(f.message || "").replace(/\s+/g, " ").slice(0, 200)}`)
					.join("\n") || "No feedback.";
			},

			contacts: (arg) => {
				const n = countArg(arg, 10, 50);
				return (getDb().contacts || []).slice(0, n)
					.map((c) => {
						const who = c.user || c.from || c.email || c.name || "?";
						const preview = c.subject ? `[${c.subject}] ${c.messages?.[0]?.text || ""}` : (c.messages?.[0]?.text || c.message || "");
						return `${when(c.createdAt || c.at)}  ${who}  ${String(preview).replace(/\s+/g, " ").slice(0, 200)}`;
					})
					.join("\n") || "No contact messages.";
			},

			reports: () => {
				const d = getDb();
				const chatOpen = (d.chat?.reports || []).filter((r) => r.status === "open" || (!r.status && !r.resolved)).length;
				const chatV2Open = (d.chatV2?.reports || []).filter((r) => r.status === "open").length;
				const dmOpen = (d.dm?.reports || []).filter((r) => r.status === "open" || (!r.status && !r.resolved)).length;
				const extOpen = (d.reports || []).filter((r) => r.status === "open").length;
				const forumOpen = (d.forum?.reports || []).filter((r) => r.status !== "dismissed").length;
				const waiting = Object.values(d.store?.apps || {}).filter((a) => a.status === "pending").length;
				return [
					`chat v2 reports open:    ${chatV2Open}`,
					`legacy chat reports:     ${chatOpen}`,
					`direct message reports:  ${dmOpen}`,
					`extension reports open:  ${extOpen}`,
					`forum reports:           ${forumOpen}`,
					`store apps waiting:      ${waiting}`,
				].join("\n");
			},

			store: (arg) => {
				const [sub = "", appId = "", choice = "", ...rest] = (arg || "").trim().split(/\s+/);
				const apps = getDb().store?.apps || {};
				if (sub === "pending") {
					const list = Object.values(apps).filter((a) => a.status === "pending");
					return list.map((a) => `${a.id}  ${a.name}  v${a.version}  by ${a.submittedBy}`).join("\n") || "No apps are waiting for approval.";
				}
				if (sub === "feature") {
					if (!APP_ID_RE.test(appId) || !apps[appId]) throw new Error("Usage: store feature <appId> on|off");
					if (choice !== "on" && choice !== "off") throw new Error("Usage: store feature <appId> on|off");
					apps[appId].featured = choice === "on";
					writeAccess(currentActor, "app:" + appId, choice === "on" ? "feature" : "unfeature", "store featured row");
					saveDb();
					return `${apps[appId].name} is ${choice === "on" ? "featured" : "no longer featured"}.`;
				}
				if (sub === "remove") {
					const reason = [choice, ...rest].filter(Boolean).join(" ").trim().slice(0, REASON_MAX);
					if (!APP_ID_RE.test(appId) || !apps[appId]) throw new Error("Usage: store remove <appId> <reason>");
					if (!reason) throw new Error("A reason is required.");
					apps[appId].status = "removed";
					apps[appId].featured = false;
					apps[appId].rejectionReason = reason;
					writeAccess(currentActor, "app:" + appId, "store-remove", reason);
					saveDb();
					return `${apps[appId].name} is removed from the store.`;
				}
				throw new Error("Usage: store pending | store feature <appId> on|off | store remove <appId> <reason>");
			},

			ai: (arg) => {
				const sub = (arg || "").trim();
				if (sub === "keys") {
					const keys = keyStatus();
					if (!keys.length) return "No Groq keys are set (GROQ_API_KEYS).";
					const now = Date.now();
					return keys.map((k) => `key ${k.number}  ${k.hint}  ${k.coolingUntil ? "cooling down until " + when(k.coolingUntil) : "ready"}`).join("\n");
				}
				if (sub === "flags") {
					const flags = getDb().ai?.flags || [];
					const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
					const week = flags.filter((f) => f.at >= weekAgo);
					const open = flags.filter((f) => !f.resolved).length;
					const byCategory = {};
					for (const f of week) byCategory[f.category] = (byCategory[f.category] || 0) + 1;
					const lines = [`flagged this week: ${week.length}`, `open (not reviewed): ${open}`];
					for (const [cat, n] of Object.entries(byCategory).sort((a, b) => b[1] - a[1])) lines.push(`  ${cat.padEnd(26)} ${n}`);
					return lines.join("\n");
				}
				throw new Error("Usage: ai flags | ai keys");
			},

			config: () => {
				const c = getDb().config || {};
				const limits = c.limits || {};
				return [
					`maintenance       ${c.maintenance ? "ON" : "off"}`,
					`announcement      ${c.announcement ? String(c.announcement).slice(0, 80) : "(none)"}`,
					`login per 15 min  ${limits.loginPer15Min ?? 30} per network`,
				].join("\n");
			},

			chatpurge: (arg) => {
			if (arg !== "PURGE") throw new Error("Type chatpurge PURGE to confirm. This deletes chat messages except pinned ones.");
			const removed = purgeChat(currentActor);
			return `Chat purged: ${removed} message(s) removed. Pinned messages were kept.`;
		},

			webhook: async (arg) => {
				if (!webhooks) throw new Error("Webhooks subsystem is not configured.");
				const CHANNEL_ALIASES = {
					ai: "ai-logs",
					"ai-logs": "ai-logs",
					app: "app-logs",
					"app-logs": "app-logs",
					proxy: "proxy-logs",
					"proxy-logs": "proxy-logs",
					mod: "mod-logs",
					"mod-logs": "mod-logs",
					chat: "chat-logs",
					"chat-logs": "chat-logs",
					login: "login-logs",
					"login-logs": "login-logs",
					"ai-mod": "ai-mod-logs",
					aimod: "ai-mod-logs",
					"ai-moderation": "ai-mod-logs",
					ai_moderation: "ai-mod-logs",
					"ai-mod-logs": "ai-mod-logs",
				};
				const resolveChannel = (raw) => {
					const key = String(raw || "").trim().toLowerCase();
					return CHANNEL_ALIASES[key] || key;
				};

				const parts = String(arg || "").trim().split(/\s+/).filter(Boolean);
				const sub = (parts[0] || "").toLowerCase();
				if (!sub || sub === "list") {
					const cfg = webhooks.getConfig();
					const lines = webhooks.channels.map((ch) => {
						const c = cfg[ch] || { url: "", enabled: false };
						const status = c.enabled ? "ON " : "off";
						return `${ch.padEnd(12)} ${status}  ${maskWebhookUrl(c.url)}`;
					});
					return lines.join("\n");
				}
				if (sub === "set") {
					const ch = resolveChannel(parts[1]);
					const url = parts.slice(2).join(" ");
					if (!ch || !url) throw new Error("Usage: webhook set <channel> <url>");
					const res = webhooks.setWebhook(ch, url);
					return `Webhook ${ch} set and enabled (${maskWebhookUrl(res.url)}).`;
				}
				if (sub === "set-many" || sub === "setmany" || sub === "bulk") {
					const pairs = parts.slice(1);
					if (pairs.length === 0) {
						throw new Error("Usage: webhook set-many <channel>=<url> [<channel>=<url> ...]");
					}
					const lines = [];
					let succeeded = 0;
					let failed = 0;
					for (const token of pairs) {
						const eqIdx = token.indexOf("=");
						if (eqIdx <= 0 || eqIdx === token.length - 1) {
							failed += 1;
							lines.push(`  ✗ ${token}: invalid format (expected <channel>=<url>)`);
							continue;
						}
						const rawCh = token.slice(0, eqIdx);
						const url = token.slice(eqIdx + 1);
						const ch = resolveChannel(rawCh);
						try {
							const res = webhooks.setWebhook(ch, url);
							succeeded += 1;
							lines.push(`  ✓ ${ch} -> ${maskWebhookUrl(res.url)} (enabled)`);
						} catch (err) {
							failed += 1;
							lines.push(`  ✗ ${ch}: ${err.message}`);
						}
					}
					if (succeeded === 0) {
						throw new Error(`Failed to set webhooks:\n${lines.join("\n")}`);
					}
					return `Updated ${succeeded} webhook(s)${failed ? ` (${failed} failed)` : ""}:\n${lines.join("\n")}`;
				}
				if (sub === "test") {
					const ch = resolveChannel(parts[1]);
					if (!ch) throw new Error("Usage: webhook test <channel>");
					const result = await webhooks.testChannel(ch);
					if (!result.ok) {
						return `Webhook test for ${ch} returned HTTP ${result.status}.`;
					}
					return `Webhook test for ${ch} succeeded (HTTP ${result.status}).`;
				}
				if (sub === "enable" || sub === "disable") {
					const ch = resolveChannel(parts[1]);
					if (!ch) throw new Error(`Usage: webhook ${sub} <channel>`);
					const enabled = sub === "enable";
					webhooks.enableWebhook(ch, enabled);
					return `Webhook ${ch} ${enabled ? "enabled" : "disabled"}.`;
				}
				if (sub === "clear") {
					const ch = resolveChannel(parts[1]);
					if (!ch) throw new Error("Usage: webhook clear <channel>");
					webhooks.clearWebhook(ch);
					return `Webhook ${ch} cleared and disabled.`;
				}
				throw new Error("Usage: webhook list | set <ch> <url> | set-many <ch>=<url>... | test <ch> | enable <ch> | disable <ch> | clear <ch>");
			},
	};

	return {
		names: new Set(COMMAND_NAMES),
		// Runs one command. Returns the text to show. Throws an Error with a clear message on bad input.
		// Returns a promise. Commands run one at a time, so the admin recorded in the logs is always the one who ran the command.
		run(name, arg, actor) {
			const job = async () => {
				const fn = handlers[name];
				if (!fn) throw new Error("Unknown command: " + name);
				currentActor = actor;
				try {
					return clip(String(await fn(arg || "")));
				} finally {
					currentActor = "";
				}
			};
			const next = queue.then(job, job);
			queue = next.catch(() => {});
			return next;
		},
	};
}
