import { useState, useEffect, useCallback } from "react";
import { useWindows } from "../windows/WindowManager.jsx";

const GAMES = [
	{
		id: "snake",
		leaderboardKey: "snake",
		title: "Snake",
		icon: "🐍",
		osIcon: "snake",
		desc: "Eat apples, grow longer, and avoid hitting walls or yourself.",
		accent: "#34a853",
	},
	{
		id: "game2048",
		leaderboardKey: "2048",
		title: "2048",
		icon: "🔢",
		osIcon: "game2048",
		desc: "Slide and merge matching number tiles to reach 2048.",
		accent: "#fbbc04",
	},
	{
		id: "minesweeper",
		leaderboardKey: "minesweeper",
		title: "Minesweeper",
		icon: "💣",
		osIcon: "minesweeper",
		desc: "Uncover safe squares and flag all hidden mines fast.",
		accent: "#ea4335",
	},
	{
		id: "typing",
		leaderboardKey: "typing",
		title: "Typing Test",
		icon: "⌨️",
		osIcon: "typing",
		desc: "Race the clock to test your WPM speed and accuracy.",
		accent: "#8ab4f8",
	},
	{
		id: "flappy",
		leaderboardKey: "flappy",
		title: "Flappy Math",
		icon: "🐦",
		osIcon: "activity",
		desc: "Tap or press Space to fly through moving pipe gaps.",
		accent: "#4fc3f7",
	},
	{
		id: "breakout",
		leaderboardKey: "breakout",
		title: "Brick Breaker",
		icon: "🧱",
		osIcon: "puzzle",
		desc: "Bounce the ball off your paddle to smash every brick.",
		accent: "#ff7043",
	},
	{
		id: "reaction",
		leaderboardKey: "reaction",
		title: "Reaction Test",
		icon: "⚡",
		osIcon: "clock",
		desc: "5-round reflex challenge. Click the instant it turns green!",
		accent: "#ab47bc",
	},
	{
		id: "memory",
		leaderboardKey: "memory",
		title: "Memory",
		icon: "🃏",
		osIcon: "memory",
		desc: "Flip cards and match all 16 emoji pairs in minimal moves.",
		accent: "#26a69a",
	},
	{
		id: "asteroids",
		leaderboardKey: "asteroids",
		title: "Asteroids",
		icon: "🚀",
		osIcon: "sparkle",
		desc: "Pilot your ship and blast incoming asteroid waves.",
		accent: "#60a5fa",
	},
	{
		id: "aim",
		leaderboardKey: "aim",
		title: "Aim Trainer",
		icon: "🎯",
		osIcon: "activity",
		desc: "30-second precision target clicking challenge.",
		accent: "#f87171",
	},
	{
		id: "whack",
		leaderboardKey: "whack",
		title: "Whack-a-Bug",
		icon: "🐛",
		osIcon: "puzzle",
		desc: "Squash golden & regular bugs in 30 seconds, avoid bombs!",
		accent: "#fbbf24",
	},
	{
		id: "simon",
		leaderboardKey: "simon",
		title: "Simon Says",
		icon: "🎨",
		osIcon: "memory",
		desc: "Memorize and repeat the growing glowing color sequence.",
		accent: "#c084fc",
	},
];

const BADGE_META = {
	"Gamer": { icon: "🎮", desc: "Played an arcade game" },
	"Speed Typer": { icon: "⚡", desc: "60+ WPM in Typing Test" },
	"Puzzle Master": { icon: "🧩", desc: "Mastered 2048 or Minesweeper" },
};

function medalFor(idx) {
	if (idx === 0) return "🥇";
	if (idx === 1) return "🥈";
	if (idx === 2) return "🥉";
	return `#${idx + 1}`;
}

export default function ArcadeApp() {
	const { openApp } = useWindows();
	const [achievements, setAchievements] = useState([]);
	const [leaderboards, setLeaderboards] = useState({});
	const [activeTab, setActiveTab] = useState("snake");
	const [loading, setLoading] = useState(true);
	const [meName, setMeName] = useState("");

	const loadData = useCallback(async () => {
		setLoading(true);
		try {
			const [meRes, lbRes] = await Promise.all([
				fetch("/api/me", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
				fetch("/api/games/leaderboard", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
			]);
			if (meRes) {
				setAchievements(Array.isArray(meRes.achievements) ? meRes.achievements : []);
				setMeName(meRes.username || meRes.email || "");
			}
			if (lbRes && lbRes.leaderboards) {
				setLeaderboards(lbRes.leaderboards);
			}
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadData();
	}, [loadData]);

	const launchGame = useCallback(
		(appId) => {
			if (typeof openApp === "function") {
				openApp(appId);
			} else {
				window.dispatchEvent(new CustomEvent("os-open-app", { detail: { appId } }));
			}
		},
		[openApp]
	);

	const activeGame = GAMES.find((g) => g.leaderboardKey === activeTab) || GAMES[0];
	const activeScores = Array.isArray(leaderboards[activeTab]) ? leaderboards[activeTab] : [];

	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				height: "100%",
				background: "var(--os-surface)",
				color: "var(--os-text)",
				overflowY: "auto",
				padding: "18px 22px",
				gap: 20,
				boxSizing: "border-box",
			}}
		>
			{/* Header & Achievements */}
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 12,
					paddingBottom: 14,
					borderBottom: "1px solid var(--os-border)",
				}}
			>
				<div>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						<span style={{ fontSize: 24 }} aria-hidden="true">🕹️</span>
						<h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: "-0.2px" }}>
							Arcade &amp; Leaderboards
						</h1>
					</div>
					<div style={{ fontSize: 12.5, color: "var(--os-text-muted)", marginTop: 4 }}>
						{meName ? `Signed in as ${meName} • ` : ""}Pick a game, set a high score, and climb the ranks.
					</div>
				</div>

				<button
					type="button"
					onClick={loadData}
					style={{
						padding: "7px 14px",
						borderRadius: 8,
						border: "1px solid var(--os-border)",
						background: "var(--os-surface2)",
						color: "var(--os-text)",
						fontSize: 12.5,
						fontWeight: 600,
						cursor: "pointer",
					}}
				>
					{loading ? "Refreshing..." : "↻ Refresh"}
				</button>
			</div>

			{/* Earned Achievement Badges */}
			<section
				style={{
					background: "var(--os-surface2)",
					border: "1px solid var(--os-border)",
					borderRadius: 12,
					padding: "12px 16px",
				}}
			>
				<div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.6px", color: "var(--os-text-muted)", marginBottom: 10 }}>
					Earned Achievement Badges ({achievements.length})
				</div>
				{achievements.length === 0 ? (
					<div style={{ fontSize: 13, color: "var(--os-text-muted)" }}>
						No badges earned yet — play any arcade game to unlock your first achievement!
					</div>
				) : (
					<div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
						{achievements.map((badge) => {
							const meta = BADGE_META[badge] || { icon: "🏆", desc: "Arcade achievement" };
							return (
								<div
									key={badge}
									title={meta.desc}
									style={{
										display: "inline-flex",
										alignItems: "center",
										gap: 7,
										padding: "6px 12px",
										borderRadius: 999,
										background: "var(--os-surface)",
										border: "1px solid var(--os-accent)",
										fontSize: 13,
										fontWeight: 600,
									}}
								>
									<span aria-hidden="true">{meta.icon}</span>
									<span>{badge}</span>
								</div>
							);
						})}
					</div>
				)}
			</section>

			{/* Game Cards Grid */}
			<section>
				<div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.6px", color: "var(--os-text-muted)", marginBottom: 10 }}>
					Arcade Games ({GAMES.length})
				</div>
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
						gap: 12,
					}}
				>
					{GAMES.map((game) => {
						const topEntry = Array.isArray(leaderboards[game.leaderboardKey]) && leaderboards[game.leaderboardKey][0];
						return (
							<div
								key={game.id}
								style={{
									display: "flex",
									flexDirection: "column",
									justifyContent: "space-between",
									gap: 10,
									padding: 14,
									borderRadius: 12,
									background: "var(--os-surface2)",
									border: "1px solid var(--os-border)",
								}}
							>
								<div>
									<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
										<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
											<span
												style={{
													width: 34,
													height: 34,
													borderRadius: 9,
													display: "inline-flex",
													alignItems: "center",
													justifyContent: "center",
													background: "var(--os-surface)",
													border: `1px solid ${game.accent}55`,
													fontSize: 18,
												}}
												aria-hidden="true"
											>
												{game.icon}
											</span>
											<div>
												<div style={{ fontWeight: 700, fontSize: 14.5 }}>{game.title}</div>
												<div style={{ fontSize: 11, color: "var(--os-text-muted)" }}>
													{topEntry ? `Top: ${topEntry.score}` : "No scores yet"}
												</div>
											</div>
										</div>
									</div>
									<div style={{ fontSize: 12, color: "var(--os-text-muted)", lineHeight: 1.4 }}>
										{game.desc}
									</div>
								</div>

								<div style={{ display: "flex", gap: 8 }}>
									<button
										type="button"
										onClick={() => launchGame(game.id)}
										style={{
											flex: 1,
											padding: "7px 12px",
											borderRadius: 8,
											border: "none",
											background: "var(--os-accent)",
											color: "#fff",
											fontSize: 12.5,
											fontWeight: 600,
											cursor: "pointer",
										}}
									>
										▶ Play
									</button>
									<button
										type="button"
										onClick={() => setActiveTab(game.leaderboardKey)}
										title="View leaderboard"
										style={{
											padding: "7px 10px",
											borderRadius: 8,
											border: "1px solid var(--os-border)",
											background: activeTab === game.leaderboardKey ? "var(--os-surface)" : "transparent",
											color: "var(--os-text)",
											fontSize: 12,
											cursor: "pointer",
										}}
									>
										🏆
									</button>
								</div>
							</div>
						);
					})}
				</div>
			</section>

			{/* Live Leaderboards */}
			<section
				style={{
					background: "var(--os-surface2)",
					border: "1px solid var(--os-border)",
					borderRadius: 12,
					padding: 16,
				}}
			>
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
					<div style={{ fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
						<span>🏆</span>
						<span>{activeGame.title} Leaderboard</span>
					</div>
					<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
						{GAMES.map((g) => {
							const active = g.leaderboardKey === activeTab;
							return (
								<button
									key={g.leaderboardKey}
									type="button"
									onClick={() => setActiveTab(g.leaderboardKey)}
									style={{
										padding: "5px 10px",
										borderRadius: 999,
										border: active ? "1px solid var(--os-accent)" : "1px solid var(--os-border)",
										background: active ? "var(--os-accent)" : "var(--os-surface)",
										color: active ? "#fff" : "var(--os-text)",
										fontSize: 11.5,
										fontWeight: 600,
										cursor: "pointer",
									}}
								>
									{g.icon} {g.title}
								</button>
							);
						})}
					</div>
				</div>

				{activeScores.length === 0 ? (
					<div style={{ padding: "18px 8px", textAlign: "center", fontSize: 13, color: "var(--os-text-muted)" }}>
						No leaderboard entries for {activeGame.title} yet. Hit <strong>Play</strong> to set the first high score!
					</div>
				) : (
					<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
						{activeScores.map((entry, idx) => (
							<div
								key={`${entry.username}-${entry.at}-${idx}`}
								style={{
									display: "flex",
									alignItems: "center",
									justifyContent: "space-between",
									padding: "8px 12px",
									borderRadius: 8,
									background: "var(--os-surface)",
									border: idx < 3 ? "1px solid var(--os-border)" : "1px solid transparent",
									fontSize: 13,
								}}
							>
								<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
									<span style={{ width: 26, textAlign: "center", fontWeight: 700, fontSize: idx < 3 ? 16 : 12.5 }}>
										{medalFor(idx)}
									</span>
									<span style={{ fontWeight: idx < 3 ? 700 : 500 }}>
										{entry.username || "Player"}
									</span>
								</div>
								<div style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", color: "var(--os-accent)" }}>
									{entry.score}
								</div>
							</div>
						))}
					</div>
				)}
			</section>
		</div>
	);
}
