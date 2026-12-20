import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import "./shellExtras.css";

const SCREENS = [
	{
		key: "welcome",
		badge: "Welcome",
		title: "Welcome to MathLabOS",
		body: "MathLabOS is your browser-based desktop environment. Your apps, files, chat history, tab cloak, and preferences are synced directly to your account so they follow you across devices.",
		tips: [
			"Not a real OS — everything runs safely inside your browser tab.",
			"Your tutorial progress is saved to your account, not browser cookies.",
			"You can open multiple apps at once, move windows around, and customize your desktop.",
		],
	},
	{
		key: "launcher",
		badge: "Apps & Search",
		title: "App Launcher & Quick Search",
		body: "Click the grid icon on the bottom-left of the shelf to open the Launcher. From here you can launch built-in apps, open the Web Browser, or jump straight to any Settings section.",
		tips: [
			"Use the search bar at the top of the Launcher to filter apps and Settings instantly.",
			"Right-click the desktop background to add widgets or open Display settings.",
			"Check out built-in tools like Calculator, Notes, Equation Builder, Bible, and AI Friend.",
		],
	},
	{
		key: "windows",
		badge: "Multitasking",
		title: "Shelf, Windows & Snapping",
		body: "Every app opens in a resizable window. The shelf at the bottom shows your pinned apps, active windows, bell countdown, and Quick Settings tray.",
		tips: [
			"Hover over the Maximize button (or drag a window to screen edges) for Snap layouts: Left, Right, Quarters, or Fullscreen.",
			"Use the title bar Pin button to keep a window Always-on-Top, or click the Opacity icon to make it semi-transparent.",
			"Right-click any app icon on the shelf to pin, unpin, or close it.",
		],
	},
	{
		key: "browser",
		badge: "Web Proxy",
		title: "Chrome-Style Browser & Proxy",
		body: "The built-in Browser loads external websites through MathLab's proxy engine with tabs, bookmarks, history, an adblocker, and a Downloads drawer.",
		tips: [
			"Click the Incognito button in the address bar to browse privately without saving history or cookies.",
			"Use the Share / QR button to copy a link or AirDrop a tab to an online friend.",
			"If a site has trouble loading, open the address bar site menu and try Open Direct.",
		],
	},
	{
		key: "privacy",
		badge: "School Mode",
		title: "Global Tab Cloak & Panic Key",
		body: "Need your tab to blend in? MathLabOS includes account-synced Tab Cloaking and an instant Panic Key (Boss Key) available across the entire desktop.",
		tips: [
			"Open Settings → Security and Privacy to pick a Tab Cloak preset (Canvas, ClassLink, Infinite Campus, Google Classroom, Docs, Drive, or Clever).",
			"Press Ctrl+Shift+X (or your configured Panic shortcut, like double Escape) to instantly switch to a clean Algebra Practice / Google Classroom screen and mute audio.",
			"Your Tab Cloak choice follows your account automatically.",
		],
	},
	{
		key: "chat",
		badge: "Community",
		title: "Chat, Voice Rooms & Hangouts",
		body: "Connect with friends in Community Chat, Direct Messages, Group DMs, and live Voice Channels.",
		tips: [
			"Use the GIF button (powered by Klipy), reactions, replies, voice messages, and slash commands like /roll, /8ball, /poll, and /calc.",
			"Hop into Voice Channels for Screen Sharing, Watch Together video rooms, Lo-Fi study radio, and Soundboard effects.",
			"Challenge friends to real-time Multiplayer Lobbies (Connect 4, Chess, Uno Match, Drawing) right from Chat.",
		],
	},
	{
		key: "games",
		badge: "Arcade",
		title: "Arcade Hub, Games & Leaderboards",
		body: "Head to the Games Hub (mathlab://games in the Browser or the Games app) to play arcade titles and compete on school leaderboards.",
		tips: [
			"Play classics like Snake, 2048, Minesweeper, Tic-Tac-Toe, Memory, and Typing Studio, plus store games.",
			"High scores and WPM records submit to live leaderboards.",
			"Use Focus / Study Mode in Quick Settings anytime you want to hide chat & games notifications while working.",
		],
	},
	{
		key: "personalize",
		badge: "Your Space",
		title: "FilesApp, Wallpapers & Settings",
		body: "Make MathLabOS yours in Settings → Personalization, and keep your documents organized in FilesApp.",
		tips: [
			"FilesApp includes cloud storage plus a 30-day Trash / Recycle Bin so accidental deletes can be restored.",
			"Choose static or live animated wallpapers (Aurora, Starfield, Synthwave, Snowfall, and more) and adjust Display Scaling or Accent Colors.",
			"Check Settings → About MathLabOS anytime for the searchable Changelog, Legal policies, and System info.",
		],
	},
];

export default function Tour({ onDone }) {
	const [step, setStep] = useState(0);
	const [saving, setSaving] = useState(false);

	function finish() {
		if (saving) return;
		setSaving(true);
		api("POST", "/api/me/tutorial-complete", { completed: true })
			.catch(() => {})
			.finally(() => {
				setSaving(false);
				onDone();
			});
	}

	useEffect(() => {
		const onKey = (e) => {
			if (e.key === "ArrowRight") {
				setStep((s) => Math.min(SCREENS.length - 1, s + 1));
			} else if (e.key === "ArrowLeft") {
				setStep((s) => Math.max(0, s - 1));
			} else if (e.key === "Escape") {
				finish();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	const screen = SCREENS[step];
	const isLast = step === SCREENS.length - 1;

	return (
		<div className="os-tour-overlay">
			<div className="os-tour-panel os-tour-panel--full" role="dialog" aria-modal="true" aria-label="MathLabOS Tutorial">
				<div className="os-tour-topbar">
					<span className="os-tour-badge">{screen.badge}</span>
					<span className="os-tour-step-label">
						Step {step + 1} of {SCREENS.length}
					</span>
				</div>

				<div className="os-tour-progress" aria-label={`Step ${step + 1} of ${SCREENS.length}`}>
					{SCREENS.map((s, i) => (
						<button
							key={s.key}
							type="button"
							title={s.title}
							aria-label={`Go to step ${i + 1}: ${s.title}`}
							onClick={() => setStep(i)}
							className={
								"os-tour-dot" +
								(i === step ? " os-tour-dot--active" : i < step ? " os-tour-dot--done" : "")
							}
						/>
					))}
				</div>

				<h2 className="os-tour-title">{screen.title}</h2>
				<p className="os-tour-body">{screen.body}</p>

				<ul className="os-tour-tips">
					{screen.tips.map((tip) => (
						<li key={tip}>{tip}</li>
					))}
				</ul>

				<div className="os-tour-actions">
					{step > 0 && (
						<button
							type="button"
							className="os-tour-btn os-tour-btn--back"
							onClick={() => setStep(step - 1)}
						>
							Back
						</button>
					)}
					<button type="button" className="os-tour-btn os-tour-btn--skip" onClick={finish} disabled={saving}>
						Skip Tutorial
					</button>
					{isLast ? (
						<button type="button" className="os-tour-btn os-tour-btn--done" onClick={finish} disabled={saving}>
							{saving ? "Saving..." : "Finish Tutorial"}
						</button>
					) : (
						<button
							type="button"
							className="os-tour-btn os-tour-btn--next"
							onClick={() => setStep(step + 1)}
						>
							Next
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
