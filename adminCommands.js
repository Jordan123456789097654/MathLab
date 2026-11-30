// Admin terminal commands for managing MathLabOS. The terminal checks that the caller is an
// administrator, and that the terminal is switched on, before any command here runs.
//
// Rules for every command in this file:
//   - Output never includes passwords, session tokens, session IDs or file contents.
//   - Actions on accounts need a reason. The reason goes to the access log and the user.
//   - Administrator accounts are never changed from the terminal.
//   - The audit log records the command name only (not its output).
import crypto from "node:crypto";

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
];

export const COMMAND_NAMES = [
	"version", "env", "stats", "online", "users", "user", "sessions", "storage", "audit", "accesslog",
	"crashes", "killlist", "kill", "unkill", "maintenance", "announce", "mute", "unmute", "suspend",
	"unsuspend", "signout", "mod", "unmod", "chatpurge", "help",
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
	const { getDb, saveDb, isAdminAccount, audit, purgeChat } = ctx;
	const VERSION = '0.1 "Chalkboard"';
	let currentActor = "";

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
			d.adminOs.killList.push({ id: crypto.randomBytes(8).toString("hex"), appId, reason, killedBy: currentActor, at: Date.now() });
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

		chatpurge: (arg) => {
			if (arg !== "PURGE") throw new Error("Type chatpurge PURGE to confirm. This deletes chat messages except pinned ones.");
			const removed = purgeChat(currentActor);
			return `Chat purged: ${removed} message(s) removed. Pinned messages were kept.`;
		},
	};

	return {
		names: new Set(COMMAND_NAMES),
		// Runs one command. Returns the text to show. Throws an Error with a clear message on bad input.
		run(name, arg, actor) {
			const fn = handlers[name];
			if (!fn) throw new Error("Unknown command: " + name);
			currentActor = actor;
			try {
				return clip(String(fn(arg || "")));
			} finally {
				currentActor = "";
			}
		},
	};
}
