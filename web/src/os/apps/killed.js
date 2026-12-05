// Apps an administrator has force-closed for everyone. Kept in step with the server's kill list.
let killed = new Set();

export function setKilled(appIds) {
	killed = new Set(appIds);
}

export function isKilled(appId) {
	return killed.has(appId);
}
