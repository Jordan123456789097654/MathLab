import { useWindows } from "./WindowManager.jsx";
import { appById } from "../apps/registry.js";
import { Icon } from "../../components/Icons.jsx";
import "./windows.css";

/**
 * Full-screen overview grid of open (non-minimized) windows.
 * @param {{ open: boolean, onClose: () => void }} props
 */
export default function Overview({ open, onClose }) {
	const { windows, focusWindow } = useWindows();
	if (!open) return null;

	function pick(id) {
		focusWindow(id);
		onClose();
	}

	const visible = windows.filter(w => !w.minimized);

	return (
		<div className="os-overview" onClick={onClose}>
			<div className="os-overview-grid" onClick={e => e.stopPropagation()}>
				{visible.length === 0 && (
					<p className="os-overview-empty">No open windows</p>
				)}
				{visible.map(w => {
					const app = appById(w.appId);
					// Treat as emoji if icon is 1-2 Unicode code points outside ASCII
					const iconIsEmoji = app && [...app.icon].length <= 2 && app.icon.codePointAt(0) > 127;
					return (
						<button
							key={w.id}
							className="os-overview-card"
							onClick={() => pick(w.id)}
							aria-label={`Focus ${w.title}`}
						>
							<div className="os-overview-thumb">
								{app && (iconIsEmoji
									? <span className="os-overview-emoji">{app.icon}</span>
									: <Icon name={app.icon} size={36} />
								)}
							</div>
							<span className="os-overview-label">{w.title}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}
