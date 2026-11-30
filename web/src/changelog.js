// What changed in each version of MathLab, newest first. Add a new entry at the top for every release.
export const CHANGELOG = [
	{
		version: "1.2",
		date: "2026-11-30",
		changes: [
			"MathLabOS desktop is the landing page. The browser is an app inside it, and the standalone browser page is gone.",
			"Sign-in: username then password, a MathLabOS logo background, 'keep me signed in' on this device, and remembered accounts (usernames only).",
			"Sign-up approval removed: new accounts can use MathLabOS straight away.",
			"Window title bars and overview restyled to match ChromeOS. Escape closes the overview.",
			"Shelf: auto-hide, right-click menus to pin, close and open windows, and pinned apps remembered on this device.",
			"Quick Settings: Wi-Fi status, Do Not Disturb, Night Light, high contrast, screen capture, volume and brightness, lock, sign out and restart, plus a calendar from the clock.",
			"Notifications centre grouped by app, with per-item and per-app clear and a Do Not Disturb switch.",
			"Settings in ChromeOS style with search and sections for Network, Accounts, Device, Personalization, Accessibility, Privacy and security, Apps and About.",
			"Screenshots (full screen, window or region) saved to Files, and a Photos gallery for Camera captures.",
			"Storage warning at 85% full.",
			"Every built-in wallpaper shows the MathLabOS logo.",
			"Admin app: all accounts listed with status, role, sessions and storage, with reason-required actions, including bans.",
			"Admin terminal: about 25 more commands for managing accounts, apps, maintenance, announcements and chat, with ban and unban.",
			"Fixes: sign-in state kept across reloads, the Admin app opens for administrators, the launcher is on screen, Files buttons use the dark theme, and new accounts no longer error in chat.",
		],
	},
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
