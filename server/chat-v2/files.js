// server/chat-v2/files.js
// File upload helpers for chat-v2. Files are stored as base64 in the database.

export const MEMBER_MAX = 25 * 1024 * 1024;        // 25 MB for members
export const VOICE_MAX  = 8  * 1024 * 1024;        // ~2 min compressed audio

export const ALLOWED_MIME = {
	"image/png":        "image",
	"image/jpeg":       "image",
	"image/gif":        "image",
	"image/webp":       "image",
	"video/mp4":        "video",
	"video/webm":       "video",
	"application/pdf":  "document",
	"text/plain":       "document",
	"application/zip":  "archive",
	"audio/webm":       "voice",
	"audio/ogg":        "voice",
	"audio/mp4":        "voice",
	"audio/wav":        "voice",
};

/** Return "image"|"video"|"document"|"archive"|"voice" or null. */
export function kindOf(mime) {
	return ALLOWED_MIME[mime] || null;
}

/** Read the entire request body as a Buffer, up to `limit` bytes. */
export function readRaw(req, limit) {
	return new Promise((resolve, reject) => {
		let size = 0;
		let done = false;
		const chunks = [];
		const fail = (err) => {
			if (done) return;
			done = true;
			reject(err);
		};
		req.on("data", (chunk) => {
			if (done) return;
			size += chunk.length;
			if (size > limit) {
				fail(new Error("File too large."));
				req.destroy?.();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			if (done) return;
			done = true;
			resolve(Buffer.concat(chunks));
		});
		req.on("error", fail);
		req.on("close", () => {
			if (!done && req.complete === false) fail(new Error("Upload aborted."));
		});
	});
}
