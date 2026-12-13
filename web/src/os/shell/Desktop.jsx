// Desktop surface: wallpaper, icons for pinned launcher apps, and right-click menu.

import { useRef, useState } from "react";
import { APPS, visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";

function AppIcon({ icon, size = 36 }) {
	if (!icon) return null;
	const isWord = /^[a-zA-Z][a-zA-Z0-9]*$/.test(icon);
	if (isWord) return <Icon name={icon} size={size} />;
	return <span className="os-icon-emoji" aria-hidden="true">{icon}</span>;
}

// Every built-in wallpaper carries the MathLabOS logo. The custom upload is separate.
const LOGO = "url(/mathlabos-logo.svg) center 42% / min(70vw, 720px) no-repeat";
const BASE_WALLPAPERS = [
	/* Default: ChromeOS-inspired blue gradient */
	"linear-gradient(135deg,#1a1f3c 0%,#1a3a5c 40%,#1a5276 100%)",
	"linear-gradient(135deg,#1a1a2e 0%,#16213e 50%,#0f3460 100%)",
	"linear-gradient(135deg,#0d1117 0%,#2d1b69 50%,#4a2080 100%)",
	"linear-gradient(135deg,#0a1628 0%,#1b4332 50%,#2d6a4f 100%)",
	"linear-gradient(135deg,#2d1515 0%,#450920 50%,#7b2d8b 100%)",
	"linear-gradient(135deg,#1c2833 0%,#2c3e50 50%,#3d566e 100%)",
	"linear-gradient(135deg,#2c1810 0%,#6b2737 50%,#c95e1e 100%)",
];
export const GRADIENTS = BASE_WALLPAPERS.map((base) => LOGO + ", " + base);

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

	const desktopApps = visibleApps().filter(a => a.launcher && a.pinned);
	const sortedApps = sortAsc
		? [...desktopApps].sort((a, b) => a.title.localeCompare(b.title))
		: desktopApps;

	const wp = wallpaper ?? { type: "gradient", index: 0 };
	const bgStyle = wp.type === "image"
		? { backgroundImage: `url(${wp.url})`, backgroundSize: "cover", backgroundPosition: "center" }
		: { background: GRADIENTS[wp.index % GRADIENTS.length] };

	function onContextMenu(e) {
		if (e.target.closest(".os-window, .os-desktop-icon, .os-shelf")) return;
		e.preventDefault();
		setCtxMenu({ x: Math.min(e.clientX, window.innerWidth - 180), y: Math.min(e.clientY, window.innerHeight - 140) });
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

	return (
		<div
			className="os-desktop"
			style={bgStyle}
			onContextMenu={onContextMenu}
			onClick={() => { setCtxMenu(null); setPickerOpen(false); }}
		>
			<div className="os-desktop-icons">
				{sortedApps.map(app => (
					<button
						key={app.id}
						className="os-desktop-icon"
						onDoubleClick={() => openApp(app.id)}
						title={app.title}
						onClick={e => e.stopPropagation()}
					>
						<span className="os-icon-graphic">
							<AppIcon icon={app.icon} size={36} />
						</span>
						<span className="os-icon-label">{app.title}</span>
					</button>
				))}
			</div>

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
					<button className="os-ctx-item" onClick={toggleSort}>
						{sortAsc ? "Unsort icons" : "Sort icons A–Z"}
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
				</div>
			)}

			{pickerOpen && (
				<div
					className="os-wallpaper-picker"
					onClick={e => e.stopPropagation()}
				>
					<div className="os-wallpaper-heading">Choose wallpaper</div>
					<div className="os-wallpaper-swatches">
						{GRADIENTS.map((g, i) => (
							<button
								key={i}
								className={"os-wallpaper-swatch" + (wp.type === "gradient" && wp.index === i ? " active" : "")}
								style={{ background: g }}
								onClick={() => pickGradient(i)}
								aria-label={"Gradient " + (i + 1)}
							/>
						))}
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
