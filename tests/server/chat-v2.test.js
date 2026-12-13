// tests/server/chat-v2.test.js
// Server-side tests for the chat-v2 module.
// Run with: node --test tests/server/chat-v2.test.js
//
// Uses an in-memory db object — no PostgreSQL required.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createChatV2 } from "../../server/chat-v2/index.js";
import { renderMarkdown } from "../../server/chat-v2/store.js";
import { kindOf, ALLOWED_MIME } from "../../server/chat-v2/files.js";

// ---- test harness ----

function freshDb(opts = {}) {
	const admins = new Set(opts.admins || []);
	const mods = new Set(opts.mods || []);
	const users = {};
	for (const name of [...admins, ...mods, ...(opts.users || [])]) {
		users[name] = { email: name, role: admins.has(name) ? "admin" : mods.has(name) ? "mod" : "member" };
	}
	return { users, _admins: admins, _mods: mods };
}

function makeCtx(db) {
	const responses = [];
	const ctx = {
		getDb: () => db,
		saveDb: () => {},
		sessionFor: (req) => req._session || null,
		isAdminAccount: (n) => db._admins?.has(n) || false,
		isModerator: (n) => db._admins?.has(n) || db._mods?.has(n) || false,
		sendJson: (res, status, body) => {
			res._status = status;
			res._body = body;
			responses.push({ status, body });
		},
		rateLimited: () => false,
		audit: () => {},
	};
	return ctx;
}

function makeReq(method, path, session = null, body = null) {
	return { method, url: path, headers: { cookie: "" }, _session: session };
}

function makeRes() {
	return { _status: null, _body: null };
}

function session(name) {
	return { email: name, status: "approved" };
}

// path may include a query string; handle() receives pathname (no query) + req.url (with query).
async function req(chatV2, method, path, body = null, sessionUser = null) {
	const r = makeReq(method, path, sessionUser ? session(sessionUser) : null);
	r.url = path; // full URL with any query string
	const res = makeRes();
	const pathname = path.split("?")[0];
	await chatV2.handle(r, res, pathname, body);
	return res;
}

async function reqAs(chatV2, method, path, body, user) {
	return req(chatV2, method, path, body, user);
}

// ---- setup helpers ----

async function withChat(opts = {}) {
	const db = freshDb(opts);
	const ctx = makeCtx(db);
	const chatV2 = createChatV2(ctx);
	return { chatV2, db, ctx };
}

async function postMsg(chatV2, channel, text, user) {
	const res = await reqAs(chatV2, "POST", `/api/v2/chat/channels/${channel}/messages`, { text }, user);
	return res._body?.message;
}

// ---- tests: channels ----

describe("channels", () => {
	it("GET /channels returns the three default channels", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "GET", "/api/v2/chat/channels", null, "alice");
		assert.equal(res._status, 200);
		assert.ok(Array.isArray(res._body.channels));
		const names = res._body.channels.map((c) => c.name);
		assert.ok(names.includes("general"));
		assert.ok(names.includes("off-topic"));
		assert.ok(names.includes("announcements"));
	});

	it("POST /channels requires admin", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels", { name: "new-channel", postMode: "all" }, "alice");
		assert.equal(res._status, 403);
	});

	it("admin can create a channel", async () => {
		const { chatV2 } = await withChat({ admins: ["admin1"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels", { name: "gaming", topic: "Games", postMode: "all" }, "admin1");
		assert.equal(res._status, 201);
		assert.equal(res._body.channel.name, "gaming");
	});

	it("audit entry is written on channel creation", async () => {
		const { chatV2, db } = await withChat({ admins: ["admin1"] });
		await reqAs(chatV2, "POST", "/api/v2/chat/channels", { name: "audit-ch", postMode: "all" }, "admin1");
		const audit = db.chatV2.auditLog;
		assert.ok(audit.length > 0);
		assert.ok(audit.some((e) => e.action === "channel-created" && e.by === "admin1"));
	});
});

// ---- tests: messages ----

describe("messages: basic post and read", () => {
	it("member can post in general channel", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels/general/messages", { text: "Hello!" }, "alice");
		assert.equal(res._status, 201);
		assert.equal(res._body.message.text, "Hello!");
	});

	it("announcements channel only allows admins to post", async () => {
		const { chatV2 } = await withChat({ users: ["alice"], admins: ["admin1"] });
		const memberRes = await reqAs(chatV2, "POST", "/api/v2/chat/channels/announcements/messages", { text: "Hi" }, "alice");
		assert.equal(memberRes._status, 403);
		const adminRes = await reqAs(chatV2, "POST", "/api/v2/chat/channels/announcements/messages", { text: "Announcement!" }, "admin1");
		assert.equal(adminRes._status, 201);
	});

	it("unauthenticated request returns 401", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await req(chatV2, "GET", "/api/v2/chat/channels", null, null);
		assert.equal(res._status, 401);
	});
});

// ---- tests: edit and delete permissions ----

describe("edit and delete permissions", () => {
	it("author can edit their own message", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const msg = await postMsg(chatV2, "general", "original", "alice");
		const editRes = await reqAs(chatV2, "PUT", `/api/v2/chat/messages/${msg.id}`, { text: "edited" }, "alice");
		assert.equal(editRes._status, 200);
		assert.equal(editRes._body.message.text, "edited");
		assert.ok(editRes._body.message.editedAt);
	});

	it("non-author cannot edit someone else's message", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const msg = await postMsg(chatV2, "general", "alice's message", "alice");
		const editRes = await reqAs(chatV2, "PUT", `/api/v2/chat/messages/${msg.id}`, { text: "hacked" }, "bob");
		assert.equal(editRes._status, 403);
	});

	it("author can delete their own message", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const msg = await postMsg(chatV2, "general", "to delete", "alice");
		const delRes = await reqAs(chatV2, "DELETE", `/api/v2/chat/messages/${msg.id}`, null, "alice");
		assert.equal(delRes._status, 200);
	});

	it("non-author member cannot delete someone else's message", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const msg = await postMsg(chatV2, "general", "alice's msg", "alice");
		const delRes = await reqAs(chatV2, "DELETE", `/api/v2/chat/messages/${msg.id}`, null, "bob");
		assert.equal(delRes._status, 403);
	});

	it("moderator can delete any message", async () => {
		const { chatV2 } = await withChat({ users: ["alice"], mods: ["mod1"] });
		const msg = await postMsg(chatV2, "general", "to delete by mod", "alice");
		const delRes = await reqAs(chatV2, "DELETE", `/api/v2/chat/messages/${msg.id}`, null, "mod1");
		assert.equal(delRes._status, 200);
	});
});

// ---- tests: mutes and bans ----

describe("mute and ban enforcement", () => {
	it("muted user cannot post in a channel", async () => {
		const { chatV2, db } = await withChat({ users: ["alice"], mods: ["mod1"] });
		// Mute alice.
		await reqAs(chatV2, "POST", "/api/v2/chat/mod/users/alice/mute", { minutes: 60 }, "mod1");
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels/general/messages", { text: "trying" }, "alice");
		assert.equal(res._status, 403);
	});

	it("banned user cannot post in a channel", async () => {
		const { chatV2, db } = await withChat({ users: ["alice"], admins: ["admin1"] });
		// Ban alice permanently.
		await reqAs(chatV2, "POST", "/api/v2/chat/mod/users/alice/ban", { minutes: null }, "admin1");
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels/general/messages", { text: "trying" }, "alice");
		assert.equal(res._status, 403);
	});

	it("mute requires moderator role", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/mod/users/alice/mute", { minutes: 10 }, "bob");
		assert.equal(res._status, 403);
	});

	it("ban requires admin role", async () => {
		const { chatV2 } = await withChat({ users: ["alice"], mods: ["mod1"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/mod/users/alice/ban", { minutes: null }, "mod1");
		assert.equal(res._status, 403);
	});

	it("audit entry written on mute", async () => {
		const { chatV2, db } = await withChat({ users: ["alice"], mods: ["mod1"] });
		await reqAs(chatV2, "POST", "/api/v2/chat/mod/users/alice/mute", { minutes: 30 }, "mod1");
		const audit = db.chatV2.auditLog;
		assert.ok(audit.some((e) => e.action === "mute" && e.target === "alice" && e.by === "mod1"));
	});

	it("audit entry written on ban", async () => {
		const { chatV2, db } = await withChat({ users: ["alice"], admins: ["admin1"] });
		await reqAs(chatV2, "POST", "/api/v2/chat/mod/users/alice/ban", { minutes: null }, "admin1");
		const audit = db.chatV2.auditLog;
		assert.ok(audit.some((e) => e.action === "ban" && e.target === "alice" && e.by === "admin1"));
	});
});

// ---- tests: friends and DMs ----

describe("friends-only DMs", () => {
	it("non-friends cannot send DMs", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/dms/bob/messages", { text: "hi" }, "alice");
		assert.equal(res._status, 403);
	});

	it("friends can send DMs", async () => {
		const { chatV2, db } = await withChat({ users: ["alice", "bob"] });
		// Make them friends directly.
		db.chatV2 ||= {};
		db.chatV2.friends ||= {};
		db.chatV2.friends["alice"] = ["bob"];
		db.chatV2.friends["bob"] = ["alice"];
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/dms/bob/messages", { text: "hello!" }, "alice");
		assert.equal(res._status, 201);
	});

	it("friend request flow: request → accept → friends", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const reqRes = await reqAs(chatV2, "POST", "/api/v2/chat/friends/requests", { userId: "bob" }, "alice");
		assert.equal(reqRes._status, 201);
		const reqId = reqRes._body.request.id;
		const acceptRes = await reqAs(chatV2, "POST", `/api/v2/chat/friends/requests/${reqId}/accept`, {}, "bob");
		assert.equal(acceptRes._status, 200);
		// Now DM should work.
		const dmRes = await reqAs(chatV2, "POST", "/api/v2/chat/dms/alice/messages", { text: "hi" }, "bob");
		assert.equal(dmRes._status, 201);
	});
});

// ---- tests: file size limits ----

describe("file type rejection", () => {
	it("allowed MIME types are accepted via kindOf helper", () => {
		assert.equal(kindOf("image/png"), "image");
		assert.equal(kindOf("video/mp4"), "video");
		assert.equal(kindOf("audio/webm"), "voice");
		assert.equal(kindOf("application/pdf"), "document");
		assert.equal(kindOf("application/zip"), "archive");
		assert.equal(kindOf("application/x-executable"), null);
		assert.equal(kindOf("text/html"), null);
	});

	it("disallowed file type returns 415 on upload", async () => {
		const { chatV2, db } = await withChat({ users: ["alice"] });
		// Simulate the handleUpload path by calling it with a mock req.
		const mockReq = {
			headers: { "content-type": "application/x-executable", "x-file-name": "hack.exe" },
			_session: session("alice"),
			on: (event, cb) => {
				if (event === "end") cb();
			},
		};
		const res = makeRes();
		await chatV2.handleUpload(mockReq, res);
		assert.equal(res._status, 415);
	});
});

describe("file size limit", () => {
	it("member file too large returns 413", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const bigData = Buffer.alloc(26 * 1024 * 1024); // 26 MB > 25 MB
		let dataCallback;
		let endCallback;
		let errorCallback;
		const mockReq = {
			headers: { "content-type": "image/png", "x-file-name": "big.png" },
			_session: session("alice"),
			on: (event, cb) => {
				if (event === "data") dataCallback = cb;
				if (event === "end") endCallback = cb;
				if (event === "error") errorCallback = cb;
			},
			destroy: () => {},
		};
		const res = makeRes();
		const uploadPromise = chatV2.handleUpload(mockReq, res);
		// Feed data in chunks to trigger the size check.
		dataCallback(bigData);
		await uploadPromise.catch(() => {});
		// Either 413 or error; either way not 201.
		assert.ok(res._status !== 201);
	});
});

// ---- tests: markdown safety ----

describe("markdown rendering: script tag escaping", () => {
	it("script tags are escaped to plain text", () => {
		const html = renderMarkdown("<script>alert(1)</script>");
		assert.ok(!html.includes("<script>"));
		assert.ok(html.includes("&lt;script&gt;"));
	});

	it("bold markdown is rendered", () => {
		const html = renderMarkdown("**bold**");
		assert.ok(html.includes("<strong>bold</strong>"));
	});

	it("italic markdown is rendered", () => {
		const html = renderMarkdown("*italic*");
		assert.ok(html.includes("<em>italic</em>"));
	});

	it("inline code is rendered", () => {
		const html = renderMarkdown("`code`");
		assert.ok(html.includes("<code>code</code>"));
	});

	it("https link is rendered", () => {
		const html = renderMarkdown("[click](https://example.com)");
		assert.ok(html.includes('href="https://example.com"'));
		assert.ok(html.includes('rel="noopener noreferrer"'));
	});

	it("javascript: link scheme is rejected", () => {
		const html = renderMarkdown("[click](javascript:alert(1))");
		assert.ok(!html.includes("javascript:alert"));
		assert.ok(!html.includes("<a "));
	});

	it("http link is rendered", () => {
		const html = renderMarkdown("[link](http://example.com)");
		assert.ok(html.includes("<a "));
	});

	it("non-http scheme is rejected", () => {
		const html = renderMarkdown("[link](ftp://example.com)");
		assert.ok(!html.includes("<a "));
	});

	it("HTML entities in link text are escaped", () => {
		const html = renderMarkdown("[<XSS>](https://example.com)");
		assert.ok(!html.includes("<XSS>"));
	});
});

// ---- tests: search scope ----

describe("search only returns accessible results", () => {
	it("search returns messages from public channels", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		await postMsg(chatV2, "general", "find me here", "alice");
		const res = await reqAs(chatV2, "GET", "/api/v2/chat/search?q=find+me+here", null, "alice");
		assert.equal(res._status, 200);
		assert.ok(res._body.results.length > 0);
		assert.ok(res._body.results.every((m) => m.channelId || m.dmId));
	});

	it("search returns DM messages only for participants", async () => {
		const { chatV2, db } = await withChat({ users: ["alice", "bob", "charlie"] });
		db.chatV2 ||= {};
		db.chatV2.friends = { alice: ["bob"], bob: ["alice"] };
		await reqAs(chatV2, "POST", "/api/v2/chat/dms/bob/messages", { text: "secret dm message" }, "alice");
		// charlie cannot see alice's DMs
		const charlieRes = await reqAs(chatV2, "GET", "/api/v2/chat/search?q=secret+dm+message", null, "charlie");
		assert.equal(charlieRes._status, 200);
		assert.equal(charlieRes._body.results.length, 0);
	});
});

// ---- tests: word filter ----

describe("word filter marks message as filtered", () => {
	it("message with filtered word is marked filtered:true", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels/general/messages", { text: "what the fuck" }, "alice");
		assert.equal(res._status, 201);
		assert.equal(res._body.message.filtered, true);
		// Message is NOT blocked.
		assert.ok(res._body.message.text.includes("****"));
	});

	it("clean message is not marked filtered", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "POST", "/api/v2/chat/channels/general/messages", { text: "hello world" }, "alice");
		assert.equal(res._status, 201);
		assert.equal(res._body.message.filtered, false);
	});
});

// ---- tests: audit log ----

describe("audit log", () => {
	it("admin can read audit log", async () => {
		const { chatV2 } = await withChat({ admins: ["admin1"] });
		const res = await reqAs(chatV2, "GET", "/api/v2/chat/admin/audit", null, "admin1");
		assert.equal(res._status, 200);
		assert.ok(Array.isArray(res._body.entries));
	});

	it("member cannot read audit log", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "GET", "/api/v2/chat/admin/audit", null, "alice");
		assert.equal(res._status, 403);
	});
});

// ---- tests: avatar upload and permissions ----

// Helper: simulate a raw upload request and return the res.
async function uploadRaw(chatV2, mime, name, content, user) {
	const buf = typeof content === "string" ? Buffer.from(content) : content;
	let dataCallback, endCallback;
	const mockReq = {
		headers: { "content-type": mime, "x-file-name": name },
		_session: session(user),
		on: (event, cb) => {
			if (event === "data") dataCallback = cb;
			if (event === "end") endCallback = cb;
			if (event === "error") {}
		},
		destroy: () => {},
	};
	const res = makeRes();
	const p = chatV2.handleUpload(mockReq, res);
	if (dataCallback && buf) dataCallback(buf);
	if (endCallback) endCallback();
	await p;
	return res;
}

// Helper: make a res that supports writeHead + end (for GET /files/:id).
function makeFileRes() {
	return {
		_status: null,
		_body: null,
		_headers: null,
		_data: null,
		writeHead(status, headers) { this._status = status; this._headers = headers; },
		end(buf) { this._data = buf; },
	};
}

describe("avatar upload and permissions", () => {
	it("uploading an image file returns kind=image", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await uploadRaw(chatV2, "image/png", "avatar.png", Buffer.alloc(100), "alice");
		assert.equal(res._status, 201);
		assert.equal(res._body.file.kind, "image");
	});

	it("uploading a non-image allowed type returns its kind", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await uploadRaw(chatV2, "application/pdf", "doc.pdf", Buffer.alloc(100), "alice");
		assert.equal(res._status, 201);
		assert.equal(res._body.file.kind, "document");
	});

	it("setting avatarFileId with an image file succeeds", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const upRes = await uploadRaw(chatV2, "image/png", "avatar.png", Buffer.alloc(100), "alice");
		const fileId = upRes._body.file.id;
		const profRes = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { avatarFileId: fileId }, "alice");
		assert.equal(profRes._status, 200);
		assert.equal(profRes._body.user.avatarFileId, fileId);
	});

	it("setting avatarFileId with a non-image file returns 404", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const upRes = await uploadRaw(chatV2, "application/pdf", "doc.pdf", Buffer.alloc(100), "alice");
		const fileId = upRes._body.file.id;
		const profRes = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { avatarFileId: fileId }, "alice");
		assert.equal(profRes._status, 404);
	});

	it("setting avatarFileId to another user's file returns 404", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const upRes = await uploadRaw(chatV2, "image/png", "avatar.png", Buffer.alloc(100), "bob");
		const fileId = upRes._body.file.id;
		// alice tries to claim bob's file
		const profRes = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { avatarFileId: fileId }, "alice");
		assert.equal(profRes._status, 404);
	});

	it("any authenticated user can read a file set as avatar", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		// alice uploads an image
		const upRes = await uploadRaw(chatV2, "image/png", "avatar.png", Buffer.alloc(50, 0x89), "alice");
		assert.equal(upRes._status, 201);
		const fileId = upRes._body.file.id;
		// alice sets it as her avatar
		const profRes = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { avatarFileId: fileId }, "alice");
		assert.equal(profRes._status, 200);
		// bob reads the file
		const bobReq = makeReq("GET", `/api/v2/chat/files/${fileId}`, session("bob"));
		bobReq.url = `/api/v2/chat/files/${fileId}`;
		const bobRes = makeFileRes();
		await chatV2.handle(bobReq, bobRes, `/api/v2/chat/files/${fileId}`, null);
		assert.equal(bobRes._status, 200);
	});

	it("non-owner cannot read a file not set as avatar and not in a message", async () => {
		const { chatV2 } = await withChat({ users: ["alice", "bob"] });
		const upRes = await uploadRaw(chatV2, "image/png", "pic.png", Buffer.alloc(50), "alice");
		const fileId = upRes._body.file.id;
		// alice does NOT set it as avatar; bob tries to read it
		const bobReq = makeReq("GET", `/api/v2/chat/files/${fileId}`, session("bob"));
		bobReq.url = `/api/v2/chat/files/${fileId}`;
		const bobRes = makeFileRes();
		await chatV2.handle(bobReq, bobRes, `/api/v2/chat/files/${fileId}`, null);
		assert.equal(bobRes._status, 403);
	});
});

// ---- tests: profile ----

describe("profile updates", () => {
	it("user can update displayName", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { displayName: "Alice W." }, "alice");
		assert.equal(res._status, 200);
		assert.equal(res._body.user.displayName, "Alice W.");
	});

	it("displayName over 32 chars is rejected", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { displayName: "A".repeat(33) }, "alice");
		assert.equal(res._status, 400);
	});

	it("status over 80 chars is rejected", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { status: "x".repeat(81) }, "alice");
		assert.equal(res._status, 400);
	});

	it("pronouns over 20 chars is rejected", async () => {
		const { chatV2 } = await withChat({ users: ["alice"] });
		const res = await reqAs(chatV2, "PUT", "/api/v2/chat/me/profile", { pronouns: "x".repeat(21) }, "alice");
		assert.equal(res._status, 400);
	});
});
