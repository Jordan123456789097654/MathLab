import { useEffect, useState } from "react";

const STORAGE_KEY = "mathlabos-holiday-seen-v2";

function detectHoliday(now = new Date()) {
	const m = now.getMonth() + 1; // 1-12
	const d = now.getDate(); // 1-31
	const y = now.getFullYear();

	// Merry Christmas: Dec 15 - Dec 30 (16 days)
	if (m === 12 && d >= 15 && d <= 30) {
		return {
			id: `xmas-${y}`,
			theme: "christmas",
			emoji: "🎄",
			badge: "CHRISTMAS HOLIDAY ANNOUNCEMENT • DEC 15 – DEC 30",
			title: "Merry Christmas from MathLabOS!",
			subtitle: `Wishing our entire community a joyful, peaceful, and unforgettable ${y} holiday season!`,
			sections: [
				{
					heading: "✨ A Holiday Note from Jordan & MathLabOS",
					text: "Thank you for being part of MathLabOS this year! Whether you're here to study, customize your ChromeOS desktop, hang out with friends in Discord-style Chat, or explore the web, we're grateful to have you in the community. Take time to relax, celebrate with family and friends, and enjoy everything new in MathLabOS v2.0.",
				},
				{
					heading: "🎁 What's New for the Holidays (v2.0 Highlights)",
					items: [
						"🎙️ Voice Channels & 1-on-1 DM Calls — Hop into Study Room, Lounge, or Gaming with noise suppression, Push-to-Talk, and screen sharing.",
						"🎨 Collaborative Whiteboard — Draw, solve math problems, or play Pictionary live inside any channel or DM.",
						"🛡️ Upgraded v2 Account Security — scrypt-v2 protection, 8 Backup Recovery Codes, and Trusted Devices.",
						"🧩 ChromeOS Desktop Widgets & Store — Toggle the Verse of the Day, Clock, Weather, Sticky Note, Pomodoro, and System Monitor widgets, plus rate apps and climb Arcade Leaderboards.",
					],
				},
				{
					heading: "❄️ Holiday Community Guidelines",
					text: "Keep chats friendly, respectful, and welcoming for everyone. Harassment, impersonation, and spam are automatically filtered and moderated so everyone can enjoy a safe holiday hangout.",
				},
			],
			cta: "Celebrate & Continue to MathLabOS",
			laterLabel: "Remind me next time",
			accents: ["❄️", "🎁", "⭐", "🔔", "🦌", "🎅", "✨"],
		};
	}

	// Happy New Year: Dec 31 - Jan 10 (11 days)
	const targetYear = m === 12 ? y + 1 : y;
	if ((m === 12 && d === 31) || (m === 1 && d <= 10)) {
		return {
			id: `ny-${targetYear}`,
			theme: "newyear",
			emoji: "🎆",
			badge: `NEW YEAR CELEBRATION • DEC 31 – JAN 10`,
			title: `Happy New Year ${targetYear}!`,
			subtitle: `Welcome to ${targetYear} on MathLabOS v2.0 — bigger, faster, and better than ever!`,
			sections: [
				{
					heading: "🥂 Cheers to a Brand New Year",
					text: `Happy New Year ${targetYear} from everyone at MathLabOS! Thank you for helping shape MathLabOS into a full ChromeOS-inspired desktop, browser, and community hub. Here's to another year of learning, building, gaming, and hanging out together.`,
				},
				{
					heading: "🚀 Start the Year Strong on MathLabOS",
					items: [
						"🏆 Arcade Leaderboards & Achievements — Set new high scores in Snake, 2048, Minesweeper, and Typing Test to unlock badges.",
						"🗂️ Browser Workspaces & Split-Screen — Organize School, Research, and Gaming tabs side-by-side with built-in AdBlock.",
						"☁️ OS Cloud Sync — Your Notes, To-Do lists, Calendar, Stickies, and Desktop layout follow your v2 account everywhere.",
						"📅 Scheduled Messages & /remind — Plan announcements, reminders, and study sessions right inside Chat.",
					],
				},
				{
					heading: "🌟 Keep Your Account Safe in " + targetYear,
					text: "Make sure you've saved your 8 Backup Recovery Codes in Account Security and marked your personal browser as a Trusted Device!",
				},
			],
			cta: `Cheers to ${targetYear} — Let's Go!`,
			laterLabel: "Remind me next time",
			accents: ["🎉", "✨", "🥂", "🎇", "🎊", "🕛", "🌟"],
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
	const bgGradient = isXmas
		? "linear-gradient(145deg, #13261c 0%, #191d24 52%, #2b141a 100%)"
		: "linear-gradient(145deg, #17152e 0%, #1a1d26 52%, #2b2012 100%)";
	const borderGlow = isXmas
		? "1px solid rgba(129, 201, 149, 0.38)"
		: "1px solid rgba(253, 214, 99, 0.42)";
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
			onClick={() => dismiss(true)}
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 99999,
				display: "grid",
				placeItems: "center",
				padding: 16,
				background: "rgba(8, 10, 14, 0.76)",
				backdropFilter: "blur(12px)",
				WebkitBackdropFilter: "blur(12px)",
			}}
		>
			<div
				onClick={(e) => e.stopPropagation()}
				style={{
					width: "100%",
					maxWidth: 580,
					maxHeight: "88vh",
					overflowY: "auto",
					borderRadius: 24,
					padding: "28px 28px 22px",
					background: bgGradient,
					border: borderGlow,
					boxShadow: "0 24px 72px rgba(0, 0, 0, 0.6)",
					color: "#f1f3f4",
					position: "relative",
				}}
			>
				<div style={{ textAlign: "center" }}>
					<div style={{ fontSize: 11.5, letterSpacing: "0.08em", fontWeight: 700, display: "inline-block", padding: "4px 12px", borderRadius: 999, marginBottom: 12, ...badgeStyle }}>
						{holiday.badge}
					</div>
					<div style={{ fontSize: 56, lineHeight: 1.1, marginBottom: 8 }}>{holiday.emoji}</div>
					<div style={{ display: "flex", justifyContent: "center", gap: 10, fontSize: 18, marginBottom: 12, opacity: 0.92 }}>
						{holiday.accents.map((a, i) => <span key={i}>{a}</span>)}
					</div>
					<h2 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 700, color: "#fff" }}>
						{holiday.title}
					</h2>
					<p style={{ margin: "0 0 18px", fontSize: 14, fontWeight: 600, color: isXmas ? "#a8dab5" : "#fde293" }}>
						{holiday.subtitle}
					</p>
				</div>

				<div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 20 }}>
					{holiday.sections.map((sec, idx) => (
						<div
							key={idx}
							style={{
								background: "rgba(255, 255, 255, 0.04)",
								border: "1px solid rgba(255, 255, 255, 0.08)",
								borderRadius: 14,
								padding: "12px 14px",
							}}
						>
							<h3 style={{ margin: "0 0 6px", fontSize: 13.5, fontWeight: 700, color: "#fff" }}>
								{sec.heading}
							</h3>
							{sec.text && (
								<p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "#cbd5e1" }}>
									{sec.text}
								</p>
							)}
							{Array.isArray(sec.items) && (
								<ul style={{ margin: "6px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 12.8, lineHeight: 1.45, color: "#d1d5db" }}>
									{sec.items.map((item, j) => <li key={j}>{item}</li>)}
								</ul>
							)}
						</div>
					))}
				</div>

				<div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
					<button
						type="button"
						onClick={() => dismiss(true)}
						style={{
							flex: "1 1 220px",
							padding: "12px 18px",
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
					<button
						type="button"
						onClick={() => dismiss(false)}
						style={{
							padding: "12px 16px",
							borderRadius: 12,
							border: "1px solid rgba(255,255,255,0.16)",
							background: "rgba(255,255,255,0.06)",
							color: "#e2e8f0",
							fontSize: 13,
							fontWeight: 600,
							cursor: "pointer",
						}}
					>
						{holiday.laterLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
