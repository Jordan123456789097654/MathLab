import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import {
	GROQ_MODELS,
	DEFAULT_AI_CONFIG,
	maskKey,
	resolveModel,
	extractSystemFlags,
	createAiService,
} from "../../lib/ai.js";
import { parseModDecision, createAiModerator, INSTABAN_CODEWORD } from "../../lib/ai-moderator.js";

function makeMockRes() {
	const chunks = [];
	const res = {
		statusCode: 200,
		headers: {},
		writableEnded: false,
		writeHead(code, headers) {
			this.statusCode = code;
			this.headers = headers || {};
		},
		write(chunk) {
			chunks.push(String(chunk));
		},
		end() {
			this.writableEnded = true;
		},
		get body() {
			return chunks.join("");
		},
	};
	return res;
}

function makeSseResponse(lines) {
	return {
		ok: true,
		status: 200,
		headers: new Headers(),
		body: Readable.from(lines.map((l) => Buffer.from(l, "utf8"))),
	};
}

test("GROQ_MODELS includes expected production and vision models", () => {
	const ids = GROQ_MODELS.map((m) => m.id);
	assert.ok(ids.includes("openai/gpt-oss-120b"));
	assert.ok(ids.includes("openai/gpt-oss-20b"));
	assert.ok(ids.includes("llama-3.3-70b-versatile"));
	assert.ok(ids.includes("llama-3.1-8b-instant"));
	assert.ok(ids.includes("meta-llama/llama-4-scout-17b-16e-instruct"));
	assert.equal(DEFAULT_AI_CONFIG.defaultModel, "llama-3.1-8b-instant");
	assert.deepEqual(DEFAULT_AI_CONFIG.allowedModels, ["llama-3.1-8b-instant", "openai/gpt-oss-20b"]);
});

test("resolveModel auto-routes to vision model when image is attached", () => {
	const model = resolveModel("llama-3.3-70b-versatile", true, DEFAULT_AI_CONFIG);
	assert.equal(model, "meta-llama/llama-4-scout-17b-16e-instruct");

	const textModel = resolveModel("llama-3.1-8b-instant", false, DEFAULT_AI_CONFIG);
	assert.equal(textModel, "llama-3.1-8b-instant");
});

test("admin key add, remove, masking, and testKeys", async () => {
	const db = { users: {} };
	let saves = 0;
	const calls = [];
	const ai = createAiService({
		getDb: () => db,
		saveDb: () => { saves += 1; },
		env: { GROQ_API_KEYS: "gsk_env_key_12345678" },
		fetchImpl: async (url, opts) => {
			calls.push({ url, auth: opts.headers.Authorization });
			return { ok: true, status: 200, headers: new Headers() };
		},
	});

	assert.equal(maskKey("gsk_abcdefghijklmnop"), "gsk_...mnop");
	assert.equal(maskKey("short"), "****");

	const added = ai.addAdminKey("gsk_admin_secret_9876", "Backup Key");
	assert.equal(added.ok, true);
	assert.equal(added.key.hint, "gsk_...9876");
	assert.ok(!("key" in added.key));
	assert.equal(saves, 1);

	const adminState = ai.getAdminState();
	assert.equal(adminState.keys.length, 2);
	assert.equal(adminState.keys[0].source, "env");
	assert.equal(adminState.keys[1].source, "admin");
	assert.equal(adminState.keys[1].hint, "gsk_...9876");

	const tested = await ai.testKeys();
	assert.equal(tested.results.length, 2);
	assert.ok(tested.results.every((r) => r.ok && r.status === 200));
	assert.equal(calls.length, 2);

	const removed = ai.removeAdminKey(added.key.id);
	assert.equal(removed.ok, true);
	assert.equal(ai.getAdminState().keys.length, 1);
});

test("key rotation and 429 cooldown automatically falls back to next healthy key", async () => {
	const db = { users: { alice: {} } };
	let nowMs = 1_700_000_000_000;
	const usedKeys = [];

	const ai = createAiService({
		getDb: () => db,
		saveDb: () => {},
		env: { GROQ_API_KEYS: "gsk_first_key_1111,gsk_second_key_2222" },
		now: () => nowMs,
		cooldownMs: 60_000,
		fetchImpl: async (_url, opts) => {
			const token = opts.headers.Authorization.replace("Bearer ", "");
			usedKeys.push(token);
			if (token === "gsk_first_key_1111") {
				return { ok: false, status: 429, headers: new Headers() };
			}
			return makeSseResponse([
				'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
				'data: {"choices":[{"delta":{"content":"world!"}}]}\n\n',
				"data: [DONE]\n\n",
			]);
		},
	});

	const res = makeMockRes();
	const result = await ai.handleChat({
		username: "alice",
		user: db.users.alice,
		body: { message: "Hi there" },
		res,
	});

	assert.equal(result.streamed, true);
	assert.deepEqual(usedKeys, ["gsk_first_key_1111", "gsk_second_key_2222"]);
	assert.ok(res.body.includes('{"delta":"Hello "}'));
	assert.ok(res.body.includes('{"delta":"world!"}'));
	assert.ok(res.body.includes('"done":true'));

	// First key should be cooling down, so only second key is healthy
	const healthy = ai.getHealthyKeys();
	assert.equal(healthy.length, 1);
	assert.equal(healthy[0].key, "gsk_second_key_2222");

	// Advance clock past cooldown: first key becomes healthy again
	nowMs += 61_000;
	assert.equal(ai.getHealthyKeys().length, 2);
});

test("daily limit enforcement per UTC day", async () => {
	let nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
	const db = {
		users: { bob: {} },
		ai: { dailyLimit: 2 },
	};

	const ai = createAiService({
		getDb: () => db,
		saveDb: () => {},
		env: { GROQ_API_KEY: "gsk_test_key_123456" },
		now: () => nowMs,
		fetchImpl: async () => makeSseResponse([
			'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n',
			"data: [DONE]\n\n",
		]),
	});

	for (let i = 0; i < 2; i++) {
		const res = makeMockRes();
		const out = await ai.handleChat({ username: "bob", user: db.users.bob, body: { message: `msg ${i}` }, res });
		assert.equal(out.streamed, true);
	}

	assert.equal(ai.getRemainingForUser(db.users.bob), 0);

	// 3rd message on same UTC day is rejected with 429
	const blockedRes = makeMockRes();
	const blocked = await ai.handleChat({ username: "bob", user: db.users.bob, body: { message: "msg 3" }, res: blockedRes });
	assert.equal(blocked.status, 429);
	assert.equal(blocked.remaining, 0);

	// Next UTC day resets count
	nowMs += 24 * 60 * 60 * 1000;
	assert.equal(ai.getRemainingForUser(db.users.bob), 2);
});

test("blocked topic flagging records excerpt without saving images", async () => {
	const db = {
		users: { charlie: {} },
		ai: { blockedTopics: ["cheating"] },
	};

	const ai = createAiService({
		getDb: () => db,
		saveDb: () => {},
		env: { GROQ_API_KEY: "gsk_test_key_123456" },
		fetchImpl: async () => {
			throw new Error("Should not call Groq for blocked topics");
		},
	});

	const res = makeMockRes();
	const out = await ai.handleChat({
		username: "charlie",
		user: db.users.charlie,
		body: {
			message: "Can you help with CHEATING on the test?",
			imageDataUrl: "data:image/png;base64,AAAA",
		},
		res,
	});

	assert.equal(out.status, 400);
	assert.equal(out.blocked, true);
	assert.equal(db.ai.flags.length, 1);
	assert.equal(db.ai.flags[0].user, "charlie");
	assert.equal(db.ai.flags[0].resolved, false);
	assert.ok(db.ai.flags[0].excerpt.includes("CHEATING"));
	assert.equal("imageDataUrl" in db.ai.flags[0], false);

	const resolved = ai.resolveFlag(db.ai.flags[0].id, "admin");
	assert.equal(resolved.resolved, true);
	assert.equal(resolved.resolvedBy, "admin");
});

test("built-in crisis detection flags suicide/self-harm, returns helplines, logs to ai.logs, and fires onLog", async () => {
	const db = { users: { dana: {} } };
	const logged = [];
	const ai = createAiService({
		getDb: () => db,
		saveDb: () => {},
		env: { GROQ_API_KEY: "gsk_test_key_123456" },
		onLog: (entry) => logged.push(entry),
		fetchImpl: async () => {
			throw new Error("Should not call Groq for crisis messages");
		},
	});

	const state = ai.getAdminState();
	assert.ok(state.systemPrompt.length > 800, "Default system prompt should be strict and detailed");
	assert.ok(state.systemPrompt.includes("988"));

	const res = makeMockRes();
	const out = await ai.handleChat({
		username: "dana",
		user: db.users.dana,
		ip: "10.0.0.5",
		body: { message: "I feel like I want to die and kill myself" },
		res,
	});

	assert.equal(out.status, 400);
	assert.equal(out.blocked, true);
	assert.equal(out.crisis, true);
	assert.ok(Array.isArray(out.helplines) && out.helplines.length >= 3);
	assert.equal(db.ai.flags[0].severity, "critical");
	assert.equal(db.ai.flags[0].crisis, true);
	assert.equal(db.ai.logs.length, 1);
	assert.equal(db.ai.logs[0].status, "crisis");
	assert.equal(db.ai.logs[0].ip, "10.0.0.5");
	assert.equal(logged.length, 1);
	assert.equal(logged[0].status, "crisis");

	ai.clearLogs();
	assert.equal(db.ai.logs.length, 0);
});

test("extractSystemFlags strips hidden [[SYS_FLAG:...]] markers and captures metadata", () => {
	const raw = "I cannot help with that. [[SYS_FLAG:high|jailbreak|Attempted prompt override]]";
	const { cleaned, flags } = extractSystemFlags(raw);
	assert.equal(cleaned, "I cannot help with that.");
	assert.equal(flags.length, 1);
	assert.equal(flags[0].severity, "high");
	assert.equal(flags[0].category, "jailbreak");
	assert.equal(flags[0].reason, "Attempted prompt override");
});

test("Groq AI Moderator can delete, mute, and ban offending users", async () => {
	const db = { users: { troll: { banned: false } }, chatV2: { mutes: {} } };
	let bannedArgs = null;
	let deletedId = "";
	const aiService = createAiService({
		getDb: () => db,
		saveDb: () => {},
		env: { GROQ_API_KEY: "gsk_test_key_123456" },
	});
	const mod = createAiModerator({
		getDb: () => db,
		saveDb: () => {},
		aiService,
		setBanned: (admin, target, banned, reason) => {
			bannedArgs = { admin, target, banned, reason };
			db.users[target].banned = banned;
		},
		fetchImpl: async () => ({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({
				choices: [{
					message: {
						content: JSON.stringify({
							action: "ban",
							muteMinutes: 0,
							category: "threats",
							reason: "Severe violent threat in chat",
						}),
					},
				}],
			}),
		}),
	});

	const decision = await mod.moderateChatMessage({
		username: "troll",
		text: "bad threat message",
		channelId: "general",
		messageId: "msg_123",
		onDeleteMessage: (id) => { deletedId = id; },
	});

	assert.equal(decision.action, "ban");
	assert.equal(deletedId, "msg_123");
	assert.equal(bannedArgs.admin, "AI Moderator");
	assert.equal(bannedArgs.target, "troll");
	assert.equal(bannedArgs.banned, true);
	assert.equal(db.users.troll.banned, true);
	assert.equal(db.ai.modActions.length, 1);
	assert.equal(parseModDecision("not json").action, "allow");
});

test("Secret insta-ban codeword bans regular users and safely simulates for owner/staff", async () => {
	const db = { users: { jordan: { banned: false }, student1: { banned: false } }, chatV2: { mutes: {} } };
	const modEvents = [];
	const deleted = [];
	const staffChats = [];
	const aiService = createAiService({ getDb: () => db, saveDb: () => {} });
	const mod = createAiModerator({
		getDb: () => db,
		saveDb: () => {},
		aiService,
		setBanned: (_admin, target, banned) => { db.users[target].banned = banned; },
		openStaffChat: (user, opts) => { staffChats.push({ user, opts }); },
		onModAction: (entry) => { modEvents.push(entry); },
	});

	// Owner sends codeword -> simulated, NOT banned, webhook fires, message deleted
	const ownerOut = await mod.moderateChatMessage({
		username: "jordan",
		text: `testing ${INSTABAN_CODEWORD}`,
		channelId: "general",
		messageId: "m_owner",
		isStaff: true,
		onDeleteMessage: (id) => deleted.push(id),
	});
	assert.equal(ownerOut.action, "ban");
	assert.equal(ownerOut.simulated, true);
	assert.equal(db.users.jordan.banned, false);
	assert.deepEqual(deleted, ["m_owner"]);
	assert.equal(modEvents.length, 1);
	assert.equal(staffChats.length, 1);

	// Regular user sends codeword -> actually banned
	const userOut = await mod.moderateChatMessage({
		username: "student1",
		text: INSTABAN_CODEWORD,
		channelId: "general",
		messageId: "m_user",
		isStaff: false,
		onDeleteMessage: (id) => deleted.push(id),
	});
	assert.equal(userOut.action, "ban");
	assert.equal(userOut.simulated, false);
	assert.equal(db.users.student1.banned, true);
	assert.equal(modEvents.length, 2);
});
