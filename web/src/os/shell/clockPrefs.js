// One place for the clock's settings: 24-hour time, seconds, and the date format.
// Used by the tray, the clock app and Settings, so they always agree.
const SHELL_KEY = "mathlabos-shell-v1";

export function readClockPrefs() {
	let shell = {};
	try {
		shell = JSON.parse(localStorage.getItem(SHELL_KEY) || "{}");
	} catch {}
	const dateFormat = ["browser", "dmy", "mdy"].includes(shell.dateFormat) ? shell.dateFormat : "browser";
	return { use24h: shell.use24h === true, showSeconds: shell.showSeconds === true, dateFormat };
}

// Time such as "9:05 AM", "21:05", or "21:05:33" when seconds are on.
export function formatClockTime(date, prefs = readClockPrefs(), timeZone) {
	return new Intl.DateTimeFormat(undefined, {
		hour: "numeric",
		minute: "2-digit",
		second: prefs.showSeconds ? "2-digit" : undefined,
		hour12: !prefs.use24h,
		timeZone,
	}).format(date);
}

// Date such as "Mon, Dec 7", "07/12/2026" (day first) or "12/07/2026" (month first).
export function formatClockDate(date, prefs = readClockPrefs(), timeZone) {
	if (prefs.dateFormat === "dmy" || prefs.dateFormat === "mdy") {
		const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).formatToParts(date);
		const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
		const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone }).format(date);
		const numeric = prefs.dateFormat === "dmy"
			? `${get("day")}/${get("month")}/${get("year")}`
			: `${get("month")}/${get("day")}/${get("year")}`;
		return `${weekday}, ${numeric}`;
	}
	return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", timeZone }).format(date);
}
