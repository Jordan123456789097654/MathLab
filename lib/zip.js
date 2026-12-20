// Pure-Node ZIP archive generator & extractor (Store method 0, Deflate method 8, standard CRC-32).
import { inflateRawSync } from "node:zlib";

const MAX_ZIP_ENTRIES = 100;
const MAX_ZIP_UNCOMPRESSED_BYTES = 8 * 1024 * 1024; // 8 MB

const CRC32_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let i = 0; i < 256; i++) {
		let c = i;
		for (let j = 0; j < 8; j++) {
			c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
		}
		table[i] = c >>> 0;
	}
	return table;
})();

/**
 * Compute standard IEEE 802.3 CRC-32 checksum for a Buffer.
 * @param {Buffer} buf
 * @returns {number} Unsigned 32-bit CRC-32 value
 */
export function crc32(buf) {
	let crc = 0xffffffff;
	for (let i = 0; i < buf.length; i++) {
		crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date = new Date()) {
	const year = Math.max(1980, date.getFullYear());
	const dosTime = ((date.getHours() & 0x1f) << 11)
		| ((date.getMinutes() & 0x3f) << 5)
		| ((date.getSeconds() >> 1) & 0x1f);
	const dosDate = (((year - 1980) & 0x7f) << 9)
		| (((date.getMonth() + 1) & 0x0f) << 5)
		| (date.getDate() & 0x1f);
	return { dosTime, dosDate };
}

/**
 * Create a standard uncompressed (Store method 0) ZIP archive Buffer.
 * @param {Array<{ name: string, content: string | Buffer }>} files
 * @returns {Buffer}
 */
export function createZip(files) {
	if (!Array.isArray(files)) {
		throw new TypeError("createZip(files) expects an array of { name, content } entries.");
	}

	const { dosTime, dosDate } = toDosDateTime();
	const localChunks = [];
	const centralChunks = [];
	let offset = 0;

	for (const entry of files) {
		const cleanName = String(entry?.name ?? "").replace(/^\/+/, "");
		if (!cleanName) {
			throw new Error("ZIP entry name must be a non-empty string.");
		}
		const nameBuf = Buffer.from(cleanName, "utf8");
		const dataBuf = Buffer.isBuffer(entry.content)
			? entry.content
			: Buffer.from(String(entry?.content ?? ""), "utf8");
		const crc = crc32(dataBuf);
		const size = dataBuf.length >>> 0;

		// Local File Header (30 bytes + filename)
		const localHeader = Buffer.alloc(30);
		localHeader.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
		localHeader.writeUInt16LE(20, 4);         // version needed to extract (2.0)
		localHeader.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
		localHeader.writeUInt16LE(0, 8);          // compression method: 0 (Store)
		localHeader.writeUInt16LE(dosTime, 10);
		localHeader.writeUInt16LE(dosDate, 12);
		localHeader.writeUInt32LE(crc, 14);
		localHeader.writeUInt32LE(size, 18);
		localHeader.writeUInt32LE(size, 22);
		localHeader.writeUInt16LE(nameBuf.length, 26);
		localHeader.writeUInt16LE(0, 28);         // extra field length

		localChunks.push(localHeader, nameBuf, dataBuf);

		// Central Directory File Header (46 bytes + filename)
		const centralHeader = Buffer.alloc(46);
		centralHeader.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
		centralHeader.writeUInt16LE(20, 4);         // version made by
		centralHeader.writeUInt16LE(20, 6);         // version needed to extract
		centralHeader.writeUInt16LE(0x0800, 8);     // UTF-8 filename flag
		centralHeader.writeUInt16LE(0, 10);         // compression method: 0 (Store)
		centralHeader.writeUInt16LE(dosTime, 12);
		centralHeader.writeUInt16LE(dosDate, 14);
		centralHeader.writeUInt32LE(crc, 16);
		centralHeader.writeUInt32LE(size, 20);
		centralHeader.writeUInt32LE(size, 24);
		centralHeader.writeUInt16LE(nameBuf.length, 28);
		centralHeader.writeUInt16LE(0, 30);         // extra field length
		centralHeader.writeUInt16LE(0, 32);         // file comment length
		centralHeader.writeUInt16LE(0, 34);         // disk number start
		centralHeader.writeUInt16LE(0, 36);         // internal file attributes
		centralHeader.writeUInt32LE(0, 38);         // external file attributes
		centralHeader.writeUInt32LE(offset >>> 0, 42);

		centralChunks.push(centralHeader, nameBuf);
		offset += localHeader.length + nameBuf.length + dataBuf.length;
	}

	const centralDir = Buffer.concat(centralChunks);
	const eocd = Buffer.alloc(22);
	eocd.writeUInt32LE(0x06054b50, 0);              // PK\x05\x06
	eocd.writeUInt16LE(0, 4);                       // disk number
	eocd.writeUInt16LE(0, 6);                       // central dir start disk
	eocd.writeUInt16LE(files.length, 8);            // entries on this disk
	eocd.writeUInt16LE(files.length, 10);           // total entries
	eocd.writeUInt32LE(centralDir.length >>> 0, 12);// central directory size
	eocd.writeUInt32LE(offset >>> 0, 16);           // central directory offset
	eocd.writeUInt16LE(0, 20);                      // comment length

	return Buffer.concat([...localChunks, centralDir, eocd]);
}

/**
 * Extract entries from a ZIP archive Buffer (Store method 0 & Deflate method 8).
 * Caps entries at 100 and total uncompressed size at 8 MB to prevent zip bombs.
 * @param {Buffer} buffer
 * @returns {Array<{ name: string, data: Buffer }>}
 */
export function extractZip(buffer) {
	if (!Buffer.isBuffer(buffer)) {
		throw new TypeError("extractZip(buffer) expects a Buffer.");
	}
	if (buffer.length < 22) {
		throw new Error("Invalid ZIP archive: file too small.");
	}

	// Scan backwards for End of Central Directory (PK\x05\x06)
	const minOffset = Math.max(0, buffer.length - 22 - 65535);
	let eocdOffset = -1;
	for (let i = buffer.length - 22; i >= minOffset; i--) {
		if (buffer.readUInt32LE(i) === 0x06054b50) {
			eocdOffset = i;
			break;
		}
	}
	if (eocdOffset === -1) {
		throw new Error("Invalid ZIP archive: End of Central Directory not found.");
	}

	const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
	if (totalEntries > MAX_ZIP_ENTRIES) {
		throw new Error(`ZIP archive exceeds maximum entry limit (${MAX_ZIP_ENTRIES}).`);
	}

	const cdSize = buffer.readUInt32LE(eocdOffset + 12);
	const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
	if (cdOffset + cdSize > eocdOffset) {
		throw new Error("Invalid ZIP archive: Central Directory out of bounds.");
	}

	const entries = [];
	let cursor = cdOffset;
	let totalUncompressed = 0;

	for (let i = 0; i < totalEntries; i++) {
		if (cursor + 46 > eocdOffset || buffer.readUInt32LE(cursor) !== 0x02014b50) {
			throw new Error("Invalid ZIP archive: malformed Central Directory header.");
		}
		const method = buffer.readUInt16LE(cursor + 10);
		const compSize = buffer.readUInt32LE(cursor + 20);
		const uncompSize = buffer.readUInt32LE(cursor + 24);
		const nameLen = buffer.readUInt16LE(cursor + 28);
		const extraLen = buffer.readUInt16LE(cursor + 30);
		const commentLen = buffer.readUInt16LE(cursor + 32);
		const localOffset = buffer.readUInt32LE(cursor + 42);

		if (cursor + 46 + nameLen > eocdOffset) {
			throw new Error("Invalid ZIP archive: Central Directory entry out of bounds.");
		}
		const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");
		cursor += 46 + nameLen + extraLen + commentLen;

		// Skip directory entries
		if (name.endsWith("/")) continue;

		if (entries.length >= MAX_ZIP_ENTRIES) {
			throw new Error(`ZIP archive exceeds maximum entry limit (${MAX_ZIP_ENTRIES}).`);
		}
		if (totalUncompressed + uncompSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
			throw new Error("ZIP archive exceeds maximum uncompressed size (8 MB).");
		}

		if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
			throw new Error(`Invalid ZIP archive: malformed Local File Header for "${name}".`);
		}
		const localNameLen = buffer.readUInt16LE(localOffset + 26);
		const localExtraLen = buffer.readUInt16LE(localOffset + 28);
		const dataStart = localOffset + 30 + localNameLen + localExtraLen;
		const dataEnd = dataStart + compSize;
		if (dataEnd > buffer.length) {
			throw new Error(`Invalid ZIP archive: entry "${name}" data out of bounds.`);
		}

		const compressed = buffer.subarray(dataStart, dataEnd);
		let data;
		if (method === 0) {
			data = Buffer.from(compressed);
		} else if (method === 8) {
			const remaining = MAX_ZIP_UNCOMPRESSED_BYTES - totalUncompressed;
			try {
				data = inflateRawSync(compressed, { maxOutputLength: remaining });
			} catch (err) {
				if (err?.code === "ERR_BUFFER_TOO_LARGE" || /maxOutputLength/i.test(String(err?.message))) {
					throw new Error("ZIP archive exceeds maximum uncompressed size (8 MB).");
				}
				throw new Error(`Failed to inflate ZIP entry "${name}": ${err.message}`);
			}
		} else {
			throw new Error(`Unsupported ZIP compression method (${method}) for "${name}".`);
		}

		totalUncompressed += data.length;
		if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
			throw new Error("ZIP archive exceeds maximum uncompressed size (8 MB).");
		}

		entries.push({ name, data });
	}

	return entries;
}
