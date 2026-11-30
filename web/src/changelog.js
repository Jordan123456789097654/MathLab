// What changed in each version of MathLab, newest first. Add a new entry at the top for every release.
export const CHANGELOG = [
	{
		version: "1.1",
		date: "2026-11-30",
		changes: [
			"Accounts now need approval. New sign-ups wait for an admin to accept them, and no one can use MathLab until they are approved.",
			"Everyone must sign in. There is no longer a read-only visitor mode.",
			"Contact form replies: admins can answer a message, and you can reply back from Settings.",
			"Global chat at mathlab://chat with replies, edits, deletes, reactions, mentions, typing and presence.",
			"Changelog in Settings.",
		],
	},
	{
		version: "1.0",
		date: "2026-11-29",
		changes: [
			"Chrome-style browser: tabs, tab groups, pinned tabs, bookmarks with folders, history and find in page.",
			"Light, dark and system themes. Editable keyboard shortcuts.",
			"Community extensions: install, update, settings and publishing with starter templates.",
			"Username and password accounts, with password change and signed-in sessions you can review.",
			"Admin panel with users, reports, feedback, settings, server health and the error log.",
			"Terms of Service, Privacy Policy and Acceptable Use Policy.",
		],
	},
];
