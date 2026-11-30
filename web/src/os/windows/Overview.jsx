import { useEffect } from "react";
import { useWindows } from "./WindowManager.jsx";
import { appById } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import "./windows.css";

/**
 * Full-screen overview grid of open (non-minimized) windows.
 * @param {{ open: boolean, onClose: () => void }} props
 */
export default function Overview({ open, onClose }) {
	const { windows, focusWindow } = useWindows();

	// Close on Escape key.
	useEffect(() => {
		if (!open) return;
		function onKey(e) {
			if (e.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	function pick(id) {
		focusWindow(id);
		onClose();
	}

	const visible = windows.filter(w => !w.minimized);
	const maxZ = visible.reduce((m, w) => Math.max(m, w.z), -Infinity);

	return (
		<div className="os-overview" onClick={onClose}>
			<div className="os-overview-grid" onClick={e => e.stopPropagation()}>
				{visible.length === 0 && (
					<p className="os-overview-empty">No open windows</p>
				)}
				{visible.map(w => {
					const app = appById(w.appId);
					const iconIsEmoji = app && [...app.icon].length <= 2 && app.icon.codePointAt(0) > 127;
					const isFocused = w.z === maxZ;
					return (
						<button
							key={w.id}
							className={`os-overview-card${isFocused ? " os-overview-card--focused" : ""}`}
							onClick={() => pick(w.id)}
							aria-label={`Focus ${w.title}`}
						>
							{/* Header row: small icon + title */}
							<div className="os-overview-card-header">
								{app && (iconIsEmoji
									? <span className="os-overview-header-emoji" aria-hidden="true">{app.icon}</span>
									: <Icon name={app.icon} size={16} className="os-overview-header-icon" />
								)}
								<span className="os-overview-label">{w.title}</span>
							</div>
							{/* Tile area: large icon */}
							<div className="os-overview-thumb">
								{app && (iconIsEmoji
									? <span className="os-overview-emoji">{app.icon}</span>
									: <Icon name={app.icon} size={48} />
								)}
							</div>
						</button>
					);
				})}
			</div>
		</div>
	);
}
