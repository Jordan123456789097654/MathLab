// Tests for the pure cookie jar logic in web/src/lib/cookiejar.js.
// Run with:  node --test tests/web/cookiejar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSetCookie, storeCookies, getCookieHeader, dumpJar, loadJar } from "../../web/src/lib/cookiejar.js";

// ---------- parseSetCookie ----------

test("parseSetCookie: simple name=value", () => {
	const c = parseSetCookie("session=abc123");
	assert.equal(c.name, "session");
	assert.equal(c.value, "abc123");
	assert.equal(c.path, "/");
	assert.equal(c.expires, null);
});

test("parseSetCookie: with Path and Max-Age", () => {
	const c = parseSetCookie("token=xyz; Path=/app; Max-Age=3600");
	assert.equal(c.name, "token");
	assert.equal(c.value, "xyz");
	assert.equal(c.path, "/app");
	assert.ok(c.expires > Date.now()); // future
	assert.ok(c.expires <= Date.now() + 3601 * 1000);
});

test("parseSetCookie: Max-Age=0 sets past expiry (delete)", () => {
	const c = parseSetCookie("gone=x; Max-Age=0");
	assert.ok(c.expires <= Date.now());
});

test("parseSetCookie: Expires attribute", () => {
	const future = new Date(Date.now() + 60000).toUTCString();
	const c = parseSetCookie("k=v; Expires=" + future);
	assert.ok(c.expires > Date.now());
});

test("parseSetCookie: missing = returns null", () => {
	assert.equal(parseSetCookie("noequals"), null);
});

test("parseSetCookie: empty name returns null", () => {
	assert.equal(parseSetCookie("=value"), null);
});

test("parseSetCookie: Secure and HttpOnly attrs are ignored (not stored)", () => {
	const c = parseSetCookie("sid=1; Secure; HttpOnly; Path=/");
	assert.equal(c.name, "sid");
	assert.equal(c.path, "/");
});

// ---------- storeCookies ----------

test("storeCookies: stores a cookie from Set-Cookie header", () => {
	const jar = new Map();
	storeCookies(jar, "example.com", [["Set-Cookie", "user=alice"]]);
	assert.ok(jar.has("example.com"));
	const hj = jar.get("example.com");
	assert.ok(hj.has("/|user"));
	assert.equal(hj.get("/|user").value, "alice");
});

test("storeCookies: expired cookie (Max-Age=0) removes existing entry", () => {
	const jar = new Map();
	storeCookies(jar, "example.com", [["Set-Cookie", "user=alice"]]);
	storeCookies(jar, "example.com", [["Set-Cookie", "user=alice; Max-Age=0"]]);
	const hj = jar.get("example.com");
	assert.ok(!hj || !hj.has("/|user"));
});

test("storeCookies: non-Set-Cookie headers are ignored", () => {
	const jar = new Map();
	storeCookies(jar, "example.com", [["Content-Type", "text/html"]]);
	assert.equal(jar.size, 0);
});

test("storeCookies: header name matching is case-insensitive", () => {
	const jar = new Map();
	storeCookies(jar, "example.com", [["set-cookie", "a=1"]]);
	assert.ok(jar.has("example.com"));
});

// ---------- getCookieHeader ----------

test("getCookieHeader: returns null for unknown hostname", () => {
	const jar = new Map();
	assert.equal(getCookieHeader(jar, "unknown.com", "/"), null);
});

test("getCookieHeader: returns cookies matching path", () => {
	const jar = new Map();
	storeCookies(jar, "example.com", [["Set-Cookie", "a=1; Path=/"], ["Set-Cookie", "b=2; Path=/app"]]);
	const h1 = getCookieHeader(jar, "example.com", "/");
	assert.ok(h1.includes("a=1"));
	assert.ok(!h1.includes("b=2")); // /app does not match /
	const h2 = getCookieHeader(jar, "example.com", "/app/page");
	assert.ok(h2.includes("a=1"));
	assert.ok(h2.includes("b=2"));
});

test("getCookieHeader: prunes expired cookies", () => {
	const jar = new Map();
	// Store a cookie that expires immediately
	const hj = new Map();
	hj.set("/|old", { name: "old", value: "v", path: "/", expires: Date.now() - 1 });
	jar.set("example.com", hj);
	const h = getCookieHeader(jar, "example.com", "/");
	assert.equal(h, null);
	assert.equal(hj.size, 0); // pruned
});

// ---------- dumpJar / loadJar ----------

test("dumpJar: serializes non-expired cookies", () => {
	const jar = new Map();
	storeCookies(jar, "site.com", [["Set-Cookie", "token=abc"]]);
	const dump = dumpJar(jar);
	assert.ok(Array.isArray(dump["site.com"]));
	assert.equal(dump["site.com"][0].name, "token");
	assert.equal(dump["site.com"][0].value, "abc");
});

test("dumpJar: excludes expired cookies", () => {
	const jar = new Map();
	const hj = new Map();
	hj.set("/|exp", { name: "exp", value: "v", path: "/", expires: Date.now() - 1 });
	hj.set("/|ok", { name: "ok", value: "v2", path: "/", expires: null });
	jar.set("x.com", hj);
	const dump = dumpJar(jar);
	const names = (dump["x.com"] || []).map((c) => c.name);
	assert.ok(!names.includes("exp"));
	assert.ok(names.includes("ok"));
});

test("loadJar: round-trips a dumped jar", () => {
	const jar = new Map();
	storeCookies(jar, "a.com", [["Set-Cookie", "s=1; Path=/p"]]);
	storeCookies(jar, "b.com", [["Set-Cookie", "t=2"]]);
	const dump = dumpJar(jar);

	const jar2 = new Map();
	loadJar(jar2, dump);
	assert.ok(jar2.has("a.com"));
	assert.ok(jar2.has("b.com"));
	const h = getCookieHeader(jar2, "a.com", "/p/page");
	assert.ok(h && h.includes("s=1"));
});

test("loadJar: discards expired entries from loaded data", () => {
	const data = {
		"stale.com": [{ name: "x", value: "1", path: "/", expires: Date.now() - 1000 }],
	};
	const jar = new Map();
	loadJar(jar, data);
	assert.ok(!jar.has("stale.com"));
});

test("loadJar: handles null/undefined gracefully", () => {
	const jar = new Map();
	jar.set("x.com", new Map());
	loadJar(jar, null);
	assert.equal(jar.size, 0);
	loadJar(jar, undefined);
	assert.equal(jar.size, 0);
});

test("loadJar: clear existing entries before loading", () => {
	const jar = new Map();
	storeCookies(jar, "old.com", [["Set-Cookie", "o=1"]]);
	loadJar(jar, {});
	assert.equal(jar.size, 0);
});
