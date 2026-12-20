import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { createZip, extractZip, crc32 } from "../../lib/zip.js";

test("crc32 matches standard IEEE 802.3 test vector", () => {
	assert.equal(crc32(Buffer.from("123456789", "utf8")), 0xcbf43926);
	assert.equal(crc32(Buffer.alloc(0)), 0x00000000);
});

test("createZip produces valid PK\\x03\\x04, PK\\x01\\x02, PK\\x05\\x06 headers and extracts exact entries", () => {
	const files = [
		{ name: "theme.json", content: JSON.stringify({ name: "Test Theme", accentColor: "#8ab4f8" }) },
		{ name: "folder/hello.bin", content: Buffer.from([0xde, 0xad, 0xbe, 0xef]) },
		{ name: "empty.txt", content: "" },
	];

	const zipBuf = createZip(files);
	assert.ok(Buffer.isBuffer(zipBuf));

	// Locate EOCD (PK\x05\x06) at the end of the archive
	const eocdOffset = zipBuf.length - 22;
	assert.equal(zipBuf.readUInt32LE(eocdOffset), 0x06054b50);
	assert.equal(zipBuf.readUInt16LE(eocdOffset + 8), files.length);
	assert.equal(zipBuf.readUInt16LE(eocdOffset + 10), files.length);

	const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
	const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
	assert.equal(cdOffset + cdSize, eocdOffset);

	// Walk Central Directory (PK\x01\x02) and verify each Local File Header (PK\x03\x04) + payload
	let cursor = cdOffset;
	const extracted = [];
	for (let i = 0; i < files.length; i++) {
		assert.equal(zipBuf.readUInt32LE(cursor), 0x02014b50);
		const compSize = zipBuf.readUInt32LE(cursor + 20);
		const uncompSize = zipBuf.readUInt32LE(cursor + 24);
		const nameLen = zipBuf.readUInt16LE(cursor + 28);
		const extraLen = zipBuf.readUInt16LE(cursor + 30);
		const commentLen = zipBuf.readUInt16LE(cursor + 32);
		const localOffset = zipBuf.readUInt32LE(cursor + 42);
		const cdName = zipBuf.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");

		// Verify Local File Header
		assert.equal(zipBuf.readUInt32LE(localOffset), 0x04034b50);
		assert.equal(zipBuf.readUInt16LE(localOffset + 8), 0); // Store method 0
		const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
		const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
		const localName = zipBuf.subarray(localOffset + 30, localOffset + 30 + localNameLen).toString("utf8");
		assert.equal(localName, cdName);

		const dataStart = localOffset + 30 + localNameLen + localExtraLen;
		const payload = zipBuf.subarray(dataStart, dataStart + compSize);
		assert.equal(compSize, uncompSize);
		assert.equal(zipBuf.readUInt32LE(localOffset + 14), crc32(payload));

		extracted.push({ name: cdName, payload });
		cursor += 46 + nameLen + extraLen + commentLen;
	}
	assert.equal(cursor, eocdOffset);

	assert.equal(extracted[0].name, "theme.json");
	assert.equal(extracted[0].payload.toString("utf8"), files[0].content);
	assert.equal(extracted[1].name, "folder/hello.bin");
	assert.deepEqual(extracted[1].payload, files[1].content);
	assert.equal(extracted[2].name, "empty.txt");
	assert.equal(extracted[2].payload.length, 0);
});

/**
 * Helper to build a single-entry or multi-entry Deflate (method 8) ZIP buffer for testing.
 */
function createDeflateZip(entries) {
	const localChunks = [];
	const centralChunks = [];
	let offset = 0;

	for (const { name, content, fakeUncompSize } of entries) {
		const nameBuf = Buffer.from(name, "utf8");
		const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), "utf8");
		const compBuf = deflateRawSync(rawBuf);
		const crc = crc32(rawBuf);
		const compSize = compBuf.length >>> 0;
		const uncompSize = (fakeUncompSize ?? rawBuf.length) >>> 0;

		const localHeader = Buffer.alloc(30);
		localHeader.writeUInt32LE(0x04034b50, 0);
		localHeader.writeUInt16LE(20, 4);
		localHeader.writeUInt16LE(0x0800, 6);
		localHeader.writeUInt16LE(8, 8); // Deflate
		localHeader.writeUInt32LE(crc, 14);
		localHeader.writeUInt32LE(compSize, 18);
		localHeader.writeUInt32LE(uncompSize, 22);
		localHeader.writeUInt16LE(nameBuf.length, 26);

		localChunks.push(localHeader, nameBuf, compBuf);

		const centralHeader = Buffer.alloc(46);
		centralHeader.writeUInt32LE(0x02014b50, 0);
		centralHeader.writeUInt16LE(20, 4);
		centralHeader.writeUInt16LE(20, 6);
		centralHeader.writeUInt16LE(0x0800, 8);
		centralHeader.writeUInt16LE(8, 10); // Deflate
		centralHeader.writeUInt32LE(crc, 16);
		centralHeader.writeUInt32LE(compSize, 20);
		centralHeader.writeUInt32LE(uncompSize, 24);
		centralHeader.writeUInt16LE(nameBuf.length, 28);
		centralHeader.writeUInt32LE(offset >>> 0, 42);

		centralChunks.push(centralHeader, nameBuf);
		offset += localHeader.length + nameBuf.length + compBuf.length;
	}

	const centralDir = Buffer.concat(centralChunks);
	const eocd = Buffer.alloc(22);
	eocd.writeUInt32LE(0x06054b50, 0);
	eocd.writeUInt16LE(entries.length, 8);
	eocd.writeUInt16LE(entries.length, 10);
	eocd.writeUInt32LE(centralDir.length >>> 0, 12);
	eocd.writeUInt32LE(offset >>> 0, 16);

	return Buffer.concat([...localChunks, centralDir, eocd]);
}

test("extractZip round-trips createZip (Store method 0)", () => {
	const files = [
		{ name: "theme.json", content: JSON.stringify({ name: "Roundtrip", accentColor: "#112233" }) },
		{ name: "icons/calc.png", content: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
		{ name: "empty.txt", content: "" },
	];

	const zipBuf = createZip(files);
	const extracted = extractZip(zipBuf);

	assert.equal(extracted.length, 3);
	assert.equal(extracted[0].name, "theme.json");
	assert.equal(extracted[0].data.toString("utf8"), files[0].content);
	assert.equal(extracted[1].name, "icons/calc.png");
	assert.deepEqual(extracted[1].data, files[1].content);
	assert.equal(extracted[2].name, "empty.txt");
	assert.equal(extracted[2].data.length, 0);
});

test("extractZip decompresses Deflate (method 8) entries", () => {
	const text = "MathLabOS theme pack ".repeat(100);
	const zipBuf = createDeflateZip([
		{ name: "my-theme/theme.json", content: text },
		{ name: "my-theme/readme.txt", content: "Hello Deflate!" },
	]);

	const extracted = extractZip(zipBuf);
	assert.equal(extracted.length, 2);
	assert.equal(extracted[0].name, "my-theme/theme.json");
	assert.equal(extracted[0].data.toString("utf8"), text);
	assert.equal(extracted[1].name, "my-theme/readme.txt");
	assert.equal(extracted[1].data.toString("utf8"), "Hello Deflate!");
});

test("extractZip enforces max 100 entries cap", () => {
	const files = Array.from({ length: 101 }, (_, i) => ({
		name: `file-${i}.txt`,
		content: "x",
	}));
	const zipBuf = createZip(files);
	assert.throws(() => extractZip(zipBuf), /maximum entry limit/i);
});

test("extractZip enforces max 8 MB uncompressed size cap (zip bomb protection)", () => {
	// 9 MB of zeros compresses to a tiny deflate stream, even with a spoofed uncompSize header
	const bombPayload = Buffer.alloc(9 * 1024 * 1024, 0);
	const bombZip = createDeflateZip([
		{ name: "bomb.bin", content: bombPayload, fakeUncompSize: 1024 },
	]);
	assert.throws(() => extractZip(bombZip), /maximum uncompressed size/i);
});
