import "./shellExtras.css";

export default function SafeMode({ onStart }) {
	return (
		<div className="os-safemode-overlay">
			<div className="os-safemode-panel">
				<div className="os-safemode-icon" aria-hidden="true">⚠</div>
				<h1 className="os-safemode-title">Start in Safe Mode?</h1>
				<p className="os-safemode-body">
					Safe mode starts the OS with built-in apps only. Apps installed from the Store
					are disabled until you start normally. Use safe mode to diagnose problems
					caused by an installed app.
				</p>
				<div className="os-safemode-actions">
					<button
						className="os-safemode-btn os-safemode-btn--safe"
						onClick={() => onStart("safe")}
					>
						Start in safe mode
					</button>
					<button
						className="os-safemode-btn os-safemode-btn--normal"
						onClick={() => onStart("normal")}
					>
						Start normally
					</button>
				</div>
			</div>
		</div>
	);
}
