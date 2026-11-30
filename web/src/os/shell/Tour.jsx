import { useState } from "react";
import "./shellExtras.css";

const SCREENS = [
	{
		key: "launcher",
		title: "Launcher",
		body: "Open the launcher by clicking the grid button on the left of the shelf. Search for any app or browse the grid — five apps per row — to find what you need.",
	},
	{
		key: "shelf",
		title: "Shelf",
		body: "The shelf at the bottom shows your pinned apps, running windows, and the system tray with the clock, Wi-Fi, and quick settings. Click a pinned app to open it.",
	},
	{
		key: "files",
		title: "Files",
		body: "The Files app gives you a personal cloud drive. Upload, organise, and share files with other users. Everything is stored securely on the server.",
	},
];

const STORAGE_KEY = "mathlabos-tour-v1";

export default function Tour({ onDone, account }) {
	const [step, setStep] = useState(0);

	function markSeen() {
		if (account) {
			try {
				const raw = localStorage.getItem(STORAGE_KEY);
				const map = (raw ? JSON.parse(raw) : null) || {};
				map[account] = true;
				localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
			} catch {
				// localStorage may be unavailable; skip silently
			}
		}
	}

	function finish() {
		markSeen();
		onDone();
	}

	const screen = SCREENS[step];
	const isLast = step === SCREENS.length - 1;

	return (
		<div className="os-tour-overlay">
			<div className="os-tour-panel" role="dialog" aria-modal="true" aria-label="Welcome tour">
				<div className="os-tour-progress" aria-label={`Step ${step + 1} of ${SCREENS.length}`}>
					{SCREENS.map((s, i) => (
						<span
							key={s.key}
							className={"os-tour-dot" + (i === step ? " os-tour-dot--active" : "")}
						/>
					))}
				</div>
				<h2 className="os-tour-title">{screen.title}</h2>
				<p className="os-tour-body">{screen.body}</p>
				<div className="os-tour-actions">
					{step > 0 && (
						<button
							className="os-tour-btn os-tour-btn--back"
							onClick={() => setStep(step - 1)}
						>
							Back
						</button>
					)}
					<button className="os-tour-btn os-tour-btn--skip" onClick={finish}>
						Skip
					</button>
					{isLast ? (
						<button className="os-tour-btn os-tour-btn--done" onClick={finish}>
							Done
						</button>
					) : (
						<button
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
