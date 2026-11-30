// Full-screen maintenance mode view.
// Props: site { announcement?, maintenanceUntil? }, onRecheck()

export default function Maintenance({ site, onRecheck }) {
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
				{site?.announcement && (
					<p className="os-maintenance-announcement">{site.announcement}</p>
				)}
				{untilStr && (
					<p className="os-maintenance-until">
						Expected back at <strong>{untilStr}</strong>
					</p>
				)}
				<button className="os-maintenance-recheck" onClick={onRecheck}>
					Check again
				</button>
			</div>
		</div>
	);
}
