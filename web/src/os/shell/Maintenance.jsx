// Full-screen maintenance mode view.
// Props: site { announcement?, maintenanceUntil? }, onRecheck(), onAdminSignIn()

export default function Maintenance({ site, onRecheck, onAdminSignIn }) {
	const until = site?.maintenanceUntil;
	let untilStr = null;
	if (typeof until === "number" && until > 0) {
		untilStr = new Intl.DateTimeFormat(undefined, {
			weekday: "short",
			year: "numeric",
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		}).format(new Date(until));
	}

	return (
		<div className="os-maintenance">
			<div className="os-maintenance-card">
				<div className="os-maintenance-icon" aria-hidden="true">🔧</div>
				<h1 className="os-maintenance-title">MathLabOS is under maintenance</h1>
				{site?.announcement ? (
					<p className="os-maintenance-announcement">{site.announcement}</p>
				) : (
					<p className="os-maintenance-announcement">
						We&apos;re working on MathLabOS right now. Sign-in and apps are temporarily paused.
					</p>
				)}
				{untilStr && (
					<p className="os-maintenance-until">
						Expected back at <strong>{untilStr}</strong>
					</p>
				)}
				<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
					<button className="os-maintenance-recheck" onClick={onRecheck}>
						Check again
					</button>
					{onAdminSignIn && (
						<button
							type="button"
							onClick={onAdminSignIn}
							style={{
								background: "none",
								border: "none",
								color: "rgba(255,255,255,0.35)",
								fontSize: 11,
								cursor: "pointer",
								textDecoration: "underline",
							}}
						>
							Admin sign in
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
