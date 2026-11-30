// Calls the MathLab server. Throws an Error whose message is the server's explanation.
export async function api(method, url, body) {
	const res = await fetch(url, {
		method,
		credentials: "same-origin",
		headers: body ? { "Content-Type": "application/json" } : {},
		body: body ? JSON.stringify(body) : undefined,
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		const err = new Error(data.error || `Request failed (${res.status})`);
		Object.assign(err, data);
		throw err;
	}
	return data;
}

export function timeAgo(ts) {
	if (!ts) return "never";
	const seconds = Math.round((Date.now() - ts) / 1000);
	if (seconds < 60) return "just now";
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return minutes + " min ago";
	const hours = Math.round(minutes / 60);
	if (hours < 24) return hours + " h ago";
	return new Date(ts).toLocaleDateString();
}
