import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeHost, buildPatterns, validEntryInput } from "../../server/blocklist.js";

test("normalizeHost strips scheme, www, path and port", () => {
	assert.equal(normalizeHost("https://WWW.Example.com/x?y=1"), "example.com");
	assert.equal(normalizeHost("example.com:8080"), "example.com");
});

test("normalizeHost rejects invalid input", () => {
	assert.equal(normalizeHost("bad"), null);
	assert.equal(normalizeHost(""), null);
	assert.equal(normalizeHost("a b.com"), null);
});

test("an added host blocks itself and its subdomains, not lookalikes", () => {
	const [re] = buildPatterns([], [{ host: "a.com" }]);
	assert.equal(re.test("a.com"), true);
	assert.equal(re.test("x.a.com"), true);
	assert.equal(re.test("ba.com"), false);
});

test("validEntryInput supplies a default reason", () => {
	const v = validEntryInput({ host: "example.com" });
	assert.equal(v.host, "example.com");
	assert.match(v.reason, /administrators/);
	assert.ok(validEntryInput({ host: "nope" }).error);
});
