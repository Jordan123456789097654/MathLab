// Direct module tests for chat.js: pin permissions, mention validation/counts,
// reply validation, search length limit and result cap, edit/delete permissions.
// Run with: node tools/test-chat.mjs
import { createChat } from "../chat.js";

let passed = 0;
let failed = 0;

function assert(label, cond, detail = "") {
	if (cond) {
		console.log("  PASS", label);
		passed++;
	} else {
		console.error("  FAIL", label, detail || "");
		failed++;
	}
}

// ---- minimal stub context ----
function makeCtx() {
	const db = {
		users: {
			alice: { email: "alice", role: "user" },
			bob:   { email: "bob",   role: "user" },
			carol: { email: "carol", role: "mod"  },
		},
		chat: { messages: [], reports: [], filter: [], files: [], lastPurgeWeek: null },
	};
	const ctx = {
		getDb: () => db,
		saveDb: () => {},
		sessionFor: (req) => req._session,
		isModerator: (n) => db.users[n]?.role === "mod" || db.users[n]?.role === "admin",
		isAdminAccount: (n) => db.users[n]?.role === "admin",
		audit: () => {},
		rateLimited: () => false,
		sendJson: (res, status, body) => { res._status = status; res._body = body; return true; },
		dataDir: ".",
		dmMember: () => false,
	};
	return { db, ctx };
}

function makeReq(method, url, session, body = null) {
	return {
		method,
		url,
		_session: session,
		headers: { origin: "", host: "localhost", "x-forwarded-for": "" },
		socket: { remoteAddress: "127.0.0.1" },
		_body: body,
	};
}

function makeRes() { return { _status: null, _body: null }; }

function session(email) { return { email, status: "approved" }; }

// ---- Pin permissions ----
console.log("\n--- Pin permissions ---");
{
	const { db, ctx } = makeCtx();
	const chat = createChat(ctx);

	// Seed a message from alice
	const msgId = "a".repeat(12);
	db.chat.messages.push({
		id: msgId, author: "alice", text: "hello", createdAt: Date.now(),
		editedAt: null, replyTo: null, reactions: {}, pinned: false,
		deleted: false, hidden: false, mentions: [], attachments: [],
	});

	// alice (author) can pin her own message
	const r1 = makeRes();
	await chat.handle(makeReq("POST", `/api/chat/${msgId}/pin`, session("alice")), r1, `/api/chat/${msgId}/pin`, null);
	assert("author can pin own message", r1._status === 200);

	// bob (non-author, non-mod) cannot pin
	db.chat.messages[0].pinned = false;
	const r2 = makeRes();
	await chat.handle(makeReq("POST", `/api/chat/${msgId}/pin`, session("bob")), r2, `/api/chat/${msgId}/pin`, null);
	assert("non-author non-mod cannot pin", r2._status === 403);

	// carol (mod) can pin any message
	const r3 = makeRes();
	await chat.handle(makeReq("POST", `/api/chat/${msgId}/pin`, session("carol")), r3, `/api/chat/${msgId}/pin`, null);
	assert("mod can pin any message", r3._status === 200);

	// unauthenticated gets 401
	const r4 = makeRes();
	await chat.handle(makeReq("POST", `/api/chat/${msgId}/pin`, null), r4, `/api/chat/${msgId}/pin`, null);
	assert("unauthenticated cannot pin (401)", r4._status === 401);
}

// ---- Mention validation and unread count ----
console.log("\n--- Mention validation & unread count ---");
{
	const { db, ctx } = makeCtx();
	const chat = createChat(ctx);

	// Post mentioning alice (real) and "ghost" (non-existent user)
	const r1 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("bob")),
		r1, "/api/chat", { text: "Hey @alice and @ghost!", replyTo: null, attachments: [] }
	);
	assert("post with mentions succeeds (201)", r1._status === 201);
	const msg = r1._body.message;
	assert("valid @alice mention included", (msg.mentions || []).includes("alice"));
	assert("non-existent @ghost mention excluded", !(msg.mentions || []).includes("ghost"));
	assert("alice's chatMentionCount incremented to 1", db.users.alice.chatMentionCount === 1);
	assert("bob's count not incremented (self-mention excluded)", !db.users.bob.chatMentionCount);

	// Self-mention: bob mentions himself — should not increment his own count
	const r2 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("bob")),
		r2, "/api/chat", { text: "Look @bob here", replyTo: null, attachments: [] }
	);
	assert("self-mention does not increment own count", !db.users.bob.chatMentionCount);

	// Edit adds a new mention: bob (author) edits to also mention carol
	const editId = r1._body.message.id;
	const r3 = makeRes();
	await chat.handle(
		makeReq("PUT", `/api/chat/${editId}`, session("bob")),
		r3, `/api/chat/${editId}`, { text: "Hey @alice and @carol too!" }
	);
	assert("edit succeeds for author", r3._status === 200);
	assert("carol gets mention count on edit (newly added)", db.users.carol.chatMentionCount === 1);
	assert("alice not double-incremented (was already in prevMentions)", db.users.alice.chatMentionCount === 1);
}

// ---- Mention count reset on read ----
console.log("\n--- Mention count reset on read ---");
{
	const { db, ctx } = makeCtx();
	db.users.alice.chatMentionCount = 5;
	const chat = createChat(ctx);

	const r1 = makeRes();
	await chat.handle(makeReq("POST", "/api/chat/read", session("alice")), r1, "/api/chat/read", null);
	assert("POST /api/chat/read returns 200", r1._status === 200);
	assert("chatMentionCount reset to 0", db.users.alice.chatMentionCount === 0);

	// GET /api/chat includes mentionCount field
	db.users.alice.chatMentionCount = 3;
	const r2 = makeRes();
	await chat.handle(makeReq("GET", "/api/chat", session("alice")), r2, "/api/chat", null);
	assert("GET /api/chat includes mentionCount", r2._body.mentionCount === 3);
}

// ---- Reply validation ----
console.log("\n--- Reply validation ---");
{
	const { db, ctx } = makeCtx();
	const chat = createChat(ctx);

	// Post original message
	const r1 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("alice")),
		r1, "/api/chat", { text: "original", replyTo: null, attachments: [] }
	);
	const originalId = r1._body.message.id;
	assert("original message posted (201)", r1._status === 201);

	// Valid reply to existing message
	const r2 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("bob")),
		r2, "/api/chat", { text: "valid reply", replyTo: originalId, attachments: [] }
	);
	assert("reply to existing message succeeds", r2._status === 201);
	assert("reply stores author of original", r2._body.message.replyTo?.author === "alice");
	assert("reply stores truncated text of original", r2._body.message.replyTo?.text === "original");

	// Reply to non-existent id — silently sets replyTo null
	const r3 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("bob")),
		r3, "/api/chat", { text: "orphaned reply", replyTo: "ffffffffffff", attachments: [] }
	);
	assert("reply to nonexistent id still posts (201)", r3._status === 201);
	assert("replyTo is null when target not found", r3._body.message.replyTo === null);

	// Reply to deleted message — also sets replyTo null
	db.chat.messages.find((m) => m.id === originalId).deleted = true;
	const r4 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("bob")),
		r4, "/api/chat", { text: "reply to deleted", replyTo: originalId, attachments: [] }
	);
	assert("replyTo is null when target is deleted", r4._body.message.replyTo === null);
}

// ---- Search: length limit and result cap ----
console.log("\n--- Search ---");
{
	const { db, ctx } = makeCtx();
	const chat = createChat(ctx);

	// Seed 10 messages
	for (let i = 0; i < 10; i++) {
		db.chat.messages.push({
			id: String(i).padStart(12, "0"), author: "alice", text: `findme message ${i}`,
			createdAt: Date.now() + i, editedAt: null, replyTo: null, reactions: {},
			pinned: false, deleted: false, hidden: false, mentions: [], attachments: [],
		});
	}

	// Search hits
	const r1 = makeRes();
	await chat.handle(
		makeReq("GET", "/api/chat/search?q=findme", session("alice")),
		r1, "/api/chat/search", null
	);
	assert("search returns matching results", r1._status === 200 && r1._body.results.length === 10);

	// No match
	const r2 = makeRes();
	await chat.handle(
		makeReq("GET", "/api/chat/search?q=zzznomatch", session("alice")),
		r2, "/api/chat/search", null
	);
	assert("search with no match returns empty array", r2._status === 200 && r2._body.results.length === 0);

	// Query too long (>200 chars) → 400
	const r3 = makeRes();
	await chat.handle(
		makeReq("GET", `/api/chat/search?q=${"x".repeat(201)}`, session("alice")),
		r3, "/api/chat/search", null
	);
	assert("query over 200 chars returns 400", r3._status === 400);

	// Query exactly 200 chars → ok
	const r4 = makeRes();
	await chat.handle(
		makeReq("GET", `/api/chat/search?q=${"x".repeat(200)}`, session("alice")),
		r4, "/api/chat/search", null
	);
	assert("query of exactly 200 chars is allowed", r4._status === 200);
}

// ---- Edit and delete permissions (preserved) ----
console.log("\n--- Edit/delete permissions (preserved) ---");
{
	const { db, ctx } = makeCtx();
	const chat = createChat(ctx);

	const r1 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("alice")),
		r1, "/api/chat", { text: "editable", replyTo: null, attachments: [] }
	);
	const msgId = r1._body.message.id;

	// non-author cannot edit
	const r2 = makeRes();
	await chat.handle(
		makeReq("PUT", `/api/chat/${msgId}`, session("bob")),
		r2, `/api/chat/${msgId}`, { text: "hacked" }
	);
	assert("non-author cannot edit (403)", r2._status === 403);

	// author can edit
	const r3 = makeRes();
	await chat.handle(
		makeReq("PUT", `/api/chat/${msgId}`, session("alice")),
		r3, `/api/chat/${msgId}`, { text: "edited" }
	);
	assert("author can edit own message (200)", r3._status === 200);

	// non-author non-mod cannot delete
	const r4 = makeRes();
	await chat.handle(
		makeReq("DELETE", `/api/chat/${msgId}`, session("bob")),
		r4, `/api/chat/${msgId}`, null
	);
	assert("non-author non-mod cannot delete (403)", r4._status === 403);

	// mod can delete
	const r5 = makeRes();
	await chat.handle(
		makeReq("DELETE", `/api/chat/${msgId}`, session("carol")),
		r5, `/api/chat/${msgId}`, null
	);
	assert("mod can delete any message (200)", r5._status === 200);

	// author can delete own message
	const r6 = makeRes();
	await chat.handle(
		makeReq("POST", "/api/chat", session("alice")),
		r6, "/api/chat", { text: "deleteme", replyTo: null, attachments: [] }
	);
	const delId = r6._body.message.id;
	const r7 = makeRes();
	await chat.handle(
		makeReq("DELETE", `/api/chat/${delId}`, session("alice")),
		r7, `/api/chat/${delId}`, null
	);
	assert("author can delete own message (200)", r7._status === 200);
}

// ---- Results summary ----
console.log(`\nResults: ${passed} passed, ${failed} failed out of ${passed + failed} assertions`);
if (failed > 0) process.exit(1);
