import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, checkPassword, sha256, safeEqual } from "../../server/auth-crypto.js";

test("password hashes verify and use independent salts", () => {
	const first = hashPassword("test password");
	const second = hashPassword("test password");
	assert.notEqual(first.salt, second.salt);
	assert.equal(checkPassword("test password", first), true);
	assert.equal(checkPassword("wrong password", first), false);
	assert.equal(checkPassword("test password", null), false);
});

test("token hashes and comparisons handle unequal lengths", () => {
	assert.equal(sha256("token"), sha256("token"));
	assert.equal(safeEqual("same", "same"), true);
	assert.equal(safeEqual("same", "different"), false);
});
