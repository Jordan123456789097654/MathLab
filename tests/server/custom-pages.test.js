import { test } from "node:test";
import assert from "node:assert/strict";
import { validPage, safeUrl } from "../../server/custom-pages.js";

test("a valid page keeps its links", () => {
	const v = validPage({ slug: "Games", title: "Games", links: [{ title: "Chess", url: "https://example.com/chess" }] });
	assert.equal(v.slug, "games");
	assert.equal(v.links.length, 1);
});

test("reserved names and bad names are refused", () => {
	assert.ok(validPage({ slug: "settings", title: "x", links: [{ url: "https://a.com" }] }).error);
	assert.ok(validPage({ slug: "a b", title: "x", links: [{ url: "https://a.com" }] }).error);
	assert.ok(validPage({ slug: "1games", title: "x", links: [{ url: "https://a.com" }] }).error);
});

test("only http and https links are kept", () => {
	assert.equal(safeUrl("javascript:alert(1)"), null);
	assert.equal(safeUrl("file:///etc/passwd"), null);
	assert.equal(safeUrl("https://example.com/x"), "https://example.com/x");
	const v = validPage({ slug: "games", title: "Games", links: [{ url: "javascript:alert(1)" }, { url: "https://a.com" }] });
	assert.deepEqual(v.links.map((l) => l.url), ["https://a.com/"]);
});
