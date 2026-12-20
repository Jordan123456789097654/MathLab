import test from "node:test";
import assert from "node:assert/strict";
import { createZip, crc32 } from "../../lib/zip.js";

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
