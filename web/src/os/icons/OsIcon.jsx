// MathLabOS icons: modern ChromeOS-style squircle app icons with custom gradients
// when rendered as app icons (size >= 22), and crisp monochrome 24x24 vectors
// for small tray/menu UI controls.
import { Icon as BaseIcon } from "../../components/Icons.jsx";

const PATHS = {
	globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26zm.81 2h2.95a15.65 15.65 0 0 0 1.38 3.56A8.03 8.03 0 0 1 5.07 16zM8 8H5.07a8.03 8.03 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8 8zm4 11.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.8 14.8 0 0 1 0-4h4.68a14.8 14.8 0 0 1 0 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38z",
	gamepad: "M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-10 7H8v3H6v-3H3v-2h3V8h2v3h3v2zm4.5 2c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4-3c-.83 0-1.5-.67-1.5-1.5S18.67 9 19.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z",
	chat: "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-3 9H7V9h10v2zm-4 4H7v-2h6v2zm4-8H7V5h10v2z",
	settings: "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
	folder: "M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z",
	camera: "M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2L7.17 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3.17L15 2H9z",
	edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
	calc: "M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 14H7v-2h3v2zm0-4H7v-2h3v2zm0-4H7V7h3v2zm6 8h-4v-2h4v2zm0-4h-4v-2h4v2zm0-4h-4V7h4v2z",
	clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.41V7h-2v7h6v-2h-4z",
	code: "M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z",
	terminal: "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM6.4 9.4l3 2.6-3 2.6-1.2-1.4 1.6-1.2-1.6-1.2 1.2-1.4zM12 15h6v1.8h-6z",
	store: "M18 6h-2a4 4 0 0 0-8 0H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2zm-6-2a2 2 0 0 1 2 2h-4a2 2 0 0 1 2-2z",
	shield: "M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z",
	mail: "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
	activity: "M3 12h4l3-8 4 16 3-8h4v2h-3l-3 8-4-16-3 8H3z",
	wifi: "M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3a4.237 4.237 0 0 0-6 0zm-4-4l2 2a7.074 7.074 0 0 1 10 0l2-2C15.14 9.14 8.87 9.14 5 13z",
	battery: "M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4z",
	bell: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z",
	volume: "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8c1.29-.6 2.5-1.46 2.5-3z",
	apps: "M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z",
	power: "M13 3h-2v10h2V3zm4.83 2.17l-1.42 1.42A6.92 6.92 0 0 1 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.21 1.02-4.18 2.6-5.46L6.17 5.12A8.96 8.96 0 0 0 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.79-1.27-5.28-3.17-6.83z",
	check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
	lock: "M12 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm6-9h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zM8.9 6a3.1 3.1 0 0 1 6.2 0v2H8.9V6z",
	wallpaper: "M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z",
	people: "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5z",
	book: "M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1z",
	notes: "M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zM8 7h8v2H8V7zm0 4h8v2H8v-2zm0 4h5v2H8v-2z",
	sparkle: "M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z",
};

const APP_THEMES = {
	globe:     ["#2563eb", "#06b6d4"],
	gamepad:   ["#7c3aed", "#ec4899"],
	folder:    ["#0284c7", "#38bdf8"],
	chat:      ["#5865f2", "#8b5cf6"],
	settings:  ["#475569", "#1e293b"],
	book:      ["#d97706", "#f59e0b"],
	code:      ["#0ea5e9", "#2563eb"],
	camera:    ["#e11d48", "#fb7185"],
	notes:     ["#ca8a04", "#facc15"],
	calc:      ["#059669", "#10b981"],
	clock:     ["#4f46e5", "#818cf8"],
	activity:  ["#0891b2", "#2dd4bf"],
	terminal:  ["#18181b", "#3f3f46"],
	store:     ["#0d9488", "#0284c7"],
	sparkle:   ["#ea580c", "#ec4899"],
	shield:    ["#dc2626", "#991b1b"],
	wallpaper: ["#9333ea", "#ec4899"],
	people:    ["#0284c7", "#14b8a6"],
	// Games
	snake:       ["#16a34a", "#4ade80"],
	game2048:    ["#d97706", "#fbbf24"],
	minesweeper: ["#475569", "#64748b"],
	tictactoe:   ["#2563eb", "#60a5fa"],
	memory:      ["#9333ea", "#c084fc"],
	typing:      ["#0d9488", "#2dd4bf"],
	// Productivity
	calendar:    ["#2563eb", "#38bdf8"],
	todo:        ["#059669", "#34d399"],
	stickies:    ["#eab308", "#fde047"],
	pomodoro:    ["#dc2626", "#f87171"],
	paint:       ["#db2777", "#f472b6"],
	flashcards:  ["#7c3aed", "#a78bfa"],
	// Fun
	piano:       ["#1e293b", "#475569"],
	drums:       ["#ea580c", "#fb923c"],
	synth:       ["#6d28d9", "#ec4899"],
	dice:        ["#0891b2", "#22d3ee"],
	eightball:   ["#111827", "#374151"],
	puzzle:      ["#0284c7", "#38bdf8"],
	// Maths
	graphing:    ["#4f46e5", "#6366f1"],
	times:       ["#059669", "#10b981"],
	fractions:   ["#d97706", "#fbbf24"],
	mental:      ["#9333ea", "#ec4899"],
	equations:   ["#0284c7", "#2563eb"],
	periodic:    ["#0d9488", "#14b8a6"],
};

// Library apps. Each entry is a list of shapes: { d } is filled, { d, s: true } is a 2px rounded stroke.
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;
const dot = (x, y) => `M${x} ${y}h.01`;

const LIBRARY = {
	// Games
	snake: [{ d: "M4 17C8 9 12 17 16 9s3-4 4-4", s: true }, { d: circle(20, 5, 1.8) }],
	game2048: [{ d: box(3, 3, 8, 8) }, { d: box(13, 3, 8, 8), s: true }, { d: box(3, 13, 8, 8), s: true }, { d: box(13, 13, 8, 8) }],
	minesweeper: [{ d: circle(12, 13, 5.5) }, { d: "M12 3v3M12 20v1M5 13H3M21 13h-2M7 8L5.5 6.5M17 8l1.5-1.5M7 18l-1.5 1.5M17 18l1.5 1.5", s: true }],
	tictactoe: [{ d: "M9 3v18M15 3v18M3 9h18M3 15h18", s: true }, { d: "M4.5 4.5l3 3M7.5 4.5l-3 3", s: true }, { d: circle(19.5, 19.5, 2), s: true }],
	memory: [{ d: "M3 6h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z", s: true }, { d: "M10 4h10a1 1 0 0 1 1 1v11", s: true }, { d: dot(8, 12) }, { d: dot(10, 15) }],
	typing: [{ d: "M2 6h20v12H2z", s: true }, { d: "M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12", s: true }],
	// Productivity
	calendar: [{ d: "M3 5h18v16H3z", s: true }, { d: "M3 10h18M8 2v4M16 2v4", s: true }, { d: dot(8, 15) }, { d: dot(12, 15) }, { d: dot(16, 15) }],
	todo: [{ d: "M3 3h18v18H3z", s: true }, { d: "M7 12l3 3 7-7", s: true }],
	stickies: [{ d: "M5 3h14v18H5z", s: true }, { d: "M8 8h8M8 12h8M8 16h5", s: true }],
	pomodoro: [{ d: circle(12, 13, 8), s: true }, { d: "M12 13V9M9 2h6M12 2v3", s: true }],
	paint: [{ d: circle(12, 12, 9.5), s: true }, { d: dot(7.5, 9), s: true }, { d: dot(12, 7), s: true }, { d: dot(16.5, 10), s: true }, { d: dot(7.5, 15), s: true }],
	flashcards: [{ d: "M8 3h13v14H8z", s: true }, { d: "M4 7v14h13", s: true }, { d: "M11 9h5M11 12h3", s: true }],
	// Fun
	piano: [{ d: "M2 4h20v16H2z", s: true }, { d: "M5.5 4h3v9h-3zM10.5 4h3v9h-3zM15.5 4h3v9h-3z" }, { d: "M8.5 13v7M13.5 13v7", s: true }],
	drums: [{ d: "M3 8v8c0 1.7 4 3 9 3s9-1.3 9-3V8", s: true }, { d: "M3 8c0-1.7 4-3 9-3s9 1.3 9 3-4 3-9 3-9-1.3-9-3z", s: true }, { d: "M5 2l4 5M19 2l-4 5", s: true }],
	synth: [{ d: "M2 7h20v11H2z", s: true }, { d: circle(6, 10.5, 1.6) }, { d: circle(12, 10.5, 1.6) }, { d: circle(18, 10.5, 1.6) }, { d: "M5 15.5h14", s: true }],
	dice: [{ d: "M3 3h18v18H3z", s: true }, { d: circle(8, 8, 1.4) }, { d: circle(12, 12, 1.4) }, { d: circle(16, 16, 1.4) }],
	eightball: [{ d: circle(12, 12, 9.5), s: true }, { d: circle(12, 12, 4) }],
	puzzle: [{ d: box(3, 3, 8, 8) }, { d: box(13, 3, 8, 8) }, { d: box(3, 13, 8, 8) }, { d: box(13, 13, 8, 8), s: true }],
	// Maths
	graphing: [{ d: "M3 3v18h18", s: true }, { d: "M5 17c4-10 6-2 9-6s4-6 7-7", s: true }],
	times: [{ d: "M6 6l12 12M18 6L6 18", s: true }],
	fractions: [{ d: circle(12, 12, 8.5), s: true }, { d: "M12 12V3.5a8.5 8.5 0 0 1 8.5 8.5z" }],
	mental: [{ d: "M9 18h6M10 21h4", s: true }, { d: "M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.3 1 2.2V16h6v-.3c0-.9.3-1.6 1-2.2A6 6 0 0 0 12 3z", s: true }],
	equations: [{ d: "M4 7h16M12 3v18M8 21h8", s: true }, { d: "M5 7l-3 7h6zM19 7l-3 7h6z", s: true }],
	periodic: [{ d: box(3, 3, 4, 4) }, { d: box(9, 3, 4, 4), s: true }, { d: box(15, 3, 4, 4) }, { d: box(3, 9, 4, 4), s: true }, { d: box(9, 9, 4, 4) }, { d: box(15, 9, 4, 4), s: true }, { d: box(3, 15, 4, 4) }, { d: box(9, 15, 4, 4), s: true }, { d: box(15, 15, 4, 4) }],
};

export function Icon({ name, size = 20, className, title }) {
	const label = title ? { role: "img" } : {};
	const theme = APP_THEMES[name];
	const isAppBadge = Boolean(theme && size >= 22);
	const shapes = LIBRARY[name];

	if (isAppBadge) {
		const [c1, c2] = theme;
		const glyphColor = name === "terminal" ? "#4ade80" : "#ffffff";
		const innerSize = Math.round(size * 0.58);
		return (
			<span
				className={className}
				title={title}
				aria-hidden={title ? undefined : "true"}
				{...label}
				style={{
					display: "inline-flex",
					alignItems: "center",
					justifyContent: "center",
					width: size,
					height: size,
					borderRadius: Math.round(size * 0.28),
					background: `linear-gradient(135deg, ${c1}, ${c2})`,
					color: glyphColor,
					boxShadow: "0 2px 6px rgba(0,0,0,0.32), inset 0 1px 0 rgba(255,255,255,0.22)",
					flexShrink: 0,
				}}
			>
				{shapes ? (
					<svg width={innerSize} height={innerSize} viewBox="0 0 24 24" fill="none">
						{shapes.map((shape, i) =>
							shape.s ? (
								<path key={i} d={shape.d} stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
							) : (
								<path key={i} d={shape.d} fill="currentColor" />
							),
						)}
					</svg>
				) : (
					<svg width={innerSize} height={innerSize} viewBox="0 0 24 24" fill="currentColor">
						<path d={PATHS[name]} />
					</svg>
				)}
			</span>
		);
	}

	if (shapes) {
		return (
			<svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden={title ? undefined : "true"} {...label}>
				{title && <title>{title}</title>}
				{shapes.map((shape, i) =>
					shape.s ? (
						<path key={i} d={shape.d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
					) : (
						<path key={i} d={shape.d} fill="currentColor" />
					),
				)}
			</svg>
		);
	}
	const d = PATHS[name];
	if (!d) return <BaseIcon name={name} size={size} className={className} title={title} />;
	return (
		<svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden={title ? undefined : "true"} {...label}>
			{title && <title>{title}</title>}
			<path d={d} />
		</svg>
	);
}
