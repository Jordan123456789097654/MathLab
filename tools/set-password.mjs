// Sets or resets an account's password directly in the PostgreSQL database, and can make it an admin.
//
// Usage:
//   DATABASE_URL=postgres://... node tools/set-password.mjs <username> <new-password> [--admin]
//
// Creates the account if it does not exist. Passwords must be at least 8 characters.
import crypto from "node:crypto";
import { openStore } from "../db.js";

const args = process.argv.slice(2);
const makeAdmin = args.includes("--admin");
const [rawName, password] = args.filter((a) => a !== "--admin");

if (!rawName || !password) {
	console.error("Usage: node tools/set-password.mjs <username> <new-password> [--admin]");
	process.exit(1);
}
if (password.length < 8 || password.length > 128) {
	console.error("Passwords must be 8 to 128 characters.");
	process.exit(1);
}

const store = await openStore(process.env.DATABASE_URL);
const db = await store.load();
db.users = db.users || {};
db.sessions = db.sessions || {};
db.audit = db.audit || [];

const name = rawName.trim().toLowerCase();
const salt = crypto.randomBytes(16).toString("hex");
const hash = crypto.scryptSync(password, salt, 64).toString("hex");
const now = Date.now();

const user = db.users[name] || { email: name, createdAt: now, state: null };
user.password = { salt, hash };
if (makeAdmin) user.role = "admin";
db.users[name] = user;

// Signs the account out everywhere, so the new password is the only way in.
for (const [key, s] of Object.entries(db.sessions)) if (s.email === name) delete db.sessions[key];

db.audit.unshift({ at: now, actor: "set-password tool", action: "password-set", target: name });

await store.save(db);
await store.close();

console.log(`Password set for "${name}"${makeAdmin ? " (admin)" : ""}. You can now sign in.`);
