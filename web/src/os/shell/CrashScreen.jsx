// CrashScreen — shown by CrashBoundary when an app throws an unhandled error.
// Other windows keep running; only this one app shows this screen.
//
// Props: { appId, code, onClose, onRetry }
//   appId   — the id of the app that crashed (may be an empty string)
//   code    — hex error code, e.g. "MOS-0x1F"
//   onClose — function: close the window
//   onRetry — function: attempt to remount the app

export default function CrashScreen({ appId, code, onClose, onRetry }) {
	return (
		<div className="os-crash-screen" role="alertdialog" aria-modal="false" aria-label="Application error">
			<div className="os-crash-inner">
				<div className="os-crash-icon" aria-hidden="true">⚠</div>
				<h2 className="os-crash-title">This app stopped unexpectedly</h2>
				{appId ? (
					<p className="os-crash-app">App: {appId}</p>
				) : null}
				<p className="os-crash-code">Error code: <span className="os-crash-code-value">{code}</span></p>
				<p className="os-crash-hint">
					Other windows are still running. You can retry the app or close this window.
				</p>
				<div className="os-crash-actions">
					<button
						className="os-crash-btn os-crash-btn-primary"
						onClick={onRetry}
						type="button"
					>
						Retry
					</button>
					<button
						className="os-crash-btn os-crash-btn-secondary"
						onClick={onClose}
						type="button"
					>
						Close
					</button>
				</div>
			</div>
		</div>
	);
}
