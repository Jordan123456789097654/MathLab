// DeveloperSection — Advanced & Theme Creators settings.
import { useState } from "react";
import { useWindows } from "../windows/WindowManager.jsx";
import "./developer.css";

const WINDOWS_KEY = "mathlabos-windows-v1";
const SHELL_KEY = "mathlabos-shell-v1";

function readShell() {
	try { return JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}"); } catch { return {}; }
}

function writeShell(patch) {
	const obj = readShell();
	Object.assign(obj, patch);
	try { localStorage.setItem(SHELL_KEY, JSON.stringify(obj)); } catch {}
}

function SRow({ label, description, control }) {
	return (
		<div className="os-srow">
			<div className="os-srow-text">
				<span className="os-srow-label">{label}</span>
				{description && <span className="os-srow-desc">{description}</span>}
			</div>
			{control != null && <div className="os-srow-control">{control}</div>}
		</div>
	);
}

function SCard({ title, children }) {
	return (
		<div className="os-scard">
			{title && <h3 className="os-scard-title">{title}</h3>}
			<div className="os-scard-body">{children}</div>
		</div>
	);
}

export default function DeveloperSection() {
	const { openApp } = useWindows();
	const [statusMsg, setStatusMsg] = useState(null);

	function handleResetWindowLayout() {
		try {
			localStorage.removeItem(WINDOWS_KEY);
			window.dispatchEvent(new Event("storage"));
			setStatusMsg("OS window layout reset. Reopen windows to use default positions.");
		} catch {
			setStatusMsg("Could not reset window layout.");
		}
	}

	function handleResetDesktopIcons() {
		try {
			writeShell({
				sortIcons: false,
				hideDesktopIcons: false,
				desktopIconSize: "md",
			});
			document.documentElement.removeAttribute("data-hide-desktop-icons");
			document.documentElement.setAttribute("data-desktop-icon-size", "md");
			window.dispatchEvent(new CustomEvent("mathlabos-shell", {
				detail: { sortIcons: false, hideDesktopIcons: false, desktopIconSize: "md" },
			}));
			setStatusMsg("Desktop icon positions and size reset to defaults.");
		} catch {
			setStatusMsg("Could not reset desktop icon positions.");
		}
	}

	function handleOpenDevelopers() {
		window.open("/developer", "_blank", "noopener,noreferrer");
	}

	return (
		<>
			<SCard title="Advanced &amp; Layout Reset">
				<SRow
					label="Reset OS Window Layout"
					description="Clear saved window positions and sizes (mathlabos-windows-v1)"
					control={
						<button type="button" className="os-sbtn" onClick={handleResetWindowLayout}>
							Reset Layout
						</button>
					}
				/>
				<SRow
					label="Reset Desktop Icon Positions"
					description="Restore default desktop icon order, visibility, and size"
					control={
						<button type="button" className="os-sbtn" onClick={handleResetDesktopIcons}>
							Reset Icons
						</button>
					}
				/>
				{statusMsg && <div className="os-dev-msg os-dev-msg--ok" role="status">{statusMsg}</div>}
			</SCard>

			{window.__mathlabBetaUnlocked === true && (
				<SCard title="Beta Themes">
					<SRow
						label="Community Themes &amp; Packs"
						description="Browse, preview, and equip community themes on this device"
						control={
							<button type="button" className="os-sbtn os-sbtn--primary" onClick={() => openApp("themes")}>
								Open Themes
							</button>
						}
					/>
					<SRow
						label="Theme &amp; Wallpaper Pack Developer Portal"
						description="Download .zip theme templates, read CSS token docs, and upload themes"
						control={
							<button type="button" className="os-sbtn" onClick={handleOpenDevelopers}>
								Open /developers
							</button>
						}
					/>
				</SCard>
			)}
		</>
	);
}
