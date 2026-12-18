import { useEffect, useState } from "react";

const STORAGE_KEY = "mathlabos-holiday-seen-v1";

function detectHoliday(now = new Date()) {
	const m = now.getMonth() + 1; // 1-12
	const d = now.getDate(); // 1-31
	const y = now.getFullYear();

	// Merry Christmas: Dec 18 - Dec 26
	if (m === 12 && d >= 18 && d <= 26) {
		return {
			id: `xmas-${y}`,
			theme: "christmas",
			emoji: "🎄",
			badge: "HOLIDAY ANNOUNCEMENT",
			title: "Merry Christmas from MathLabOS!",
			subtitle: `Wishing you joy, peace, and a wonderful holiday season, ${y}!`,
			body: "Thank you for being part of the MathLabOS v2.0 community. Enjoy the festive season with friends in Chat, Voice Rooms, and the Desktop.",
			cta: "Celebrate & Continue",
			accents: ["❄️", "🎁", "⭐", "🔔", "✨"],
		};
	}

	// Happy New Year: Dec 31 - Jan 2
	const targetYear = m === 12 ? y + 1 : y;
	if ((m === 12 && d === 31) || (m === 1 && d <= 2)) {
		return {
			id: `ny-${targetYear}`,
			theme: "newyear",
			emoji: "🎆",
			badge: "NEW YEAR CELEBRATION",
			title: `Happy New Year ${targetYear}!`,
			subtitle: `Welcome to ${targetYear} on MathLabOS!`,
			body: `Wishing everyone an awesome, productive, and fun ${targetYear}. Thank you for growing with MathLabOS!`,
			cta: `Cheers to ${targetYear}!`,
			accents: ["🎉", "✨", "🥂", "🎇", "🌟"],
		};
	}

	return null;
}

function hasSeen(holidayId, account) {
	try {
		const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
		const key = `${account || "anon"}:${holidayId}`;
		return raw[key] === true;
	} catch {
		return false;
	}
}

function markSeen(holidayId, account) {
	try {
		const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
		const key = `${account || "anon"}:${holidayId}`;
		raw[key] = true;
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
			if (e.key === "Escape") dismiss();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	function dismiss() {
		if (holiday) markSeen(holiday.id, account);
		setHoliday(null);
	}

	if (!holiday) return null;

	const isXmas = holiday.theme === "christmas";
	const bgGradient = isXmas
		? "linear-gradient(145deg, #172a20 0%, #1c1f26 52%, #2c161b 100%)"
		: "linear-gradient(145deg, #191730 0%, #1b1e28 52%, #2b2114 100%)";
	const borderGlow = isXmas
		? "1px solid rgba(129, 201, 149, 0.35)"
		: "1px solid rgba(253, 214, 99, 0.4)";
	const badgeStyle = isXmas
		? { background: "rgba(52, 168, 83, 0.18)", color: "#81c995", border: "1px solid rgba(129, 201, 149, 0.35)" }
		: { background: "rgba(251, 188, 4, 0.18)", color: "#fdd663", border: "1px solid rgba(253, 214, 99, 0.35)" };
	const btnGradient = isXmas
		? "linear-gradient(135deg, #2e7d32, #c62828)"
		: "linear-gradient(135deg, #7e57c2, #f9a825)";

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label={holiday.title}
			onClick={dismiss}
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 99999,
				display: "grid",
				placeItems: "center",
				padding: 16,
				background: "rgba(8, 10, 14, 0.72)",
				backdropFilter: "blur(10px)",
				WebkitBackdropFilter: "blur(10px)",
			}}
		>
			<div
				onClick={(e) => e.stopPropagation()}
				style={{
					width: "100%",
					maxWidth: 440,
					borderRadius: 24,
					padding: "28px 26px 24px",
					background: bgGradient,
					border: borderGlow,
					boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
					color: "#f1f3f4",
					textAlign: "center",
					position: "relative",
				}}
			>
				<div style={{ fontSize: 12, letterSpacing: "0.08em", fontWeight: 700, display: "inline-block", padding: "4px 12px", borderRadius: 999, marginBottom: 14, ...badgeStyle }}>
					{holiday.badge}
				</div>

				<div style={{ fontSize: 54, lineHeight: 1.1, marginBottom: 8 }}>{holiday.emoji}</div>

				<div style={{ display: "flex", justifyContent: "center", gap: 10, fontSize: 18, marginBottom: 10, opacity: 0.9 }}>
					{holiday.accents.map((a, i) => <span key={i}>{a}</span>)}
				</div>

				<h2 style={{ margin: "0 0 8px", fontSize: 22, fontWeight: 700, color: "#fff" }}>
					{holiday.title}
				</h2>
				<p style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 600, color: isXmas ? "#a8dab5" : "#fde293" }}>
					{holiday.subtitle}
				</p>
				<p style={{ margin: "0 0 22px", fontSize: 13.5, lineHeight: 1.55, color: "#cbd5e1" }}>
					{holiday.body}
				</p>

				<button
					type="button"
					onClick={dismiss}
					style={{
						width: "100%",
						padding: "11px 18px",
						borderRadius: 12,
						border: 0,
						background: btnGradient,
						color: "#fff",
						fontSize: 14,
						fontWeight: 700,
						cursor: "pointer",
						boxShadow: "0 8px 20px rgba(0,0,0,0.3)",
					}}
				>
					{holiday.cta}
				</button>
			</div>
		</div>
	);
}
