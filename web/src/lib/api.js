// Calls the MathLab server. Throws an Error whose message is the server's explanation.
export async function api(method, url, body) {
	const hasBody = body !== undefined;
	const res = await fetch(url, {
		method,
		credentials: "same-origin",
		headers: hasBody ? { "Content-Type": "application/json" } : {},
		body: hasBody ? JSON.stringify(body) : undefined,
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		const err = new Error(data.error || `Request failed (${res.status})`);
		err.data = data;
		throw err;
	}
	return data;
}

export function timeAgo(ts) {
	if (!ts) return "never";
	const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
	if (seconds < 60) return "just now";
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return minutes + " min ago";
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return hours + " h ago";
	return new Date(ts).toLocaleDateString();
}
