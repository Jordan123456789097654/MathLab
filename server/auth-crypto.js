import crypto from "node:crypto";
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
export function sha256(text) {
	return crypto.createHash("sha256").update(text).digest("hex");
}

export function safeEqual(a, b) {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function hashPassword(password) {
	const salt = crypto.randomBytes(16).toString("hex");
	const hash = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString("hex");
	return { v: 2, ...SCRYPT_PARAMS, salt, hash };
}

export function checkPassword(password, record) {
	if (typeof password !== "string" || !record || !record.salt || !record.hash) return false;
	const opts = record.v === 2
		? { N: Number(record.N) || 16384, r: Number(record.r) || 8, p: Number(record.p) || 1 }
		: SCRYPT_PARAMS;
	const hash = crypto.scryptSync(password, record.salt, 64, opts).toString("hex");
	return safeEqual(hash, record.hash);
}

