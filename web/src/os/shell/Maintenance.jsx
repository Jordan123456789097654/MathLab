// Full-screen maintenance mode view.
// Props: site { announcement?, maintenanceUntil? }, onRecheck(), onAdminSignIn()
import { useEffect, useState } from "react";

function formatCountdown(ms) {
	if (ms <= 0) return "Any moment now";
	const totalSec = Math.floor(ms / 1000);
	const h = Math.floor(totalSec / 3600);
	const m = Math.floor((totalSec % 3600) / 60);
	const s = totalSec % 60;
	if (h > 0) return `${h}h ${m}m ${s}s`;
	if (m > 0) return `${m}m ${s}s`;
	return `${s}s`;
}

export default function Maintenance({ site, onRecheck, onAdminSignIn }) {
	const until = site?.maintenanceUntil;
	const [now, setNow] = useState(() => Date.now());
	const [checking, setChecking] = useState(false);

	useEffect(() => {
		const tick = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(tick);
	}, []);

	// Automatically poll /api/config every 15s and reload as soon as maintenance ends.
	useEffect(() => {
		const poll = setInterval(async () => {
			try {
				const res = await fetch("/api/config", { cache: "no-store" });
				if (!res.ok) return;
				const data = await res.json();
				if (data && !data.maintenance) window.location.reload();
			} catch {}
		}, 15000);
		return () => clearInterval(poll);
	}, []);

	let untilStr = null;
	if (typeof until === "number" && until > 0) {
		untilStr = new Intl.DateTimeFormat(undefined, {
			weekday: "short",
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		}).format(new Date(until));
	}

	const remainingMs = typeof until === "number" && until > 0 ? until - now : null;

	const handleCheck = () => {
		setChecking(true);
		onRecheck?.();
		setTimeout(() => setChecking(false), 1200);
	};

	return (
		<div
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 99999,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: "radial-gradient(circle at 50% 30%, #18233e 0%, #090c14 72%)",
				color: "#e8eaed",
				fontFamily: "system-ui, -apple-system, sans-serif",
				padding: 24,
			}}
		>
			<div
				style={{
					width: 460,
					maxWidth: "100%",
					background: "rgba(22, 26, 36, 0.92)",
					border: "1px solid rgba(255,255,255,0.1)",
					borderRadius: 20,
					padding: "32px 28px 26px",
					textAlign: "center",
					boxShadow: "0 24px 64px rgba(0,0,0,0.65)",
					backdropFilter: "blur(14px)",
				}}
			>
				<div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.5px", marginBottom: 14 }}>
					<span>MathLab</span>
					<span style={{ color: "#8ab4f8" }}>OS</span>
				</div>

				<div
					style={{
						display: "inline-flex",
						alignItems: "center",
						gap: 7,
						padding: "4px 12px",
						borderRadius: 999,
						background: "rgba(250, 166, 26, 0.14)",
						border: "1px solid rgba(250, 166, 26, 0.32)",
						color: "#faa61a",
						fontSize: 11,
						fontWeight: 700,
						letterSpacing: "0.06em",
						textTransform: "uppercase",
						marginBottom: 14,
					}}
				>
					<span style={{ width: 7, height: 7, borderRadius: "50%", background: "#faa61a" }} />
					Maintenance Mode
				</div>

				<h1 style={{ margin: "0 0 10px", fontSize: 21, fontWeight: 700, color: "#fff" }}>
					We&apos;ll be right back
				</h1>

				<p style={{ margin: "0 0 18px", fontSize: 13.5, lineHeight: 1.55, color: "#9aa0a6" }}>
					{site?.announcement || "MathLabOS is undergoing scheduled maintenance. Sign-in and apps are temporarily paused while we finish up."}
				</p>

				{untilStr && (
					<div
						style={{
							background: "rgba(255,255,255,0.04)",
							border: "1px solid rgba(255,255,255,0.08)",
							borderRadius: 12,
							padding: "12px 14px",
							marginBottom: 20,
						}}
					>
						<div style={{ fontSize: 11, color: "#9aa0a6", textTransform: "uppercase", letterSpacing: "0.05em" }}>
							Estimated Return
						</div>
						<div style={{ fontSize: 18, fontWeight: 700, color: "#8ab4f8", marginTop: 2 }}>
							{formatCountdown(remainingMs)}
						</div>
						<div style={{ fontSize: 12, color: "#9aa0a6", marginTop: 2 }}>{untilStr}</div>
					</div>
				)}

				<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
					<button
						type="button"
						onClick={handleCheck}
						style={{
							padding: "10px 22px",
							borderRadius: 999,
							border: "none",
							background: "#8ab4f8",
							color: "#111",
							fontSize: 13,
							fontWeight: 700,
							cursor: "pointer",
						}}
					>
						{checking ? "Checking…" : "Check again"}
					</button>
					<span style={{ fontSize: 11.5, color: "#6e7681" }}>
						Checking automatically every 15 seconds
					</span>
					{onAdminSignIn && (
						<button
							type="button"
							onClick={onAdminSignIn}
							style={{
								marginTop: 4,
								background: "none",
								border: "none",
								color: "rgba(255,255,255,0.32)",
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
