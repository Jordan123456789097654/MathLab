import { useCallback, useEffect, useMemo, useState } from "react";
import { api, timeAgo } from "../../lib/api.js";
import "./shopAdminApp.css";

const TABS = [
	{ id: "orders", label: "Orders" },
	{ id: "catalog", label: "Catalog" },
	{ id: "raffles", label: "Raffles" },
	{ id: "users", label: "Users & Points" },
];

const EMPTY_ITEM = {
	id: null,
	name: "",
	description: "",
	price: 25,
	unlimited: false,
	stock: 10,
	maxPerUser: "",
	cooldownHours: "",
	category: "Snacks",
	active: true,
};

const EMPTY_RAFFLE = {
	title: "",
	description: "",
	prizeType: "MP",
	prizeValue: "200",
	ticketPrice: 10,
	maxTicketsPerUser: "",
	endsAt: "",
};

export default function ShopAdminApp() {
	const [tab, setTab] = useState("orders");
	const [loading, setLoading] = useState(true);
	const [banner, setBanner] = useState(null);

	const [orders, setOrders] = useState([]);
	const [orderFilter, setOrderFilter] = useState("pending");

	const [items, setItems] = useState([]);
	const [itemForm, setItemForm] = useState(null);

	const [raffles, setRaffles] = useState([]);
	const [raffleForm, setRaffleForm] = useState(null);

	const [users, setUsers] = useState([]);
	const [userSearch, setUserSearch] = useState("");
	const [pointsTarget, setPointsTarget] = useState(null);
	const [pointsDelta, setPointsDelta] = useState("");
	const [pointsReason, setPointsReason] = useState("");

	const loadAll = useCallback(async () => {
		setLoading(true);
		try {
			const data = await api("GET", "/api/admin/shop");
			setOrders(Array.isArray(data.orders) ? data.orders : []);
			setItems(Array.isArray(data.items) ? data.items : []);
			setRaffles(Array.isArray(data.raffles) ? data.raffles : []);
			setUsers(Array.isArray(data.users) ? data.users : []);
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to load shop admin data." });
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadAll();
	}, [loadAll]);

	const filteredOrders = useMemo(() => {
		if (orderFilter === "all") return orders;
		return orders.filter((o) => String(o.status || "pending").toLowerCase() === orderFilter);
	}, [orders, orderFilter]);

	const filteredUsers = useMemo(() => {
		const q = userSearch.trim().toLowerCase();
		if (!q) return users;
		return users.filter((u) => String(u.username || "").toLowerCase().includes(q));
	}, [users, userSearch]);

	async function handleOrderAction(orderId, action) {
		setBanner(null);
		try {
			await api("POST", `/api/admin/shop/orders/${encodeURIComponent(orderId)}`, { action });
			setBanner({
				type: "ok",
				text: action === "deliver" ? "Order marked as delivered." : "Order refunded (MP & stock returned).",
			});
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || `Failed to ${action} order.` });
		}
	}

	async function handleSaveItem(e) {
		e.preventDefault();
		if (!itemForm) return;
		setBanner(null);
		const payload = {
			name: itemForm.name.trim(),
			description: itemForm.description.trim(),
			price: Math.max(0, Number(itemForm.price) || 0),
			stock: itemForm.unlimited ? null : Math.max(0, Number(itemForm.stock) || 0),
			maxPerUser: itemForm.maxPerUser === "" ? null : Math.max(1, Number(itemForm.maxPerUser) || 1),
			cooldownHours: itemForm.cooldownHours === "" ? null : Math.max(0, Number(itemForm.cooldownHours) || 0),
			category: itemForm.category.trim() || "General",
			active: Boolean(itemForm.active),
		};
		try {
			if (itemForm.id) {
				await api("POST", "/api/admin/shop/items", { id: itemForm.id, ...payload });
				setBanner({ type: "ok", text: `Updated "${payload.name}".` });
			} else {
				await api("POST", "/api/admin/shop/items", payload);
				setBanner({ type: "ok", text: `Added "${payload.name}" to catalog.` });
			}
			setItemForm(null);
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to save item." });
		}
	}

	async function handleToggleItemActive(item) {
		setBanner(null);
		try {
			await api("POST", "/api/admin/shop/items", {
				...item,
				active: item.active === false,
			});
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to toggle item." });
		}
	}

	async function handleDeleteItem(item) {
		setBanner(null);
		try {
			await api("DELETE", `/api/admin/shop/items/${encodeURIComponent(item.id)}`);
			setBanner({ type: "ok", text: `Deleted "${item.name}".` });
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to delete item." });
		}
	}

	async function handleCreateRaffle(e) {
		e.preventDefault();
		if (!raffleForm) return;
		setBanner(null);
		const prizeType = String(raffleForm.prizeType || "mp").toLowerCase();
		const payload = {
			title: raffleForm.title.trim(),
			description: raffleForm.description.trim(),
			prizeType,
			prizeValue: prizeType === "mp" ? Number(raffleForm.prizeValue) || 0 : raffleForm.prizeValue.trim(),
			ticketPrice: Math.max(1, Number(raffleForm.ticketPrice) || 1),
			maxTicketsPerUser: raffleForm.maxTicketsPerUser === "" ? null : Math.max(1, Number(raffleForm.maxTicketsPerUser) || 1),
			endsAt: raffleForm.endsAt ? new Date(raffleForm.endsAt).getTime() : null,
		};
		try {
			await api("POST", "/api/admin/shop/raffles", payload);
			setBanner({ type: "ok", text: `Created raffle "${payload.title}".` });
			setRaffleForm(null);
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to create raffle." });
		}
	}

	async function handleDrawRaffle(raffle) {
		setBanner(null);
		try {
			const res = await api("POST", `/api/admin/shop/raffles/${encodeURIComponent(raffle.id)}/draw`);
			setBanner({
				type: "ok",
				text: res.winner ? `Winner drawn for "${raffle.title}": ${res.winner}!` : "Raffle drawn.",
			});
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to draw winner." });
		}
	}

	async function handleDeleteRaffle(raffle) {
		setBanner(null);
		try {
			await api("DELETE", `/api/admin/shop/raffles/${encodeURIComponent(raffle.id)}`);
			setBanner({ type: "ok", text: `Deleted raffle "${raffle.title}".` });
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to delete raffle." });
		}
	}

	async function handleAdjustPoints(e) {
		e.preventDefault();
		if (!pointsTarget) return;
		const delta = Number(pointsDelta);
		if (!Number.isFinite(delta) || delta === 0) {
			setBanner({ type: "err", text: "Enter a non-zero MathPoints amount." });
			return;
		}
		setBanner(null);
		try {
			await api("POST", "/api/admin/shop/points", {
				username: pointsTarget.username,
				delta,
				reason: pointsReason.trim() || "Admin adjustment",
			});
			setBanner({
				type: "ok",
				text: `${delta > 0 ? "+" : ""}${delta} MP applied to ${pointsTarget.username}.`,
			});
			setPointsTarget(null);
			setPointsDelta("");
			setPointsReason("");
			await loadAll();
		} catch (err) {
			setBanner({ type: "err", text: err.message || "Failed to adjust MathPoints." });
		}
	}

	return (
		<div className="sa-root">
			<header className="sa-header">
				<h1 className="sa-title">Shop Admin</h1>
				<button type="button" className="sa-btn sa-btn--secondary" onClick={loadAll} disabled={loading}>
					{loading ? "Loading..." : "Refresh"}
				</button>
			</header>

			<nav className="sa-tabs" role="tablist">
				{TABS.map((t) => (
					<button
						key={t.id}
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						className={"sa-tab" + (tab === t.id ? " active" : "")}
						onClick={() => setTab(t.id)}
					>
						{t.label}
					</button>
				))}
			</nav>

			<main className="sa-body">
				{banner && (
					<div className={"sa-banner sa-banner--" + banner.type} role="status">
						<span>{banner.text}</span>
						<button type="button" className="sa-btn sa-btn--secondary" style={{ padding: "2px 8px" }} onClick={() => setBanner(null)}>
							&times;
						</button>
					</div>
				)}

				{tab === "orders" && (
					<div>
						<div className="sa-toolbar">
							<div className="sa-filter-row">
								{["pending", "delivered", "refunded", "all"].map((f) => (
									<button
										key={f}
										type="button"
										className={"sa-chip" + (orderFilter === f ? " active" : "")}
										onClick={() => setOrderFilter(f)}
									>
										{f.charAt(0).toUpperCase() + f.slice(1)}
									</button>
								))}
							</div>
						</div>

						{filteredOrders.length === 0 ? (
							<div className="sa-empty">No {orderFilter === "all" ? "" : orderFilter + " "}orders found.</div>
						) : (
							<div className="sa-list">
								{filteredOrders.map((o) => {
									const st = String(o.status || "pending").toLowerCase();
									return (
										<div key={o.id} className="sa-row-card">
											<div className="sa-row-main">
												<div className="sa-row-title">
													{o.itemName || o.name} &mdash; <span style={{ color: "var(--os-accent)" }}>{o.username}</span>
												</div>
												<div className="sa-row-sub">
													{Number(o.price || 0)} MP &middot; {timeAgo(o.createdAt)}
												</div>
												{o.deliveryNote && (
													<div className="sa-row-sub" style={{ color: "var(--os-text)", marginTop: 4 }}>
														Delivery note: <strong>{o.deliveryNote}</strong>
													</div>
												)}
											</div>
											<div className="sa-row-actions">
												<span className={"sa-status " + st}>{o.status || "Pending"}</span>
												{st === "pending" && (
													<>
														<button
															type="button"
															className="sa-btn sa-btn--success"
															onClick={() => handleOrderAction(o.id, "deliver")}
														>
															Mark Delivered
														</button>
														<button
															type="button"
															className="sa-btn sa-btn--danger"
															onClick={() => handleOrderAction(o.id, "refund")}
														>
															Refund
														</button>
													</>
												)}
											</div>
										</div>
									);
								})}
							</div>
						)}
					</div>
				)}

				{tab === "catalog" && (
					<div>
						<div className="sa-toolbar">
							<span style={{ color: "var(--os-text-muted)" }}>{items.length} catalog item{items.length === 1 ? "" : "s"}</span>
							<button
								type="button"
								className="sa-btn"
								onClick={() => setItemForm({ ...EMPTY_ITEM })}
							>
								+ Add Item
							</button>
						</div>

						{itemForm && (
							<form className="sa-card" onSubmit={handleSaveItem}>
								<h3 style={{ margin: "0 0 12px", fontSize: 14 }}>{itemForm.id ? "Edit Item" : "New IRL Item"}</h3>
								<div className="sa-form-grid">
									<div className="sa-field">
										<label className="sa-label">Name</label>
										<input
											required
											className="sa-input"
											value={itemForm.name}
											onChange={(e) => setItemForm((p) => ({ ...p, name: e.target.value }))}
											placeholder="e.g. Powerade"
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Category</label>
										<input
											className="sa-input"
											value={itemForm.category}
											onChange={(e) => setItemForm((p) => ({ ...p, category: e.target.value }))}
											placeholder="Snacks, Drinks, Merch..."
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Price (MP)</label>
										<input
											type="number"
											min={0}
											required
											className="sa-input"
											value={itemForm.price}
											onChange={(e) => setItemForm((p) => ({ ...p, price: e.target.value }))}
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Stock</label>
										<div style={{ display: "flex", gap: 8, alignItems: "center" }}>
											<input
												type="number"
												min={0}
												className="sa-input"
												style={{ flex: 1 }}
												disabled={itemForm.unlimited}
												value={itemForm.unlimited ? "" : itemForm.stock}
												onChange={(e) => setItemForm((p) => ({ ...p, stock: e.target.value }))}
											/>
											<label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
												<input
													type="checkbox"
													checked={itemForm.unlimited}
													onChange={(e) => setItemForm((p) => ({ ...p, unlimited: e.target.checked }))}
												/>
												Unlimited
											</label>
										</div>
									</div>
									<div className="sa-field">
										<label className="sa-label">Max Per User (optional)</label>
										<input
											type="number"
											min={1}
											className="sa-input"
											value={itemForm.maxPerUser}
											onChange={(e) => setItemForm((p) => ({ ...p, maxPerUser: e.target.value }))}
											placeholder="No limit"
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Cooldown Hours (optional)</label>
										<input
											type="number"
											min={0}
											className="sa-input"
											value={itemForm.cooldownHours}
											onChange={(e) => setItemForm((p) => ({ ...p, cooldownHours: e.target.value }))}
											placeholder="0"
										/>
									</div>
								</div>
								<div className="sa-field" style={{ marginBottom: 12 }}>
									<label className="sa-label">Description</label>
									<input
										className="sa-input"
										value={itemForm.description}
										onChange={(e) => setItemForm((p) => ({ ...p, description: e.target.value }))}
										placeholder="Short description..."
									/>
								</div>
								<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
									<label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
										<input
											type="checkbox"
											checked={itemForm.active}
											onChange={(e) => setItemForm((p) => ({ ...p, active: e.target.checked }))}
										/>
										Active in Store
									</label>
									<div className="sa-row-actions">
										<button type="button" className="sa-btn sa-btn--secondary" onClick={() => setItemForm(null)}>
											Cancel
										</button>
										<button type="submit" className="sa-btn">
											Save Item
										</button>
									</div>
								</div>
							</form>
						)}

						{items.length === 0 ? (
							<div className="sa-empty">No catalog items yet. Click "+ Add Item" to create one.</div>
						) : (
							<div className="sa-list">
								{items.map((item) => (
									<div key={item.id} className="sa-row-card">
										<div className="sa-row-main">
											<div className="sa-row-title">
												{item.name} &middot; <span style={{ color: "var(--os-accent)" }}>{item.price} MP</span>
											</div>
											<div className="sa-row-sub">
												{item.category || "General"} &middot;{" "}
												{item.stock === null || item.stock === undefined ? "Unlimited stock" : `Stock: ${item.stock}`}
												{item.maxPerUser ? ` · Max ${item.maxPerUser}/user` : ""}
												{item.cooldownHours ? ` · ${item.cooldownHours}h cooldown` : ""}
												{item.active === false ? " · Hidden" : ""}
											</div>
										</div>
										<div className="sa-row-actions">
											<button
												type="button"
												className="sa-btn sa-btn--secondary"
												onClick={() => handleToggleItemActive(item)}
											>
												{item.active === false ? "Enable" : "Disable"}
											</button>
											<button
												type="button"
												className="sa-btn sa-btn--secondary"
												onClick={() =>
													setItemForm({
														id: item.id,
														name: item.name || "",
														description: item.description || "",
														price: item.price ?? 0,
														unlimited: item.stock === null || item.stock === undefined,
														stock: item.stock ?? 0,
														maxPerUser: item.maxPerUser ?? "",
														cooldownHours: item.cooldownHours ?? "",
														category: item.category || "General",
														active: item.active !== false,
													})
												}
											>
												Edit
											</button>
											<button
												type="button"
												className="sa-btn sa-btn--danger"
												onClick={() => handleDeleteItem(item)}
											>
												Delete
											</button>
										</div>
									</div>
								))}
							</div>
						)}
					</div>
				)}

				{tab === "raffles" && (
					<div>
						<div className="sa-toolbar">
							<span style={{ color: "var(--os-text-muted)" }}>{raffles.length} raffle{raffles.length === 1 ? "" : "s"}</span>
							<button
								type="button"
								className="sa-btn"
								onClick={() => setRaffleForm({ ...EMPTY_RAFFLE })}
							>
								+ Create Raffle
							</button>
						</div>

						{raffleForm && (
							<form className="sa-card" onSubmit={handleCreateRaffle}>
								<h3 style={{ margin: "0 0 12px", fontSize: 14 }}>New Raffle</h3>
								<div className="sa-form-grid">
									<div className="sa-field">
										<label className="sa-label">Title</label>
										<input
											required
											className="sa-input"
											value={raffleForm.title}
											onChange={(e) => setRaffleForm((p) => ({ ...p, title: e.target.value }))}
											placeholder="Friday Jackpot"
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Prize Type</label>
										<select
											className="sa-select"
											value={raffleForm.prizeType}
											onChange={(e) => setRaffleForm((p) => ({ ...p, prizeType: e.target.value }))}
										>
											<option value="MP">MathPoints (MP)</option>
											<option value="IRL">IRL Item</option>
										</select>
									</div>
									<div className="sa-field">
										<label className="sa-label">{raffleForm.prizeType === "MP" ? "MP Amount" : "IRL Prize Name"}</label>
										<input
											required
											className="sa-input"
											value={raffleForm.prizeValue}
											onChange={(e) => setRaffleForm((p) => ({ ...p, prizeValue: e.target.value }))}
											placeholder={raffleForm.prizeType === "MP" ? "500" : "Free Gatorade"}
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Ticket Price (MP)</label>
										<input
											type="number"
											min={1}
											required
											className="sa-input"
											value={raffleForm.ticketPrice}
											onChange={(e) => setRaffleForm((p) => ({ ...p, ticketPrice: e.target.value }))}
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Max Tickets / User (optional)</label>
										<input
											type="number"
											min={1}
											className="sa-input"
											value={raffleForm.maxTicketsPerUser}
											onChange={(e) => setRaffleForm((p) => ({ ...p, maxTicketsPerUser: e.target.value }))}
											placeholder="Unlimited"
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Auto-Draw End Time (optional)</label>
										<input
											type="datetime-local"
											className="sa-input"
											value={raffleForm.endsAt}
											onChange={(e) => setRaffleForm((p) => ({ ...p, endsAt: e.target.value }))}
										/>
									</div>
								</div>
								<div className="sa-field" style={{ marginBottom: 12 }}>
									<label className="sa-label">Description</label>
									<input
										className="sa-input"
										value={raffleForm.description}
										onChange={(e) => setRaffleForm((p) => ({ ...p, description: e.target.value }))}
										placeholder="Optional details..."
									/>
								</div>
								<div className="sa-row-actions" style={{ justifyContent: "flex-end" }}>
									<button type="button" className="sa-btn sa-btn--secondary" onClick={() => setRaffleForm(null)}>
										Cancel
									</button>
									<button type="submit" className="sa-btn">Create Raffle</button>
								</div>
							</form>
						)}

						{raffles.length === 0 ? (
							<div className="sa-empty">No raffles created yet.</div>
						) : (
							<div className="sa-list">
								{raffles.map((r) => {
									const isEnded = r.status === "ended" || r.status === "drawn" || Boolean(r.winner);
									return (
										<div key={r.id} className="sa-row-card">
											<div className="sa-row-main">
												<div className="sa-row-title">
													{r.title} &middot;{" "}
													<span style={{ color: "#c58af9" }}>
														{String(r.prizeType || "").toLowerCase() === "mp" ? `${r.prizeValue} MP` : `IRL: ${r.prizeValue}`}
													</span>
												</div>
												<div className="sa-row-sub">
													Ticket: {r.ticketPrice} MP &middot; Total tickets: {r.totalTickets || 0}
													{r.winner ? ` · Winner: ${r.winner}` : ""}
												</div>
											</div>
											<div className="sa-row-actions">
												{!isEnded && (
													<button
														type="button"
														className="sa-btn sa-btn--success"
														onClick={() => handleDrawRaffle(r)}
													>
														Draw Winner
													</button>
												)}
												<button
													type="button"
													className="sa-btn sa-btn--danger"
													onClick={() => handleDeleteRaffle(r)}
												>
													Delete
												</button>
											</div>
										</div>
									);
								})}
							</div>
						)}
					</div>
				)}

				{tab === "users" && (
					<div>
						<div className="sa-toolbar">
							<input
								type="search"
								className="sa-input"
								style={{ minWidth: 240 }}
								placeholder="Search users by username..."
								value={userSearch}
								onChange={(e) => setUserSearch(e.target.value)}
							/>
						</div>

						{pointsTarget && (
							<form className="sa-card" onSubmit={handleAdjustPoints}>
								<h3 style={{ margin: "0 0 10px", fontSize: 14 }}>
									Adjust MathPoints for <span style={{ color: "var(--os-accent)" }}>{pointsTarget.username}</span>
								</h3>
								<div className="sa-form-grid">
									<div className="sa-field">
										<label className="sa-label">Amount (negative to subtract)</label>
										<input
											type="number"
											required
											className="sa-input"
											value={pointsDelta}
											onChange={(e) => setPointsDelta(e.target.value)}
											placeholder="e.g. 50 or -25"
										/>
									</div>
									<div className="sa-field">
										<label className="sa-label">Reason</label>
										<input
											className="sa-input"
											value={pointsReason}
											onChange={(e) => setPointsReason(e.target.value)}
											placeholder="Bonus, correction, event..."
										/>
									</div>
								</div>
								<div className="sa-row-actions" style={{ justifyContent: "flex-end" }}>
									<button type="button" className="sa-btn sa-btn--secondary" onClick={() => setPointsTarget(null)}>
										Cancel
									</button>
									<button type="submit" className="sa-btn">Apply Adjustment</button>
								</div>
							</form>
						)}

						{filteredUsers.length === 0 ? (
							<div className="sa-empty">No matching users.</div>
						) : (
							<div className="sa-list">
								{filteredUsers.map((u) => (
									<div key={u.username} className="sa-row-card">
										<div className="sa-row-main">
											<div className="sa-row-title">{u.username}</div>
											<div className="sa-row-sub">
												Balance: <strong>{Number(u.balance ?? u.mathPoints ?? 0).toLocaleString()} MP</strong> &middot;
												Streak: <strong>Day {Number(u.streak ?? 0)}</strong>
											</div>
										</div>
										<div className="sa-row-actions">
											<button
												type="button"
												className="sa-btn sa-btn--secondary"
												onClick={() => {
													setPointsTarget(u);
													setPointsDelta("");
													setPointsReason("");
												}}
											>
												Adjust Points
											</button>
										</div>
									</div>
								))}
							</div>
						)}
					</div>
				)}
			</main>
		</div>
	);
}
