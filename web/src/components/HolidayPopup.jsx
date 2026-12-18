import { useEffect, useState } from "react";

const STORAGE_KEY = "mathlabos-holiday-seen-v3";

function detectHoliday(now = new Date()) {
	const m = now.getMonth() + 1;
	const d = now.getDate();
	const y = now.getFullYear();

	// Merry Christmas: Dec 15 - Dec 30
	if (m === 12 && d >= 15 && d <= 30) {
		return {
			id: `xmas-${y}`,
			theme: "christmas",
			tag: "Holiday Update",
			title: "Merry Christmas!",
			lead: "Hope everyone is having a great break.",
			paragraphs: [
				"Thanks for hanging out on MathLabOS this year. A ton just dropped in v2.0 — Discord-style chat with voice channels, custom roles, @everyone pings, desktop widgets, and 12 arcade games with live leaderboards.",
				"If you had an older account before the update, you'll get a quick migration screen when you sign in (you can keep your same password and save your backup codes).",
				"Have a great Christmas and enjoy the break — see y'all in chat.",
			],
			signature: "— Jordan",
			cta: "Got it",
			laterLabel: "Show again later",
		};
	}

	// Happy New Year: Dec 31 - Jan 10
	const targetYear = m === 12 ? y + 1 : y;
	if ((m === 12 && d === 31) || (m === 1 && d <= 10)) {
		return {
			id: `ny-${targetYear}`,
			theme: "newyear",
			tag: `${targetYear}`,
			title: `Happy New Year ${targetYear}!`,
			lead: `Welcome to ${targetYear} on MathLabOS.`,
			paragraphs: [
				`Happy New Year everyone! Thanks for sticking around and helping shape MathLabOS into what it is today.`,
				`Check out the new Arcade & Leaderboards app, try out the Typing Studio, hop in voice rooms with friends, and make sure you've saved your backup recovery codes in Account Security.`,
				`Here's to a great ${targetYear}.`,
			],
			signature: "— Jordan",
			cta: "Let's go",
			laterLabel: "Show again later",
		};
	}

	return null;
}

function hasSeen(holidayId, account) {
	try {
		const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
		return raw[`${account || "anon"}:${holidayId}`] === true;
	} catch {
		return false;
	}
}

function markSeen(holidayId, account) {
	try {
		const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
		raw[`${account || "anon"}:${holidayId}`] = true;
		localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
	} catch {}
}

export default function HolidayPopup({ account }) {
	const [holiday, setHoliday] = useState(null);

	useEffect(() => {
		const h = detectHoliday();
		if (h && !hasSeen(h.id, account)) {
			setHoliday(h);
		}
	}, [account]);

	useEffect(() => {
		if (!holiday) return;
		const onKey = (e) => {
			if (e.key === "Escape") dismiss(true);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	function dismiss(remember = true) {
		if (remember && holiday) markSeen(holiday.id, account);
		setHoliday(null);
	}

	if (!holiday) return null;

	const isXmas = holiday.theme === "christmas";
	const accent = isXmas ? "#81c995" : "#8ab4f8";

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label={holiday.title}
			onClick={() => dismiss(true)}
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 99999,
				display: "grid",
				placeItems: "center",
				padding: 16,
				background: "rgba(10, 12, 16, 0.72)",
				backdropFilter: "blur(8px)",
				WebkitBackdropFilter: "blur(8px)",
			}}
		>
			<div
				onClick={(e) => e.stopPropagation()}
				style={{
					width: "100%",
					maxWidth: 460,
					borderRadius: 18,
					padding: "24px 24px 20px",
					background: "#1f2229",
					border: "1px solid rgba(255, 255, 255, 0.1)",
					boxShadow: "0 20px 56px rgba(0, 0, 0, 0.5)",
					color: "#e8eaed",
				}}
			>
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
					<span style={{ fontSize: 12, fontWeight: 600, color: accent, letterSpacing: "0.02em" }}>
						{holiday.tag}
					</span>
					<button
						type="button"
						aria-label="Close"
						onClick={() => dismiss(true)}
						style={{ background: "none", border: 0, color: "#9aa0a6", fontSize: 18, lineHeight: 1, cursor: "pointer", padding: "2px 6px" }}
					>
						×
					</button>
				</div>

				<h2 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 700, color: "#fff" }}>
					{holiday.title}
				</h2>
				<p style={{ margin: "0 0 16px", fontSize: 13.5, color: "#9aa0a6" }}>
					{holiday.lead}
				</p>

				<div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16, fontSize: 13.5, lineHeight: 1.55, color: "#d2d6dc" }}>
					{holiday.paragraphs.map((p, i) => (
						<p key={i} style={{ margin: 0 }}>{p}</p>
					))}
				</div>

				<div style={{ fontSize: 13, fontWeight: 600, color: "#e8eaed", marginBottom: 18 }}>
					{holiday.signature}
				</div>

				<div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
					<button
						type="button"
						onClick={() => dismiss(false)}
						style={{
							padding: "9px 14px",
							borderRadius: 10,
							border: "1px solid rgba(255,255,255,0.14)",
							background: "transparent",
							color: "#cbd5e1",
							fontSize: 13,
							fontWeight: 500,
							cursor: "pointer",
						}}
					>
						{holiday.laterLabel}
					</button>
					<button
						type="button"
						onClick={() => dismiss(true)}
						style={{
							padding: "9px 18px",
							borderRadius: 10,
							border: 0,
							background: accent,
							color: "#111318",
							fontSize: 13,
							fontWeight: 700,
							cursor: "pointer",
						}}
					>
						{holiday.cta}
					</button>
				</div>
			</div>
		</div>
	);
}
