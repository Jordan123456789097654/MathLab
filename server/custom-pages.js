// Admin-made built-in pages: mathlab://<name> shows a list of links.
const RESERVED = ["settings", "history", "downloads", "bookmarks", "admin", "extensions", "chat", "messages", "newtab"];
const SLUG_RE = /^[a-z][a-z0-9]{1,23}$/;

function clip(v, max) {
	return String(v || "").trim().slice(0, max);
}

// Returns the URL if it is http or https, otherwise null.
export function safeUrl(input) {
	try {
		const u = new URL(String(input || "").trim());
		return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
	} catch {
		return null;
	}
}

export function validPage(body) {
	const slug = String(body?.slug || "").trim().toLowerCase();
	if (!SLUG_RE.test(slug)) return { error: "Name must be 2 to 24 letters or numbers and start with a letter." };
	if (RESERVED.includes(slug)) return { error: "That name is reserved." };
	const title = clip(body?.title, 80);
	if (!title) return { error: "Give the page a title." };
	const links = (Array.isArray(body?.links) ? body.links : [])
		.slice(0, 50)
		.map((l) => ({ title: clip(l?.title, 80), url: safeUrl(l?.url), embed: l?.embed === true }))
		.filter((l) => l.url)
		.map((l) => ({ title: l.title || new URL(l.url).hostname, url: l.url, embed: l.embed }));
	if (!links.length) return { error: "Add at least one link that starts with http:// or https://." };
	return { slug, title, links };
}
