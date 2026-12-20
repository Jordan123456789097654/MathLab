import test from "node:test";
import assert from "node:assert/strict";
import {
	WEBHOOK_CHANNELS,
	isValidChannel,
	validateWebhookUrl,
	maskWebhookUrl,
	truncate,
	discordTimestamp,
	buildEmbedPayload,
	createWebhooks,
} from "../../lib/webhooks.js";

test("supported webhook channels match exact 7 names", () => {
	assert.deepEqual(WEBHOOK_CHANNELS, [
		"login-logs",
		"chat-logs",
		"mod-logs",
		"proxy-logs",
		"app-logs",
		"ai-logs",
		"ai-mod-logs",
	]);
	for (const ch of WEBHOOK_CHANNELS) {
		assert.equal(isValidChannel(ch), true);
	}
	assert.equal(isValidChannel("unknown-logs"), false);
	assert.equal(isValidChannel(""), false);
	assert.equal(isValidChannel(null), false);
});

test("validateWebhookUrl accepts Discord and HTTPS URLs and rejects insecure/invalid ones", () => {
	assert.equal(validateWebhookUrl("https://discord.com/api/webhooks/123456/abcdef").ok, true);
	assert.equal(validateWebhookUrl("https://discordapp.com/api/webhooks/123456/abcdef").ok, true);
	assert.equal(validateWebhookUrl("https://example.com/hook").ok, true);

	assert.equal(validateWebhookUrl("http://discord.com/api/webhooks/123/abc").ok, false);
	assert.equal(validateWebhookUrl("javascript:alert(1)").ok, false);
	assert.equal(validateWebhookUrl("not a url").ok, false);
	assert.equal(validateWebhookUrl("").ok, false);
	assert.equal(validateWebhookUrl(123).ok, false);
});

test("maskWebhookUrl masks token tail safely", () => {
	const masked = maskWebhookUrl("https://discord.com/api/webhooks/123456/secretToken9876");
	assert.equal(masked, "https://discord.com/api/webhooks/123456/...9876");
	assert.equal(maskWebhookUrl(""), "(not set)");
});

test("buildEmbedPayload formats Discord embed with dynamic timestamp and safe truncation", () => {
	const ts = 1700000000000;
	assert.equal(discordTimestamp(ts), "<t:1700000000:F>");

	const longDesc = "d".repeat(5000);
	const longFieldVal = "f".repeat(2000);
	const longTitle = "t".repeat(400);
	const payload = buildEmbedPayload("login-logs", {
		title: longTitle,
		description: longDesc,
		timestamp: ts,
		fields: [
			{ name: "Time", value: discordTimestamp(ts), inline: true },
			{ name: "Details", value: longFieldVal, inline: false },
		],
	});

	assert.equal(payload.username, "MathLabOS · Login Logs");
	assert.equal(payload.embeds.length, 1);
	const embed = payload.embeds[0];
	assert.ok(embed.title.length <= 256);
	assert.ok(embed.description.length <= 4096);
	assert.equal(embed.description.length, 4096);
	assert.equal(embed.fields[0].value, "<t:1700000000:F>");
	assert.ok(embed.fields[1].value.length <= 1024);
	assert.equal(embed.fields[1].value.length, 1024);
	assert.equal(embed.timestamp, new Date(ts).toISOString());
	assert.equal(embed.footer.text, "MathLabOS");
	assert.equal(truncate("hello", 5), "hello");
	assert.equal(truncate("hello world", 5), "hell…");
});

test("config persistence in db.webhooks via saveDb and channel validation", () => {
	const db = {};
	let saves = 0;
	const webhooks = createWebhooks({
		getDb: () => db,
		saveDb: () => { saves += 1; },
	});

	const initial = webhooks.getConfig();
	assert.equal(Object.keys(initial).length, 7);
	assert.deepEqual(initial["login-logs"], { url: "", enabled: false });

	assert.throws(() => webhooks.setWebhook("bad-channel", "https://discord.com/api/webhooks/1/a"), /Unknown channel/);
	assert.throws(() => webhooks.enableWebhook("login-logs", true), /No valid URL/);

	webhooks.setWebhook("login-logs", "https://discord.com/api/webhooks/111/secret");
	assert.equal(db.webhooks["login-logs"].enabled, true);
	assert.equal(db.webhooks["login-logs"].url, "https://discord.com/api/webhooks/111/secret");
	assert.equal(saves, 1);

	webhooks.enableWebhook("login-logs", false);
	assert.equal(db.webhooks["login-logs"].enabled, false);
	assert.equal(saves, 2);

	webhooks.clearWebhook("login-logs");
	assert.deepEqual(db.webhooks["login-logs"], { url: "", enabled: false });
	assert.equal(saves, 3);
});

test("per-channel queue handles 429 retry_after and Retry-After header", async () => {
	const db = {};
	const calls = [];
	const sleeps = [];
	let attempt = 0;

	const webhooks = createWebhooks({
		getDb: () => db,
		saveDb: () => {},
		sleepImpl: async (ms) => { sleeps.push(ms); },
		fetchImpl: async (url, init) => {
			attempt += 1;
			calls.push({ url, body: JSON.parse(init.body), attempt });
			if (attempt === 1) {
				return {
					ok: false,
					status: 429,
					headers: new Headers({ "retry-after": "0.2" }),
					json: async () => ({ retry_after: 0.15 }),
				};
			}
			if (attempt === 2) {
				return {
					ok: false,
					status: 429,
					headers: new Headers({ "retry-after": "0.1" }),
					json: async () => ({}),
				};
			}
			return { ok: true, status: 204, headers: new Headers(), json: async () => ({}) };
		},
	});

	webhooks.setWebhook("mod-logs", "https://discord.com/api/webhooks/222/token");
	const queued = webhooks.dispatch("mod-logs", { title: "Mod Test", description: "Banned user" });
	assert.equal(queued, true);

	await webhooks.flush("mod-logs");
	assert.equal(calls.length, 3);
	assert.equal(sleeps[0], 150);
	assert.equal(sleeps[1], 100);
});

test("per-channel queue bounds memory to maxQueueSize", async () => {
	const db = {};
	let releaseFetch;
	const firstGate = new Promise((r) => { releaseFetch = r; });
	const delivered = [];
	let count = 0;

	const webhooks = createWebhooks({
		getDb: () => db,
		saveDb: () => {},
		maxQueueSize: 5,
		sleepImpl: async () => {},
		fetchImpl: async (_url, init) => {
			count += 1;
			if (count === 1) await firstGate;
			delivered.push(JSON.parse(init.body).embeds[0].title);
			return { ok: true, status: 204, headers: new Headers(), json: async () => ({}) };
		},
	});

	webhooks.setWebhook("chat-logs", "https://discord.com/api/webhooks/333/token");
	for (let i = 1; i <= 10; i++) {
		webhooks.dispatch("chat-logs", { title: `msg-${i}` });
	}
	// Item 1 is in-flight, queue holds at most 5 items (items 6..10).
	assert.ok(webhooks.queueDepth("chat-logs") <= 5);

	releaseFetch();
	await webhooks.flush("chat-logs");
	assert.deepEqual(delivered, ["msg-1", "msg-6", "msg-7", "msg-8", "msg-9", "msg-10"]);
});

test("testChannel sends embed immediately and reports HTTP status", async () => {
	const db = {};
	const webhooks = createWebhooks({
		getDb: () => db,
		saveDb: () => {},
		sleepImpl: async () => {},
		fetchImpl: async () => ({ ok: true, status: 204, headers: new Headers(), json: async () => ({}) }),
	});

	webhooks.setWebhook("app-logs", "https://discord.com/api/webhooks/444/token");
	const res = await webhooks.testChannel("app-logs");
	assert.deepEqual(res, { ok: true, status: 204 });
});
