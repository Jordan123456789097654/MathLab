import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, timeAgo } from "../../lib/api.js";
import "./shopApp.css";

const TABS = [
	{ id: "store", label: "Store" },
	{ id: "wheel", label: "Lucky Wheel" },
	{ id: "raffles", label: "Raffles" },
	{ id: "activity", label: "Orders & Activity" },
];

const WHEEL_SLICES = [
	{ label: "4 MP", color: "#334155" },
	{ label: "10 MP", color: "#1e3a5f" },
	{ label: "15 MP", color: "#2d4a3e" },
	{ label: "25 MP", color: "#4a3b1f" },
	{ label: "40 MP", color: "#3d2c54" },
	{ label: "60 MP", color: "#1f4e5f" },
	{ label: "150 MP!", color: "#7c2d12" },
	{ label: "+1 Free Spin", color: "#14532d" },
];

function formatCountdown(targetMs) {
	if (!targetMs) return null;
	const diff = Math.max(0, targetMs - Date.now());
	if (diff <= 0) return null;
	const totalSec = Math.floor(diff / 1000);
	const h = Math.floor(totalSec / 3600);
	const m = Math.floor((totalSec % 3600) / 60);
	const s = totalSec % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function polarToCartesian(cx, cy, r, angleDeg) {
	const rad = ((angleDeg - 90) * Math.PI) / 180;
	return {
		x: cx + r * Math.cos(rad),
		y: cy + r * Math.sin(rad),
	};
}

function describeSlice(cx, cy, r, startAngle, endAngle) {
	const start = polarToCartesian(cx, cy, r, endAngle);
	const end = polarToCartesian(cx, cy, r, startAngle);
	const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
	return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export default function ShopApp() {
	const [tab, setTab] = useState("store");
	const [loading, setLoading] = useState(true);
	const [banner, setBanner] = useState(null); // { type: "ok" | "err", text: string }

	const [balance, setBalance] = useState(0);
	const [streak, setStreak] = useState(0);
	const [items, setItems] = useState([]);
	const [raffles, setRaffles] = useState([]);
	const [orders, setOrders] = useState([]);
	const [transactions, setTransactions] = useState([]);

	// Store state
	const [category, setCategory] = useState("All");
	const [search, setSearch] = useState("");
	const [notes, setNotes] = useState({});
	const [buyingId, setBuyingId] = useState(null);

	// Wheel state
	const [nextWheelAt, setNextWheelAt] = useState(null);
	const [bonusSpins, setBonusSpins] = useState(0);
	const [wheelRotation, setWheelRotation] = useState(0);
	const [spinning, setSpinning] = useState(false);
	const [wheelPrize, setWheelPrize] = useState(null);
	const [nowTick, setNowTick] = useState(() => Date.now());
	const spinTimerRef = useRef(null);

	// Raffle ticket counts
	const [raffleCounts, setRaffleCounts] = useState({});
	const [enteringRaffleId, setEnteringRaffleId] = useState(null);

	useEffect(() => {
		const id = setInterval(() => setNowTick(Date.now()), 1000);
		return () => clearInterval(id);
	}, []);

	useEffect(() => {
		return () => {
			if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
		};
	}, []);

	const loadState = useCallback(async () => {
		setLoading(true);
		try {
			const data = await api("GET", "/api/shop/state");
			setBalance(Number(data.balance ?? data.points ?? data.mathPoints ?? 0));
			setStreak(Number(data.streak ?? data.dailyStreak ?? 0));
			setNextWheelAt(data.nextWheelAt ?? data.nextFreeSpinAt ?? null);
			setBonusSpins(Number(data.bonusSpins ?? data.freeSpins ?? 0));
			setItems(Array.isArray(data.items) ? data.items : []);
			setRaffles(Array.isArray(data.raffles) ? data.raffles : []);
			setOrders(Array.isArray(data.orders) ? data.orders : []);
			setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to load shop." });
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadState();
	}, [loadState]);

	const categories = useMemo(() => {
		const set = new Set(["All"]);
		for (const item of items) {
			if (item.category) set.add(item.category);
		}
		return Array.from(set);
	}, [items]);

	const filteredItems = useMemo(() => {
		const q = search.trim().toLowerCase();
		return items.filter((item) => {
			if (item.active === false) return false;
			if (category !== "All" && (item.category || "General") !== category) return false;
			if (q) {
				const hay = `${item.name || ""} ${item.description || ""} ${item.category || ""}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}, [items, category, search]);

	async function handleBuy(item) {
		setBuyingId(item.id);
		setBanner(null);
		try {
			const deliveryNote = (notes[item.id] || "").trim();
			const res = await api("POST", "/api/shop/buy", { itemId: item.id, note: deliveryNote });
			setBanner({
				type: "ok",
				text: res.message || `Purchased ${item.name}! Your order is pending delivery.`,
			});
			setNotes((prev) => ({ ...prev, [item.id]: "" }));
			if (typeof res.balance === "number") setBalance(res.balance);
			await loadState();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Purchase failed." });
		} finally {
			setBuyingId(null);
		}
	}

	const wheelCountdown = useMemo(() => {
		void nowTick;
		return formatCountdown(nextWheelAt);
	}, [nextWheelAt, nowTick]);

	const canSpin = !spinning && (!wheelCountdown || bonusSpins > 0);

	async function handleSpin() {
		if (!canSpin) return;
		setSpinning(true);
		setWheelPrize(null);
		setBanner(null);
		try {
			const res = await api("POST", "/api/shop/wheel-spin");
			const idx = Math.max(0, Math.min(7, Number(res.sliceIndex ?? 0)));
			const sliceAngle = idx * 45 + 22.5;
			const targetMod = (360 - sliceAngle + 360) % 360;
			const jitter = (Math.random() - 0.5) * 20;
			setWheelRotation((prev) => {
				const currentMod = ((prev % 360) + 360) % 360;
				const delta = ((targetMod - currentMod + 360) % 360) + 5 * 360 + jitter;
				return prev + delta;
			});

			spinTimerRef.current = setTimeout(() => {
				const prizeLabel = res.prizeLabel || WHEEL_SLICES[idx]?.label || "Prize";
				setWheelPrize(`You won ${prizeLabel}!`);
				if (typeof res.balance === "number") setBalance(res.balance);
				if (typeof res.bonusSpins === "number") setBonusSpins(res.bonusSpins);
				if (res.nextWheelAt !== undefined) setNextWheelAt(res.nextWheelAt);
				setSpinning(false);
				loadState();
			}, 4300);
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Could not spin the wheel." });
			setSpinning(false);
		}
	}

	async function handleEnterRaffle(raffle) {
		const count = Math.max(1, Number(raffleCounts[raffle.id] || 1));
		setEnteringRaffleId(raffle.id);
		setBanner(null);
		try {
			const res = await api("POST", "/api/shop/raffles/enter", { raffleId: raffle.id, tickets: count });
			setBanner({
				type: "ok",
				text: res.message || `Entered "${raffle.title}" with ${count} ticket${count === 1 ? "" : "s"}!`,
			});
			if (typeof res.balance === "number") setBalance(res.balance);
			await loadState();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Could not enter raffle." });
		} finally {
			setEnteringRaffleId(null);
		}
	}

	return (
		<div className="shop-root">
			<header className="shop-header">
				<div className="shop-header-left">
					<h1 className="shop-title">MathLab Shop</h1>
				</div>
				<div className="shop-header-stats">
					<span className="shop-pill shop-pill--mp" title="Your MathPoints balance">
						{balance.toLocaleString()} MP
					</span>
					<span className="shop-pill shop-pill--streak" title="Current Daily Streak">
						&#128293; Day {streak}
					</span>
					{bonusSpins > 0 && (
						<span className="shop-pill shop-pill--spins" title="Bonus Lucky Wheel spins">
							+{bonusSpins} Free Spin{bonusSpins === 1 ? "" : "s"}
						</span>
					)}
					<button
						type="button"
						className="shop-refresh-btn"
						onClick={loadState}
						disabled={loading || spinning}
					>
						{loading ? "Loading..." : "Refresh"}
					</button>
				</div>
			</header>

			<nav className="shop-tabs" role="tablist" aria-label="Shop sections">
				{TABS.map((t) => (
					<button
						key={t.id}
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						className={"shop-tab" + (tab === t.id ? " active" : "")}
						onClick={() => setTab(t.id)}
					>
						{t.label}
					</button>
				))}
			</nav>

			<main className="shop-body">
				{banner && (
					<div className={"shop-banner shop-banner--" + banner.type} role="status">
						<span>{banner.text}</span>
						<button type="button" className="shop-banner-close" onClick={() => setBanner(null)} aria-label="Dismiss">&times;</button>
					</div>
				)}

				{tab === "store" && (
					<div>
						<div className="shop-toolbar">
							<div className="shop-cats">
								{categories.map((cat) => (
									<button
										key={cat}
										type="button"
										className={"shop-cat-btn" + (category === cat ? " active" : "")}
										onClick={() => setCategory(cat)}
									>
										{cat}
									</button>
								))}
							</div>
							<input
								type="search"
								className="shop-search"
								placeholder="Search items..."
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
						</div>

						{filteredItems.length === 0 ? (
							<div className="shop-empty">
								<div className="shop-empty-title">No items available</div>
								<div>
									{items.length === 0
										? "An admin hasn't added any IRL items to the shop yet. Check back soon!"
										: "No items match your current filter."}
								</div>
							</div>
						) : (
							<div className="shop-grid">
								{filteredItems.map((item) => {
									const soldOut = item.stock !== null && item.stock !== undefined && Number(item.stock) <= 0;
									const cantAfford = balance < Number(item.price || 0);
									const cooldownActive = item.cooldownRemainingMs > 0;
									const limitReached = item.limitReached === true;
									const disabled = soldOut || cantAfford || cooldownActive || limitReached || buyingId === item.id;

									return (
										<article key={item.id} className="shop-card">
											<div className="shop-card-top">
												<span className="shop-card-cat">{item.category || "IRL Item"}</span>
												<span className={"shop-stock-badge" + (soldOut ? " soldout" : "")}>
													{soldOut
														? "Sold Out"
														: (item.stock === null || item.stock === undefined ? "Unlimited" : `${item.stock} left`)}
												</span>
											</div>
											<h2 className="shop-card-title">{item.name}</h2>
											{item.description && <p className="shop-card-desc">{item.description}</p>}

											{(item.maxPerUser || item.cooldownHours) && (
												<div className="shop-card-meta">
													{item.maxPerUser ? <span className="shop-meta-chip">Limit: {item.maxPerUser}/user</span> : null}
													{item.cooldownHours ? <span className="shop-meta-chip">{item.cooldownHours}h cooldown</span> : null}
												</div>
											)}

											<input
												type="text"
												className="shop-note-input"
												placeholder="Delivery note (locker, lunch, class...)"
												maxLength={140}
												value={notes[item.id] || ""}
												onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
												disabled={soldOut}
											/>

											<div className="shop-card-footer">
												<span className="shop-price">{Number(item.price || 0).toLocaleString()} MP</span>
												<button
													type="button"
													className="shop-btn"
													disabled={disabled}
													onClick={() => handleBuy(item)}
												>
													{buyingId === item.id
														? "Buying..."
														: soldOut
															? "Sold Out"
															: limitReached
																? "Limit Reached"
																: cooldownActive
																	? "On Cooldown"
																	: cantAfford
																		? "Need MP"
																		: "Buy"}
												</button>
											</div>
										</article>
									);
								})}
							</div>
						)}
					</div>
				)}

				{tab === "wheel" && (
					<div className="shop-wheel-wrap">
						<div className="shop-wheel-status">
							<span className="shop-pill">
								{wheelCountdown ? `Next free spin in ${wheelCountdown}` : "Free spin ready!"}
							</span>
							{bonusSpins > 0 && (
								<span className="shop-pill shop-pill--spins">
									Bonus spins: {bonusSpins}
								</span>
							)}
						</div>

						<div className="shop-wheel-stage">
							<div className="shop-wheel-pointer" aria-hidden="true" />
							<svg
								className="shop-wheel-svg"
								viewBox="0 0 300 300"
								style={{ transform: `rotate(${wheelRotation}deg)` }}
								aria-label="Lucky Wheel"
							>
								{WHEEL_SLICES.map((slice, i) => {
									const startAngle = i * 45;
									const endAngle = startAngle + 45;
									const midAngle = startAngle + 22.5;
									const textPos = polarToCartesian(150, 150, 96, midAngle);
									return (
										<g key={slice.label}>
											<path
												d={describeSlice(150, 150, 148, startAngle, endAngle)}
												fill={slice.color}
												stroke="rgba(255,255,255,0.18)"
												strokeWidth="1.5"
											/>
											<text
												x={textPos.x}
												y={textPos.y}
												fill="#f8fafc"
												fontSize="11.5"
												fontWeight="700"
												textAnchor="middle"
												dominantBaseline="middle"
												transform={`rotate(${midAngle}, ${textPos.x}, ${textPos.y})`}
											>
												{slice.label}
											</text>
										</g>
									);
								})}
								<circle cx="150" cy="150" r="24" fill="#202124" stroke="#8ab4f8" strokeWidth="3" />
								<text x="150" y="151" fill="#e8eaed" fontSize="10" fontWeight="700" textAnchor="middle" dominantBaseline="middle">
									SPIN
								</text>
							</svg>
						</div>

						{wheelPrize && (
							<div className="shop-wheel-prize" role="status">
								&#127881; {wheelPrize}
							</div>
						)}

						<button
							type="button"
							className="shop-btn shop-spin-btn"
							disabled={!canSpin}
							onClick={handleSpin}
						>
							{spinning
								? "Spinning..."
								: !wheelCountdown
									? "Spin Free Wheel"
									: bonusSpins > 0
										? `Use Bonus Spin (${bonusSpins} left)`
										: `Wait ${wheelCountdown}`}
						</button>
					</div>
				)}

				{tab === "raffles" && (
					<div>
						{raffles.length === 0 ? (
							<div className="shop-empty">
								<div className="shop-empty-title">No raffles right now</div>
								<div>Check back later for MathPoints jackpots and IRL prize raffles!</div>
							</div>
						) : (
							<div className="shop-raffle-list">
								{raffles.map((r) => {
									const isEnded = r.status === "ended" || r.status === "drawn" || Boolean(r.winner);
									const countdown = r.endsAt && !isEnded ? formatCountdown(Number(r.endsAt)) : null;
									const count = Math.max(1, Number(raffleCounts[r.id] || 1));
									const totalCost = count * Number(r.ticketPrice || 0);
									const cantAfford = balance < totalCost;

									return (
										<article key={r.id} className="shop-raffle-card">
											<div className="shop-card-top">
												<span className="shop-raffle-prize">
													{r.prizeType === "MP" ? `${r.prizeValue} MP` : `IRL: ${r.prizeValue}`}
												</span>
												<span className={"shop-status-pill " + (isEnded ? "delivered" : "pending")}>
													{r.winner ? `Winner: ${r.winner}` : (isEnded ? "Ended" : (countdown ? `Ends in ${countdown}` : "Active"))}
												</span>
											</div>
											<h2 className="shop-card-title">{r.title}</h2>
											{r.description && <p className="shop-card-desc">{r.description}</p>}

											<div className="shop-raffle-stats">
												<div>
													<div className="shop-raffle-stat-val">{Number(r.ticketPrice || 0)} MP</div>
													<div className="shop-raffle-stat-lbl">Per Ticket</div>
												</div>
												<div>
													<div className="shop-raffle-stat-val">{Number(r.totalTickets || 0)}</div>
													<div className="shop-raffle-stat-lbl">Total Tickets</div>
												</div>
												<div>
													<div className="shop-raffle-stat-val">{Number(r.yourTickets || 0)}</div>
													<div className="shop-raffle-stat-lbl">Your Tickets</div>
												</div>
											</div>

											{!isEnded && (
												<div className="shop-raffle-enter">
													<input
														type="number"
														min={1}
														max={r.maxTicketsPerUser || 100}
														className="shop-qty-input"
														value={count}
														onChange={(e) => setRaffleCounts((prev) => ({ ...prev, [r.id]: Math.max(1, Number(e.target.value) || 1) }))}
													/>
													<button
														type="button"
														className="shop-btn"
														style={{ flex: 1 }}
														disabled={cantAfford || enteringRaffleId === r.id}
														onClick={() => handleEnterRaffle(r)}
													>
														{enteringRaffleId === r.id
															? "Entering..."
															: cantAfford
																? `Need ${totalCost} MP`
																: `Buy ${count} Ticket${count === 1 ? "" : "s"} (${totalCost} MP)`}
													</button>
												</div>
											)}
										</article>
									);
								})}
							</div>
						)}
					</div>
				)}

				{tab === "activity" && (
					<div className="shop-activity-grid">
						<section className="shop-section-card">
							<h2 className="shop-section-title">My Orders</h2>
							{orders.length === 0 ? (
								<div style={{ color: "var(--os-text-muted)", fontSize: 12.5 }}>No orders yet.</div>
							) : (
								<div className="shop-list">
									{orders.map((o) => {
										const statusClass = String(o.status || "pending").toLowerCase();
										return (
											<div key={o.id} className="shop-list-row">
												<div>
													<div style={{ fontWeight: 600 }}>{o.itemName || o.name || "Item"}</div>
													<div style={{ fontSize: 11.5, color: "var(--os-text-muted)" }}>
														{Number(o.price || 0)} MP &middot; {timeAgo(o.createdAt)}
													</div>
													{o.deliveryNote && (
														<div style={{ fontSize: 11.5, color: "var(--os-text-muted)", marginTop: 3 }}>
															Note: {o.deliveryNote}
														</div>
													)}
												</div>
												<span className={"shop-status-pill " + statusClass}>
													{o.status || "Pending"}
												</span>
											</div>
										);
									})}
								</div>
							)}
						</section>

						<section className="shop-section-card">
							<h2 className="shop-section-title">MathPoints Activity</h2>
							{transactions.length === 0 ? (
								<div style={{ color: "var(--os-text-muted)", fontSize: 12.5 }}>No recent transactions.</div>
							) : (
								<div className="shop-list">
									{transactions.map((tx, idx) => {
										const amt = Number(tx.amount || 0);
										return (
											<div key={tx.id || idx} className="shop-list-row">
												<div>
													<div style={{ fontWeight: 500 }}>{tx.reason || tx.type || "MathPoints"}</div>
													<div style={{ fontSize: 11.5, color: "var(--os-text-muted)" }}>
														{timeAgo(tx.createdAt)}
													</div>
												</div>
												<span className={amt >= 0 ? "shop-tx-pos" : "shop-tx-neg"}>
													{amt >= 0 ? `+${amt}` : amt} MP
												</span>
											</div>
										);
									})}
								</div>
							)}
						</section>
					</div>
				)}
			</main>
		</div>
	);
}
