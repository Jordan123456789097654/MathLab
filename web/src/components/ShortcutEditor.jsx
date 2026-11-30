import { useEffect, useState } from "react";
import { ACTIONS, comboFrom, defaultShortcuts, prettyCombo } from "../lib/shortcuts.js";

// Lists every shortcut. "Change" records the next key combination; Escape cancels.
export default function ShortcutEditor({ shortcuts, onChange }) {
	const current = { ...defaultShortcuts(), ...(shortcuts || {}) };
	const [recording, setRecording] = useState(null);
	const [message, setMessage] = useState("");

	useEffect(() => {
		if (!recording) return;
		function onKey(event) {
			event.preventDefault();
			event.stopPropagation();
			if (event.key === "Escape") {
				setRecording(null);
				return;
			}
			const combo = comboFrom(event);
			if (!combo || !/[a-z0-9]/.test(combo.split("+").pop()) && combo.split("+").pop().length < 2) return;
			const clash = Object.keys(current).find((id) => id !== recording && current[id] === combo);
			if (clash) {
				setMessage(`${prettyCombo(combo)} is already used for ${ACTIONS.find((a) => a.id === clash)?.label}.`);
				setRecording(null);
				return;
			}
			onChange((draft) => {
				draft.settings.shortcuts = { ...(draft.settings.shortcuts || {}), [recording]: combo };
			});
			setMessage("");
			setRecording(null);
		}
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [recording, current, onChange]);

	return (
		<div>
			{ACTIONS.map((action) => (
				<div key={action.id} className="setting">
					<div className="label">{action.label}</div>
					<div className="row-actions">
						<kbd className="kbd">{recording === action.id ? "Press keys…" : prettyCombo(current[action.id])}</kbd>
						<button className="button" onClick={() => setRecording(action.id)}>
							Change
						</button>
						{current[action.id] !== action.combo && (
							<button
								className="button"
								onClick={() => onChange((draft) => {
									draft.settings.shortcuts = { ...(draft.settings.shortcuts || {}), [action.id]: action.combo };
								})}
							>
								Reset
							</button>
						)}
					</div>
				</div>
			))}
			{message && <p className="error">{message}</p>}
			<p className="muted">Shortcuts that use Ctrl and a letter work best. Press Escape while changing one to cancel.</p>
		</div>
	);
}
