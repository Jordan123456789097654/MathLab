// Desktop surface: wallpaper, icons for pinned launcher apps, and right-click menu.

import { memo, useEffect, useRef, useState } from "react";
import { visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import { workArea } from "../windows/workArea.js";
import DailyVerse from "./DailyVerse.jsx";
import DesktopWidgets, { WIDGET_DEFS, loadWidgetsConfig, saveWidgetsConfig } from "./DesktopWidgets.jsx";

function AppIcon({ icon, size = 36 }) {
	if (!icon) return null;
	const isWord = /^[a-zA-Z][a-zA-Z0-9]*$/.test(icon);
	if (isWord) return <Icon name={icon} size={size} />;
	return <span className="os-icon-emoji" aria-hidden="true">{icon}</span>;
}

// Each entry: { name, bg } — bg is the CSS background value (without the logo layer).
// Redesigned originals (1–4) + 3 unchanged originals (5–7) + 12 new wallpapers (8–19).
const WALLPAPER_DEFS = [
	/* 1 — Ocean Depths: redesigned default, rich teal-to-indigo sweep */
	{ name: "Ocean Depths",   bg: "linear-gradient(145deg,#0b1e3d 0%,#0d4c7a 35%,#0a7ea4 65%,#06b6c8 100%)" },
	/* 2 — Midnight City: redesigned dark navy with cobalt accent */
	{ name: "Midnight City",  bg: "linear-gradient(160deg,#060b18 0%,#0f1f45 45%,#1a3a8f 80%,#2251c5 100%)" },
	/* 3 — Cosmic Violet: redesigned deep space purple */
	{ name: "Cosmic Violet",  bg: "radial-gradient(ellipse at 30% 25%,#5b21b6 0%,#1e0a40 50%,#0d0d1a 100%)" },
	/* 4 — Forest Night: redesigned dark green with emerald glow */
	{ name: "Forest Night",   bg: "linear-gradient(155deg,#071a0f 0%,#0d3b22 40%,#1a5c38 70%,#22845a 100%)" },
	/* 5 — original (unchanged) */
	{ name: "Crimson Dusk",   bg: "linear-gradient(135deg,#2d1515 0%,#450920 50%,#7b2d8b 100%)" },
	/* 6 — original (unchanged) */
	{ name: "Slate Horizon",  bg: "linear-gradient(135deg,#1c2833 0%,#2c3e50 50%,#3d566e 100%)" },
	/* 7 — original (unchanged) */
	{ name: "Ember Glow",     bg: "linear-gradient(135deg,#2c1810 0%,#6b2737 50%,#c95e1e 100%)" },

	/* ── 12 NEW WALLPAPERS ── */
	/* 8 — Aurora Borealis: green-cyan-pink shimmer */
	{ name: "Aurora Borealis", bg: "linear-gradient(170deg,#011c14 0%,#024d33 20%,#00a878 45%,#00d4c2 65%,#c026d3 85%,#6b21a8 100%)" },
	/* 9 — Sunset Reef: warm coral-to-purple */
	{ name: "Sunset Reef",    bg: "linear-gradient(135deg,#ff6b35 0%,#f7931e 25%,#e040b6 60%,#5b21b6 100%)" },
	/* 10 — Rose Gold: gentle pink-gold shimmer */
	{ name: "Rose Gold",      bg: "radial-gradient(ellipse at 60% 40%,#f9c5d1 0%,#e8809c 30%,#b8465a 60%,#5c1a2c 100%)" },
	/* 11 — Arctic Frost: pale ice blue */
	{ name: "Arctic Frost",   bg: "linear-gradient(145deg,#dff6ff 0%,#93d5ef 30%,#3b9fcc 60%,#1a5a8a 100%)" },
	/* 12 — Molten Lava: fiery red-orange */
	{ name: "Molten Lava",    bg: "radial-gradient(ellipse at 50% 70%,#ff4500 0%,#b22222 40%,#4a0000 80%,#1a0000 100%)" },
	/* 13 — Deep Space: star-field dark with blue nebula */
	{ name: "Deep Space",     bg: "radial-gradient(ellipse at 20% 60%,#1e3a8a 0%,#0c1445 40%,#030712 100%)" },
	/* 14 — Peach Haze: soft pastel sunrise */
	{ name: "Peach Haze",     bg: "linear-gradient(160deg,#fde68a 0%,#fca5a5 35%,#f472b6 65%,#c026d3 100%)" },
	/* 15 — Neon Night: vivid cyan-pink city lights */
	{ name: "Neon Night",     bg: "linear-gradient(135deg,#0f0f0f 0%,#0d2033 25%,#00f5d4 50%,#f20089 75%,#1a001a 100%)" },
	/* 16 — Sage Meadow: calm green nature tones */
	{ name: "Sage Meadow",    bg: "linear-gradient(170deg,#1a3a1a 0%,#2d6a2d 30%,#52a85a 60%,#8bc88b 100%)" },
	/* 17 — Golden Hour: amber sunset */
	{ name: "Golden Hour",    bg: "linear-gradient(155deg,#92400e 0%,#d97706 30%,#fbbf24 55%,#fef3c7 100%)" },
	/* 18 — Nebula Dream: abstract purple-blue clouds */
	{ name: "Nebula Dream",   bg: "radial-gradient(ellipse at 40% 30%,#7c3aed 0%,#2563eb 35%,#1e40af 60%,#0f172a 100%)" },
	/* 19 — Tidal Wave: deep ocean greens and teals */
	{ name: "Tidal Wave",     bg: "linear-gradient(145deg,#042f2e 0%,#065f46 30%,#059669 55%,#34d399 80%,#6ee7b7 100%)" },
];

export const GRADIENTS = WALLPAPER_DEFS.map((w, i) => i === 0 ? "url(/alpine-desktop.svg) center / cover no-repeat" : i === 1 ? "url(/midnight-desktop.svg) center / cover no-repeat" : w.bg);
export const WALLPAPER_NAMES = WALLPAPER_DEFS.map((w, i) => i === 0 ? "Alpine Morning" : w.name);

export const DYNAMIC_WALLPAPERS = [
	{ id: "waves", name: "Gradient Waves" },
	{ id: "starfield", name: "Starfield" },
	{ id: "sky", name: "Time-of-Day Sky" },
	{ id: "aurora", name: "Aurora Borealis" },
	{ id: "matrix", name: "Matrix Rain" },
	{ id: "bokeh", name: "Floating Bokeh" },
	{ id: "synthwave", name: "Synthwave Grid" },
	{ id: "fireflies", name: "Midnight Fireflies" },
	{ id: "snowfall", name: "Christmas Snowfall" },
	{ id: "holiday_lights", name: "Christmas Lights" },
	{ id: "new_year", name: "New Year Fireworks" },
];

function getSkyBackground(hour) {
	if (hour >= 5 && hour < 11) {
		// Morning sunrise
		return "linear-gradient(170deg, #1d3557 0%, #457b9d 35%, #f4a261 75%, #e9c46a 100%)";
	}
	if (hour >= 11 && hour < 17) {
		// Afternoon sky
		return "linear-gradient(165deg, #0f4c81 0%, #1d70b8 40%, #56ccf2 85%, #a8edea 100%)";
	}
	if (hour >= 17 && hour < 20) {
		// Evening sunset
		return "linear-gradient(165deg, #1a1033 0%, #5b21b6 35%, #db2777 70%, #f59e0b 100%)";
	}
	// Night sky
	return "linear-gradient(175deg, #020617 0%, #0f172a 45%, #1e1b4b 85%, #312e81 100%)";
}

function StarfieldCanvas() {
	const canvasRef = useRef(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return undefined;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;

		let rafId = 0;
		let w = (canvas.width = window.innerWidth);
		let h = (canvas.height = window.innerHeight);

		const stars = Array.from({ length: 140 }, () => ({
			x: Math.random() * w,
			y: Math.random() * h,
			r: Math.random() * 1.6 + 0.4,
			speed: Math.random() * 0.25 + 0.05,
			phase: Math.random() * Math.PI * 2,
		}));

		function onResize() {
			w = canvas.width = window.innerWidth;
			h = canvas.height = window.innerHeight;
		}
		window.addEventListener("resize", onResize);

		const reduceMotion = document.documentElement.classList.contains("os-reduce-motion")
			|| document.querySelector(".os-root")?.classList.contains("os-low-perf");

		let t = 0;
		function draw() {
			t += 0.02;
			ctx.clearRect(0, 0, w, h);
			for (const s of stars) {
				if (!reduceMotion) {
					s.y += s.speed;
					if (s.y > h) {
						s.y = 0;
						s.x = Math.random() * w;
					}
				}
				const alpha = 0.45 + 0.55 * Math.sin(t + s.phase);
				ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
				ctx.beginPath();
				ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
				ctx.fill();
			}
			if (!reduceMotion) rafId = requestAnimationFrame(draw);
		}
		draw();

		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("resize", onResize);
		};
	}, []);

	return <canvas ref={canvasRef} className="os-wp-canvas" aria-hidden="true" />;
}

function MatrixCanvas() {
	const canvasRef = useRef(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return undefined;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		let rafId = 0;
		const fontSize = 15;
		let w = (canvas.width = window.innerWidth);
		let h = (canvas.height = window.innerHeight);
		let cols = Math.ceil(w / fontSize);
		let drops = Array.from({ length: cols }, () => Math.random() * -40);
		const chars = "01∑π√∞ΔλθαβMathLab";
		const reduceMotion = document.documentElement.classList.contains("os-reduce-motion")
			|| document.querySelector(".os-root")?.classList.contains("os-low-perf");

		function onResize() {
			w = canvas.width = window.innerWidth;
			h = canvas.height = window.innerHeight;
			cols = Math.ceil(w / fontSize);
			drops = Array.from({ length: cols }, (_, i) => drops[i] ?? Math.random() * -30);
		}
		window.addEventListener("resize", onResize);

		let last = 0;
		function draw(ts) {
			if (ts - last > 55) {
				last = ts;
				ctx.fillStyle = "rgba(4, 12, 8, 0.14)";
				ctx.fillRect(0, 0, w, h);
				ctx.font = `${fontSize}px monospace`;
				for (let i = 0; i < drops.length; i++) {
					const ch = chars[Math.floor(Math.random() * chars.length)];
					ctx.fillStyle = Math.random() > 0.92 ? "#bbf7d0" : "#22c55e";
					ctx.fillText(ch, i * fontSize, drops[i] * fontSize);
					if (!reduceMotion) {
						drops[i] += 1;
						if (drops[i] * fontSize > h && Math.random() > 0.975) drops[i] = 0;
					}
				}
			}
			if (!reduceMotion) rafId = requestAnimationFrame(draw);
		}
		rafId = requestAnimationFrame(draw);
		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("resize", onResize);
		};
	}, []);
	return <canvas ref={canvasRef} className="os-wp-canvas" aria-hidden="true" />;
}

function BokehCanvas() {
	const canvasRef = useRef(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return undefined;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		let rafId = 0;
		let w = (canvas.width = window.innerWidth);
		let h = (canvas.height = window.innerHeight);
		const colors = ["rgba(56,189,248,0.22)", "rgba(168,85,247,0.2)", "rgba(236,72,153,0.18)", "rgba(45,212,191,0.2)"];
		const orbs = Array.from({ length: 28 }, (_, i) => ({
			x: Math.random() * w,
			y: Math.random() * h,
			r: 28 + Math.random() * 68,
			vx: (Math.random() - 0.5) * 0.45,
			vy: -0.15 - Math.random() * 0.35,
			color: colors[i % colors.length],
		}));
		const reduceMotion = document.documentElement.classList.contains("os-reduce-motion")
			|| document.querySelector(".os-root")?.classList.contains("os-low-perf");

		function onResize() {
			w = canvas.width = window.innerWidth;
			h = canvas.height = window.innerHeight;
		}
		window.addEventListener("resize", onResize);

		function draw() {
			ctx.clearRect(0, 0, w, h);
			for (const o of orbs) {
				if (!reduceMotion) {
					o.x += o.vx;
					o.y += o.vy;
					if (o.y < -o.r) { o.y = h + o.r; o.x = Math.random() * w; }
					if (o.x < -o.r) o.x = w + o.r;
					if (o.x > w + o.r) o.x = -o.r;
				}
				const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
				g.addColorStop(0, o.color);
				g.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
				ctx.fill();
			}
			if (!reduceMotion) rafId = requestAnimationFrame(draw);
		}
		draw();
		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("resize", onResize);
		};
	}, []);
	return <canvas ref={canvasRef} className="os-wp-canvas" aria-hidden="true" />;
}

function FirefliesCanvas() {
	const canvasRef = useRef(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return undefined;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		let rafId = 0;
		let w = (canvas.width = window.innerWidth);
		let h = (canvas.height = window.innerHeight);
		const flies = Array.from({ length: 48 }, () => ({
			x: Math.random() * w,
			y: Math.random() * h,
			r: 1.5 + Math.random() * 2.5,
			vx: (Math.random() - 0.5) * 0.6,
			vy: (Math.random() - 0.5) * 0.6,
			phase: Math.random() * Math.PI * 2,
		}));
		const reduceMotion = document.documentElement.classList.contains("os-reduce-motion")
			|| document.querySelector(".os-root")?.classList.contains("os-low-perf");

		function onResize() {
			w = canvas.width = window.innerWidth;
			h = canvas.height = window.innerHeight;
		}
		window.addEventListener("resize", onResize);

		let t = 0;
		function draw() {
			t += 0.035;
			ctx.clearRect(0, 0, w, h);
			for (const f of flies) {
				if (!reduceMotion) {
					f.x += f.vx + Math.sin(t + f.phase) * 0.25;
					f.y += f.vy + Math.cos(t * 0.8 + f.phase) * 0.25;
					if (f.x < 0) f.x = w; if (f.x > w) f.x = 0;
					if (f.y < 0) f.y = h; if (f.y > h) f.y = 0;
				}
				const a = 0.25 + 0.7 * (0.5 + 0.5 * Math.sin(t + f.phase));
				const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 5);
				g.addColorStop(0, `rgba(253, 224, 71, ${a.toFixed(2)})`);
				g.addColorStop(1, "rgba(253, 224, 71, 0)");
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(f.x, f.y, f.r * 5, 0, Math.PI * 2);
				ctx.fill();
			}
			if (!reduceMotion) rafId = requestAnimationFrame(draw);
		}
		draw();
		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("resize", onResize);
		};
	}, []);
	return <canvas ref={canvasRef} className="os-wp-canvas" aria-hidden="true" />;
}

function SnowfallCanvas() {
	const canvasRef = useRef(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return undefined;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		let rafId = 0;
		let w = (canvas.width = window.innerWidth);
		let h = (canvas.height = window.innerHeight);
		const flakes = Array.from({ length: 130 }, () => ({
			x: Math.random() * w,
			y: Math.random() * h,
			r: 1.2 + Math.random() * 3.2,
			vy: 0.45 + Math.random() * 1.15,
			vx: (Math.random() - 0.5) * 0.4,
			phase: Math.random() * Math.PI * 2,
			alpha: 0.35 + Math.random() * 0.6,
		}));
		const reduceMotion = document.documentElement.classList.contains("os-reduce-motion")
			|| document.querySelector(".os-root")?.classList.contains("os-low-perf");

		function onResize() {
			w = canvas.width = window.innerWidth;
			h = canvas.height = window.innerHeight;
		}
		window.addEventListener("resize", onResize);

		let t = 0;
		function draw() {
			t += 0.02;
			ctx.clearRect(0, 0, w, h);
			for (const f of flakes) {
				if (!reduceMotion) {
					f.y += f.vy;
					f.x += f.vx + Math.sin(t + f.phase) * 0.35;
					if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
					if (f.x < -6) f.x = w + 6;
					if (f.x > w + 6) f.x = -6;
				}
				ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha.toFixed(2)})`;
				ctx.beginPath();
				ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
				ctx.fill();
			}
			if (!reduceMotion) rafId = requestAnimationFrame(draw);
		}
		draw();
		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("resize", onResize);
		};
	}, []);
	return <canvas ref={canvasRef} className="os-wp-canvas" aria-hidden="true" />;
}

function FireworksCanvas() {
	const canvasRef = useRef(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return undefined;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		let rafId = 0;
		let w = (canvas.width = window.innerWidth);
		let h = (canvas.height = window.innerHeight);
		const palette = ["#fbbf24", "#f472b6", "#38bdf8", "#a78bfa", "#34d399", "#fb7185"];
		const particles = [];
		const reduceMotion = document.documentElement.classList.contains("os-reduce-motion")
			|| document.querySelector(".os-root")?.classList.contains("os-low-perf");

		function spawnBurst() {
			const cx = w * (0.15 + Math.random() * 0.7);
			const cy = h * (0.15 + Math.random() * 0.45);
			const color = palette[Math.floor(Math.random() * palette.length)];
			const count = 36;
			for (let i = 0; i < count; i++) {
				const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.12;
				const speed = 1.2 + Math.random() * 2.8;
				particles.push({
					x: cx,
					y: cy,
					vx: Math.cos(angle) * speed,
					vy: Math.sin(angle) * speed,
					life: 1,
					decay: 0.012 + Math.random() * 0.012,
					color,
				});
			}
		}

		function onResize() {
			w = canvas.width = window.innerWidth;
			h = canvas.height = window.innerHeight;
		}
		window.addEventListener("resize", onResize);

		spawnBurst();
		let tick = 0;
		function draw() {
			tick++;
			ctx.fillStyle = "rgba(4, 7, 20, 0.22)";
			ctx.fillRect(0, 0, w, h);
			if (!reduceMotion && tick % 75 === 0) spawnBurst();
			for (let i = particles.length - 1; i >= 0; i--) {
				const p = particles[i];
				if (!reduceMotion) {
					p.x += p.vx;
					p.y += p.vy;
					p.vy += 0.03;
					p.vx *= 0.985;
					p.life -= p.decay;
				}
				if (p.life <= 0) {
					particles.splice(i, 1);
					continue;
				}
				ctx.globalAlpha = Math.max(0, p.life);
				ctx.fillStyle = p.color;
				ctx.beginPath();
				ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
			if (!reduceMotion) rafId = requestAnimationFrame(draw);
		}
		draw();
		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("resize", onResize);
		};
	}, []);
	return <canvas ref={canvasRef} className="os-wp-canvas" aria-hidden="true" />;
}

const DynamicWallpaper = memo(function DynamicWallpaper({ preset }) {
	const [hour, setHour] = useState(() => new Date().getHours());

	useEffect(() => {
		if (preset !== "sky") return undefined;
		const id = setInterval(() => setHour(new Date().getHours()), 60000);
		return () => clearInterval(id);
	}, [preset]);

	if (preset === "starfield") {
		return (
			<div className="os-wp-dynamic os-wp-starfield" aria-hidden="true">
				<StarfieldCanvas />
			</div>
		);
	}
	if (preset === "aurora") {
		return (
			<div className="os-wp-dynamic os-wp-aurora" aria-hidden="true">
				<div className="os-wp-aurora-band os-wp-aurora-band--1" />
				<div className="os-wp-aurora-band os-wp-aurora-band--2" />
			</div>
		);
	}
	if (preset === "matrix") {
		return (
			<div className="os-wp-dynamic os-wp-matrix" aria-hidden="true">
				<MatrixCanvas />
			</div>
		);
	}
	if (preset === "bokeh") {
		return (
			<div className="os-wp-dynamic os-wp-bokeh" aria-hidden="true">
				<BokehCanvas />
			</div>
		);
	}
	if (preset === "synthwave") {
		return (
			<div className="os-wp-dynamic os-wp-synthwave" aria-hidden="true">
				<div className="os-wp-synth-sun" />
				<div className="os-wp-synth-grid" />
			</div>
		);
	}
	if (preset === "fireflies") {
		return (
			<div className="os-wp-dynamic os-wp-fireflies" aria-hidden="true">
				<FirefliesCanvas />
			</div>
		);
	}
	if (preset === "snowfall") {
		return (
			<div className="os-wp-dynamic os-wp-snowfall" aria-hidden="true">
				<SnowfallCanvas />
			</div>
		);
	}
	if (preset === "holiday_lights") {
		const colors = ["#ef4444", "#22c55e", "#eab308", "#3b82f6", "#ec4899"];
		return (
			<div className="os-wp-dynamic os-wp-holiday-lights" aria-hidden="true">
				<div className="os-wp-lights-strand">
					{Array.from({ length: 24 }, (_, i) => (
						<span
							key={i}
							className="os-wp-light-bulb"
							style={{
								background: colors[i % colors.length],
								color: colors[i % colors.length],
								animationDelay: `${(i % 5) * 0.35}s`,
							}}
						/>
					))}
				</div>
				<SnowfallCanvas />
			</div>
		);
	}
	if (preset === "new_year") {
		return (
			<div className="os-wp-dynamic os-wp-newyear" aria-hidden="true">
				<FireworksCanvas />
			</div>
		);
	}
	if (preset === "sky") {
		return (
			<div
				className="os-wp-dynamic os-wp-sky"
				style={{ background: getSkyBackground(hour) }}
				aria-hidden="true"
			>
				{(hour >= 20 || hour < 5) && <StarfieldCanvas />}
			</div>
		);
	}
	// Default: Gradient Waves
	return (
		<div className="os-wp-dynamic os-wp-waves" aria-hidden="true">
			<div className="os-wp-wave os-wp-wave--1" />
			<div className="os-wp-wave os-wp-wave--2" />
		</div>
	);
});

function loadShellPref(key, fallback) {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		return key in all ? all[key] : fallback;
	} catch { return fallback; }
}

function saveShellPref(key, value) {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		all[key] = value;
		localStorage.setItem("mathlabos-shell-v1", JSON.stringify(all));
	} catch {}
}

export default function Desktop({ openApp, wallpaper, onChangeWallpaper, children }) {
	const fileRef = useRef(null);
	const [ctxMenu, setCtxMenu] = useState(null);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [sortAsc, setSortAsc] = useState(() => loadShellPref("sortIcons", false));
	const [showIcons, setShowIcons] = useState(() => loadShellPref("hideDesktopIcons", false) === false);
	const [showVerse, setShowVerse] = useState(() => loadShellPref("showDailyVerse", true));
	const [widgetsCfg, setWidgetsCfg] = useState(loadWidgetsConfig);

	useEffect(() => {
		function syncWidgets() {
			setWidgetsCfg(loadWidgetsConfig());
		}
		window.addEventListener("mathlabos-widgets", syncWidgets);
		window.addEventListener("storage", syncWidgets);
		return () => {
			window.removeEventListener("mathlabos-widgets", syncWidgets);
			window.removeEventListener("storage", syncWidgets);
		};
	}, []);

	useEffect(() => {
		function syncVerse() {
			setShowVerse(loadShellPref("showDailyVerse", true));
			setShowIcons(loadShellPref("hideDesktopIcons", false) === false);
		}
		window.addEventListener("mathlabos-shell", syncVerse);
		window.addEventListener("storage", syncVerse);
		return () => {
			window.removeEventListener("mathlabos-shell", syncVerse);
			window.removeEventListener("storage", syncVerse);
		};
	}, []);

	// Close context menu or wallpaper picker on Escape.
	useEffect(() => {
		if (!ctxMenu && !pickerOpen) return;
		function onKey(e) {
			if (e.key === "Escape") {
				setCtxMenu(null);
				setPickerOpen(false);
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [ctxMenu, pickerOpen]);

	// Live wallpaper updates from SettingsApp / StoreApp.
	useEffect(() => {
		function onWallpaper(e) {
			if (e.detail && typeof e.detail === "object" && e.detail.type === "custom-image" && e.detail.url) {
				onChangeWallpaper?.({ type: "custom-image", url: e.detail.url });
				return;
			}
			if (e.detail && typeof e.detail === "object" && e.detail.type === "custom" && e.detail.css) {
				onChangeWallpaper?.({ type: "custom", css: e.detail.css });
				return;
			}
			if (e.detail && typeof e.detail === "object" && e.detail.type === "dynamic") {
				onChangeWallpaper?.({ type: "dynamic", preset: e.detail.preset || "waves" });
				return;
			}
			const idx = Number(e.detail);
			if (Number.isFinite(idx)) {
				onChangeWallpaper?.({ type: "gradient", index: idx });
			}
		}
		window.addEventListener("mathlabos-wallpaper", onWallpaper);
		return () => window.removeEventListener("mathlabos-wallpaper", onWallpaper);
	}, [onChangeWallpaper]);

	const desktopApps = visibleApps().filter(a => a.launcher && a.pinned);
	const sortedApps = sortAsc
		? [...desktopApps].sort((a, b) => a.title.localeCompare(b.title))
		: desktopApps;

	const wp = wallpaper ?? { type: "gradient", index: 0 };
	const customImgUrl = wp.type === "custom-image"
		? wp.url
		: wp.wallpaperType === "custom-image"
			? wp.customWallpaperImage
			: null;
	const bgStyle = (wp.type === "image" || customImgUrl)
		? { backgroundImage: `url(${customImgUrl || wp.url})`, backgroundSize: "cover", backgroundPosition: "center" }
		: wp.type === "dynamic"
			? { background: "#090d16" }
			: wp.type === "custom" && wp.css
				? { background: wp.css }
				: { background: GRADIENTS[wp.index % GRADIENTS.length] };

	function onContextMenu(e) {
		if (e.target.closest(".os-window, .os-desktop-icon, .os-shelf, .os-widget-card")) return;
		e.preventDefault();
		setCtxMenu({
			x: Math.max(8, Math.min(e.clientX, window.innerWidth - 210)),
			y: Math.max(8, Math.min(e.clientY, workArea().h - 360)),
		});
	}

	function handleFile(e) {
		const file = e.target.files?.[0];
		if (!file) return;
		const url = URL.createObjectURL(file);
		onChangeWallpaper?.({ type: "image", url });
		e.target.value = "";
		setPickerOpen(false);
	}

	function pickGradient(i) {
		onChangeWallpaper?.({ type: "gradient", index: i });
		setPickerOpen(false);
	}

	function toggleSort() {
		const next = !sortAsc;
		setSortAsc(next);
		saveShellPref("sortIcons", next);
		setCtxMenu(null);
	}

	function toggleVerse() {
		const next = !showVerse;
		setShowVerse(next);
		saveShellPref("showDailyVerse", next);
		window.dispatchEvent(new Event("mathlabos-shell"));
		setCtxMenu(null);
	}

	return (
		<div
			className="os-desktop"
			style={bgStyle}
			onContextMenu={onContextMenu}
			onClick={() => { setCtxMenu(null); setPickerOpen(false); }}
		>
			{wp.type === "dynamic" && <DynamicWallpaper preset={wp.preset || "waves"} />}
			{(wp.type === "gradient" || wp.type === "dynamic") && <img className="os-wallpaper-wordmark" src="/mathlabos-logo.svg" alt="" aria-hidden="true" />}
			<div className="os-desktop-panels">
				<DesktopWidgets />
				<DailyVerse />
			</div>
			{showIcons && <div className="os-desktop-icons">
				{sortedApps.map(app => (
					<button
						key={app.id}
						className="os-desktop-icon"
						data-app-id={app.id}
						onKeyDown={e => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								setCtxMenu(null);
								setPickerOpen(false);
								openApp(app.id);
							}
						}}
						title={app.title}
						onClick={e => {
							e.stopPropagation();
							setCtxMenu(null);
							setPickerOpen(false);
							openApp(app.id);
						}}
					>
						<span className="os-icon-graphic">
							<AppIcon icon={app.icon} size={36} />
						</span>
						<span className="os-icon-label">{app.title}</span>
					</button>
				))}
			</div>}

			{/* Window layer rendered as children */}
			{children}

			{ctxMenu && (
				<div
					className="os-ctx-menu"
					style={{ left: ctxMenu.x, top: ctxMenu.y }}
					onClick={e => e.stopPropagation()}
				>
					<button
						className="os-ctx-item"
						onClick={() => { setPickerOpen(true); setCtxMenu(null); }}
					>
						Change wallpaper
					</button>
					<button className="os-ctx-item" onClick={() => {
						const next = !showIcons;
						setShowIcons(next);
						saveShellPref("hideDesktopIcons", !next);
						window.dispatchEvent(new Event("mathlabos-shell"));
						setCtxMenu(null);
					}}>{showIcons ? "Hide desktop shortcuts" : "Show desktop shortcuts"}</button>
					<button className="os-ctx-item" onClick={toggleSort}>
						{sortAsc ? "Unsort icons" : "Sort icons A–Z"}
					</button>
					<button className="os-ctx-item" onClick={toggleVerse}>
						{showVerse ? "Hide Verse of the Day" : "Show Verse of the Day"}
					</button>
					<button
						className="os-ctx-item"
						onClick={() => { openApp("settings"); setCtxMenu(null); }}
					>
						Open Settings
					</button>
					<button
						className="os-ctx-item"
						onClick={() => { openApp("settings", { section: "device" }); setCtxMenu(null); }}
					>
						Display settings
					</button>
					<button
						className="os-ctx-item"
						onClick={() => { openApp("files"); setCtxMenu(null); }}
					>
						New folder (in Files)
					</button>
					<div className="os-ctx-sep" />
					<div className="os-ctx-label">Desktop Widgets</div>
					{WIDGET_DEFS.map((w) => (
						<button
							key={w.id}
							className="os-ctx-item"
							onClick={() => {
								const next = saveWidgetsConfig({ [w.id]: !widgetsCfg[w.id] });
								setWidgetsCfg(next);
								setCtxMenu(null);
							}}
						>
							{widgetsCfg[w.id] ? "✓ " : "   "}{w.label}
						</button>
					))}
				</div>
			)}

			{pickerOpen && (
				<div
					className="os-wallpaper-picker"
					role="dialog"
					aria-label="Choose wallpaper"
					onClick={e => e.stopPropagation()}
				>
					<div className="os-wallpaper-header">
						<div className="os-wallpaper-heading">Choose wallpaper</div>
						<button
							type="button"
							className="os-wallpaper-close"
							onClick={() => setPickerOpen(false)}
							aria-label="Close wallpaper picker"
						>
							<Icon name="close" size={16} />
						</button>
					</div>
					<div className="os-wallpaper-swatches">
						{GRADIENTS.map((g, i) => (
							<button
								key={i}
								className={"os-wallpaper-swatch" + (wp.type === "gradient" && wp.index === i ? " active" : "")}
								style={{ background: g }}
								onClick={() => pickGradient(i)}
								aria-label={WALLPAPER_NAMES[i] || ("Gradient " + (i + 1))}
								title={WALLPAPER_NAMES[i] || ("Gradient " + (i + 1))}
							/>
						))}
					</div>
					<div className="os-wallpaper-dynamic-row">
						<span className="os-wallpaper-dynamic-label">Live Wallpapers</span>
						<div className="os-wallpaper-dynamic-btns">
							{DYNAMIC_WALLPAPERS.map(dw => (
								<button
									key={dw.id}
									type="button"
									className={"os-wallpaper-dyn-btn" + (wp.type === "dynamic" && wp.preset === dw.id ? " active" : "")}
									onClick={() => {
										onChangeWallpaper?.({ type: "dynamic", preset: dw.id });
										setPickerOpen(false);
									}}
								>
									{dw.name}
								</button>
							))}
						</div>
					</div>
					<button
						className="os-wallpaper-upload-btn"
						onClick={() => fileRef.current?.click()}
					>
						Upload image…
					</button>
					<input
						ref={fileRef}
						type="file"
						accept="image/*"
						style={{ display: "none" }}
						onChange={handleFile}
					/>
				</div>
			)}
		</div>
	);
}
