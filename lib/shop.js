import crypto from "node:crypto";

export const STREAK_REWARDS = [4, 10, 15, 20, 30, 40, 50, 65, 80, 100];
export const STREAK_RESET_MS = 48 * 60 * 60 * 1000;
export const WHEEL_COOLDOWN_MS = 8 * 60 * 60 * 1000;

export const WHEEL_SLICES = [
	{ id: "4mp", label: "4 MP", type: "mp", value: 4, weight: 24 },
	{ id: "10mp", label: "10 MP", type: "mp", value: 10, weight: 22 },
	{ id: "15mp", label: "15 MP", type: "mp", value: 15, weight: 18 },
	{ id: "25mp", label: "25 MP", type: "mp", value: 25, weight: 13 },
	{ id: "40mp", label: "40 MP", type: "mp", value: 40, weight: 9 },
	{ id: "60mp", label: "60 MP", type: "mp", value: 60, weight: 5 },
	{ id: "150mp", label: "150 MP!", type: "mp", value: 150, weight: 2 },
	{ id: "freespin", label: "+1 Free Spin", type: "freespin", value: 1, weight: 7 },
];

export function streakRewardForDay(day) {
	const idx = Math.min(Math.max(1, Number(day) || 1) - 1, STREAK_REWARDS.length - 1);
	return STREAK_REWARDS[idx];
}

export function utcDayKey(ms) {
	return new Date(ms).toISOString().slice(0, 10);
}

export function ensureShopDb(db) {
	if (!db.shop || typeof db.shop !== "object") {
		db.shop = { items: [], orders: [], raffles: [], ledger: [] };
	}
	if (!Array.isArray(db.shop.items)) db.shop.items = [];
	if (!Array.isArray(db.shop.orders)) db.shop.orders = [];
	if (!Array.isArray(db.shop.raffles)) db.shop.raffles = [];
	if (!Array.isArray(db.shop.ledger)) db.shop.ledger = [];
	return db.shop;
}

export function ensureUserShopFields(user) {
	if (!user || typeof user !== "object") return user;
	if (typeof user.mathPoints !== "number" || !Number.isFinite(user.mathPoints)) user.mathPoints = 0;
	if (typeof user.streak !== "number" || !Number.isFinite(user.streak)) user.streak = 0;
	if (user.lastStreakClaimAt === undefined) user.lastStreakClaimAt = null;
	if (user.lastWheelSpinAt === undefined) user.lastWheelSpinAt = null;
	if (typeof user.freeWheelSpins !== "number" || !Number.isFinite(user.freeWheelSpins)) user.freeWheelSpins = 0;
	if (!user.gameSaves || typeof user.gameSaves !== "object") user.gameSaves = {};
	return user;
}

export function pickWeightedSlice(random = Math.random) {
	const total = WHEEL_SLICES.reduce((acc, s) => acc + s.weight, 0);
	let roll = random() * total;
	for (let i = 0; i < WHEEL_SLICES.length; i++) {
		roll -= WHEEL_SLICES[i].weight;
		if (roll < 0) return { sliceIndex: i, slice: WHEEL_SLICES[i] };
	}
	return { sliceIndex: WHEEL_SLICES.length - 1, slice: WHEEL_SLICES[WHEEL_SLICES.length - 1] };
}

export function claimDailyStreak(user, nowMs = Date.now()) {
	ensureUserShopFields(user);
	if (user.lastStreakClaimAt !== null && utcDayKey(user.lastStreakClaimAt) === utcDayKey(nowMs)) {
		return {
			claimed: false,
			amount: 0,
			streak: user.streak,
			mathPoints: user.mathPoints,
			nextAmount: streakRewardForDay(user.streak + 1),
		};
	}

	const reset = user.lastStreakClaimAt === null || (nowMs - user.lastStreakClaimAt > STREAK_RESET_MS);
	const newStreak = reset ? 1 : user.streak + 1;
	const amount = streakRewardForDay(newStreak);
	user.streak = newStreak;
	user.lastStreakClaimAt = nowMs;
	user.mathPoints += amount;

	return {
		claimed: true,
		amount,
		streak: user.streak,
		mathPoints: user.mathPoints,
		nextAmount: streakRewardForDay(user.streak + 1),
	};
}

export function createShop({ getDb, saveDb, now = () => Date.now(), random = Math.random }) {
	function addLedger(shop, { username, type, delta, balanceAfter, reason, by = null }) {
		shop.ledger.unshift({
			id: crypto.randomBytes(8).toString("hex"),
			username,
			type,
			delta,
			balanceAfter,
			reason: String(reason || "").slice(0, 200),
			by,
			createdAt: now(),
		});
		if (shop.ledger.length > 5000) shop.ledger.length = 5000;
	}

	function nextFreeSpinTimestamp(user, nowMs) {
		if (!user.lastWheelSpinAt) return null;
		const readyAt = user.lastWheelSpinAt + WHEEL_COOLDOWN_MS;
		return readyAt > nowMs ? readyAt : null;
	}

	function drawRaffleInternal(raffle, db, nowMs) {
		const shop = ensureShopDb(db);
		if (!Array.isArray(raffle.tickets) || raffle.tickets.length === 0) {
			raffle.status = "closed";
			raffle.winner = null;
			raffle.drawnAt = nowMs;
			return null;
		}
		const idx = Math.min(raffle.tickets.length - 1, Math.floor(random() * raffle.tickets.length));
		const winner = raffle.tickets[idx];
		raffle.status = "drawn";
		raffle.winner = winner;
		raffle.drawnAt = nowMs;

		const winnerUser = db.users?.[winner];
		if (raffle.prizeType === "mp") {
			const prizeMp = Number(raffle.prizeValue || 0);
			if (winnerUser && prizeMp > 0) {
				ensureUserShopFields(winnerUser);
				winnerUser.mathPoints += prizeMp;
				addLedger(shop, {
					username: winner,
					type: "raffle-win",
					delta: prizeMp,
					balanceAfter: winnerUser.mathPoints,
					reason: `Won raffle: ${raffle.title}`,
				});
			}
		} else if (raffle.prizeType === "irl") {
			shop.orders.unshift({
				id: crypto.randomBytes(8).toString("hex"),
				itemId: null,
				itemName: raffle.prizeValue ? `${raffle.title} (${raffle.prizeValue})` : raffle.title,
				price: 0,
				username: winner,
				note: "Raffle prize",
				status: "pending",
				raffleId: raffle.id,
				createdAt: nowMs,
			});
		}
		return winner;
	}

	function autoDrawExpiredRaffles() {
		const db = getDb();
		const shop = ensureShopDb(db);
		const nowMs = now();
		let changed = false;
		for (const raffle of shop.raffles) {
			if (raffle.status === "open" && raffle.endsAt && raffle.endsAt <= nowMs) {
				drawRaffleInternal(raffle, db, nowMs);
				changed = true;
			}
		}
		if (changed) saveDb();
		return changed;
	}

	function dailyClaim(username) {
		const db = getDb();
		const user = db.users?.[username];
		if (!user) throw new Error("User not found.");
		const shop = ensureShopDb(db);
		const nowMs = now();
		const result = claimDailyStreak(user, nowMs);
		if (result.claimed) {
			addLedger(shop, {
				username,
				type: "daily-streak",
				delta: result.amount,
				balanceAfter: user.mathPoints,
				reason: `Daily streak Day ${result.streak}`,
			});
			saveDb();
		}
		return result;
	}

	function wheelSpin(username) {
		const db = getDb();
		const user = db.users?.[username];
		if (!user) throw new Error("User not found.");
		ensureUserShopFields(user);
		const shop = ensureShopDb(db);
		const nowMs = now();

		const timerReady = user.lastWheelSpinAt === null || (nowMs - user.lastWheelSpinAt >= WHEEL_COOLDOWN_MS);
		if (timerReady) {
			user.lastWheelSpinAt = nowMs;
		} else if (user.freeWheelSpins > 0) {
			user.freeWheelSpins -= 1;
		} else {
			const nextFreeSpinAt = user.lastWheelSpinAt + WHEEL_COOLDOWN_MS;
			const err = new Error("Lucky Wheel is on cooldown.");
			err.statusCode = 429;
			err.nextFreeSpinAt = nextFreeSpinAt;
			throw err;
		}

		const { sliceIndex, slice } = pickWeightedSlice(random);
		if (slice.type === "mp") {
			user.mathPoints += slice.value;
			addLedger(shop, {
				username,
				type: "wheel-spin",
				delta: slice.value,
				balanceAfter: user.mathPoints,
				reason: `Lucky Wheel: ${slice.label}`,
			});
		} else if (slice.type === "freespin") {
			user.freeWheelSpins += slice.value;
			addLedger(shop, {
				username,
				type: "wheel-spin",
				delta: 0,
				balanceAfter: user.mathPoints,
				reason: `Lucky Wheel: ${slice.label}`,
			});
		}

		saveDb();
		return {
			sliceIndex,
			slice,
			mathPoints: user.mathPoints,
			freeWheelSpins: user.freeWheelSpins,
			nextFreeSpinAt: nextFreeSpinTimestamp(user, nowMs),
		};
	}

	function formatRaffleForUser(r, username) {
		const tickets = Array.isArray(r.tickets) ? r.tickets : [];
		return {
			id: r.id,
			title: r.title,
			description: r.description,
			prizeType: r.prizeType,
			prizeValue: r.prizeValue,
			ticketPrice: r.ticketPrice,
			maxTicketsPerUser: r.maxTicketsPerUser,
			endsAt: r.endsAt,
			status: r.status,
			winner: r.winner || null,
			drawnAt: r.drawnAt || null,
			createdAt: r.createdAt,
			totalTickets: tickets.length,
			myTickets: tickets.filter((t) => t === username).length,
		};
	}

	function getState(username) {
		autoDrawExpiredRaffles();
		const db = getDb();
		const user = db.users?.[username];
		if (!user) throw new Error("User not found.");
		ensureUserShopFields(user);
		const shop = ensureShopDb(db);
		const nowMs = now();

		const resetPending = user.lastStreakClaimAt === null || (nowMs - user.lastStreakClaimAt > STREAK_RESET_MS);
		const nextStreakAmount = resetPending ? streakRewardForDay(1) : streakRewardForDay(user.streak + 1);

		return {
			mathPoints: user.mathPoints,
			streak: user.streak,
			lastStreakClaimAt: user.lastStreakClaimAt,
			nextStreakAmount,
			freeWheelSpins: user.freeWheelSpins,
			nextFreeSpinAt: nextFreeSpinTimestamp(user, nowMs),
			items: shop.items.filter((i) => i.active !== false),
			myOrders: shop.orders.filter((o) => o.username === username).sort((a, b) => b.createdAt - a.createdAt),
			raffles: shop.raffles.map((r) => formatRaffleForUser(r, username)).sort((a, b) => b.createdAt - a.createdAt),
			myLedger: shop.ledger.filter((l) => l.username === username).slice(0, 50),
		};
	}

	function buyItem(username, { itemId, note = "" }) {
		const db = getDb();
		const user = db.users?.[username];
		if (!user) throw new Error("User not found.");
		ensureUserShopFields(user);
		const shop = ensureShopDb(db);
		const nowMs = now();

		const item = shop.items.find((i) => i.id === itemId && i.active !== false);
		if (!item) {
			const err = new Error("Item not found.");
			err.statusCode = 404;
			throw err;
		}
		if (item.stock !== null && item.stock !== undefined && item.stock <= 0) {
			const err = new Error("Item is out of stock.");
			err.statusCode = 400;
			throw err;
		}

		const userItemOrders = shop.orders.filter(
			(o) => o.itemId === item.id && o.username === username && o.status !== "refunded"
		);
		if (item.maxPerUser !== null && item.maxPerUser !== undefined && userItemOrders.length >= item.maxPerUser) {
			const err = new Error(`Purchase limit reached (max ${item.maxPerUser} per user).`);
			err.statusCode = 400;
			throw err;
		}
		if (item.cooldownHours !== null && item.cooldownHours !== undefined && item.cooldownHours > 0 && userItemOrders.length > 0) {
			const latest = Math.max(...userItemOrders.map((o) => o.createdAt));
			const cooldownMs = item.cooldownHours * 60 * 60 * 1000;
			if (nowMs - latest < cooldownMs) {
				const err = new Error("Item purchase is on cooldown.");
				err.statusCode = 429;
				throw err;
			}
		}

		const price = Number(item.price || 0);
		if (user.mathPoints < price) {
			const err = new Error("Not enough MathPoints.");
			err.statusCode = 400;
			throw err;
		}

		user.mathPoints -= price;
		if (item.stock !== null && item.stock !== undefined) {
			item.stock -= 1;
		}

		const order = {
			id: crypto.randomBytes(8).toString("hex"),
			itemId: item.id,
			itemName: item.name,
			price,
			username,
			note: typeof note === "string" ? note.trim().slice(0, 300) : "",
			status: "pending",
			createdAt: nowMs,
		};
		shop.orders.unshift(order);
		addLedger(shop, {
			username,
			type: "shop-buy",
			delta: -price,
			balanceAfter: user.mathPoints,
			reason: `Purchased: ${item.name}`,
		});
		saveDb();
		return { ok: true, order, mathPoints: user.mathPoints };
	}

	function enterRaffle(username, { raffleId, tickets }) {
		autoDrawExpiredRaffles();
		const db = getDb();
		const user = db.users?.[username];
		if (!user) throw new Error("User not found.");
		ensureUserShopFields(user);
		const shop = ensureShopDb(db);

		const count = Math.floor(Number(tickets));
		if (!Number.isFinite(count) || count < 1 || count > 1000) {
			const err = new Error("Ticket count must be at least 1.");
			err.statusCode = 400;
			throw err;
		}

		const raffle = shop.raffles.find((r) => r.id === raffleId);
		if (!raffle) {
			const err = new Error("Raffle not found.");
			err.statusCode = 404;
			throw err;
		}
		if (raffle.status !== "open") {
			const err = new Error("Raffle is closed.");
			err.statusCode = 400;
			throw err;
		}

		const existing = raffle.tickets.filter((t) => t === username).length;
		if (raffle.maxTicketsPerUser !== null && raffle.maxTicketsPerUser !== undefined && existing + count > raffle.maxTicketsPerUser) {
			const err = new Error(`Max ${raffle.maxTicketsPerUser} tickets per user.`);
			err.statusCode = 400;
			throw err;
		}

		const cost = count * Number(raffle.ticketPrice || 0);
		if (user.mathPoints < cost) {
			const err = new Error("Not enough MathPoints.");
			err.statusCode = 400;
			throw err;
		}

		user.mathPoints -= cost;
		for (let i = 0; i < count; i++) {
			raffle.tickets.push(username);
		}
		addLedger(shop, {
			username,
			type: "raffle-enter",
			delta: -cost,
			balanceAfter: user.mathPoints,
			reason: `Raffle entry (${count}x): ${raffle.title}`,
		});
		saveDb();
		return {
			ok: true,
			mathPoints: user.mathPoints,
			myTickets: existing + count,
			totalTickets: raffle.tickets.length,
		};
	}

	function adminGetShop() {
		autoDrawExpiredRaffles();
		const db = getDb();
		const shop = ensureShopDb(db);
		return {
			items: shop.items,
			orders: [...shop.orders].sort((a, b) => b.createdAt - a.createdAt),
			raffles: shop.raffles.map((r) => ({
				...r,
				totalTickets: Array.isArray(r.tickets) ? r.tickets.length : 0,
			})).sort((a, b) => b.createdAt - a.createdAt),
			users: Object.entries(db.users || {}).map(([username, u]) => ({
				username,
				mathPoints: Number(u.mathPoints || 0),
				streak: Number(u.streak || 0),
			})),
		};
	}

	function adminUpsertItem(payload) {
		const db = getDb();
		const shop = ensureShopDb(db);
		const name = typeof payload?.name === "string" ? payload.name.trim().slice(0, 120) : "";
		if (!name) {
			const err = new Error("Item name is required.");
			err.statusCode = 400;
			throw err;
		}
		const price = Number(payload?.price);
		if (!Number.isFinite(price) || price < 0) {
			const err = new Error("Item price must be a non-negative number.");
			err.statusCode = 400;
			throw err;
		}

		const parseNullableNum = (v) => {
			if (v === null || v === undefined || v === "") return null;
			const n = Number(v);
			return Number.isFinite(n) && n >= 0 ? n : null;
		};

		const stock = parseNullableNum(payload?.stock);
		const maxPerUser = parseNullableNum(payload?.maxPerUser);
		const cooldownHours = parseNullableNum(payload?.cooldownHours);
		const description = typeof payload?.description === "string" ? payload.description.trim().slice(0, 500) : "";
		const category = typeof payload?.category === "string" ? payload.category.trim().slice(0, 60) : "general";
		const imageUrl = typeof payload?.imageUrl === "string" ? payload.imageUrl.trim().slice(0, 400) : "";
		const active = payload?.active !== false;

		let item = payload?.id ? shop.items.find((i) => i.id === payload.id) : null;
		if (item) {
			item.name = name;
			item.description = description;
			item.price = price;
			item.stock = stock;
			item.maxPerUser = maxPerUser;
			item.cooldownHours = cooldownHours;
			item.category = category;
			item.imageUrl = imageUrl;
			item.active = active;
			item.updatedAt = now();
		} else {
			item = {
				id: crypto.randomBytes(8).toString("hex"),
				name,
				description,
				price,
				stock,
				maxPerUser,
				cooldownHours,
				category,
				imageUrl,
				active,
				createdAt: now(),
			};
			shop.items.unshift(item);
		}
		saveDb();
		return { ok: true, item };
	}

	function adminDeleteItem(id) {
		const db = getDb();
		const shop = ensureShopDb(db);
		const idx = shop.items.findIndex((i) => i.id === id);
		if (idx < 0) {
			const err = new Error("Item not found.");
			err.statusCode = 404;
			throw err;
		}
		shop.items.splice(idx, 1);
		saveDb();
		return { ok: true };
	}

	function adminResolveOrder(id, { action, adminNote = "" }, actor = null) {
		const db = getDb();
		const shop = ensureShopDb(db);
		const order = shop.orders.find((o) => o.id === id);
		if (!order) {
			const err = new Error("Order not found.");
			err.statusCode = 404;
			throw err;
		}
		if (order.status !== "pending") {
			const err = new Error(`Order is already ${order.status}.`);
			err.statusCode = 400;
			throw err;
		}
		if (action !== "deliver" && action !== "refund") {
			const err = new Error("Action must be 'deliver' or 'refund'.");
			err.statusCode = 400;
			throw err;
		}

		const nowMs = now();
		order.adminNote = typeof adminNote === "string" ? adminNote.trim().slice(0, 300) : "";
		order.resolvedAt = nowMs;
		order.resolvedBy = actor;

		if (action === "deliver") {
			order.status = "delivered";
		} else {
			order.status = "refunded";
			const buyer = db.users?.[order.username];
			if (buyer && order.price > 0) {
				ensureUserShopFields(buyer);
				buyer.mathPoints += order.price;
				addLedger(shop, {
					username: order.username,
					type: "order-refund",
					delta: order.price,
					balanceAfter: buyer.mathPoints,
					reason: `Refunded: ${order.itemName}`,
					by: actor,
				});
			}
			if (order.itemId) {
				const item = shop.items.find((i) => i.id === order.itemId);
				if (item && item.stock !== null && item.stock !== undefined) {
					item.stock += 1;
				}
			}
		}
		saveDb();
		return { ok: true, order };
	}

	function adminCreateRaffle(payload) {
		const db = getDb();
		const shop = ensureShopDb(db);
		const title = typeof payload?.title === "string" ? payload.title.trim().slice(0, 120) : "";
		if (!title) {
			const err = new Error("Raffle title is required.");
			err.statusCode = 400;
			throw err;
		}
		const prizeType = payload?.prizeType === "irl" ? "irl" : "mp";
		const ticketPrice = Number(payload?.ticketPrice ?? 0);
		if (!Number.isFinite(ticketPrice) || ticketPrice < 0) {
			const err = new Error("Ticket price must be a non-negative number.");
			err.statusCode = 400;
			throw err;
		}
		const maxTicketsPerUser = payload?.maxTicketsPerUser !== null && payload?.maxTicketsPerUser !== undefined && payload?.maxTicketsPerUser !== ""
			? Math.max(1, Math.floor(Number(payload.maxTicketsPerUser)))
			: null;
		const endsAt = payload?.endsAt ? Number(payload.endsAt) : null;

		const raffle = {
			id: crypto.randomBytes(8).toString("hex"),
			title,
			description: typeof payload?.description === "string" ? payload.description.trim().slice(0, 500) : "",
			prizeType,
			prizeValue: prizeType === "mp" ? Number(payload?.prizeValue || 0) : String(payload?.prizeValue || "").trim().slice(0, 200),
			ticketPrice,
			maxTicketsPerUser: Number.isFinite(maxTicketsPerUser) ? maxTicketsPerUser : null,
			endsAt: Number.isFinite(endsAt) ? endsAt : null,
			status: "open",
			tickets: [],
			winner: null,
			drawnAt: null,
			createdAt: now(),
		};
		shop.raffles.unshift(raffle);
		saveDb();
		return { ok: true, raffle };
	}

	function adminDrawRaffle(id) {
		const db = getDb();
		const shop = ensureShopDb(db);
		const raffle = shop.raffles.find((r) => r.id === id);
		if (!raffle) {
			const err = new Error("Raffle not found.");
			err.statusCode = 404;
			throw err;
		}
		if (raffle.status !== "open") {
			const err = new Error("Raffle is already closed.");
			err.statusCode = 400;
			throw err;
		}
		if (!raffle.tickets || raffle.tickets.length === 0) {
			const err = new Error("Cannot draw a raffle with 0 tickets.");
			err.statusCode = 400;
			throw err;
		}
		const winner = drawRaffleInternal(raffle, db, now());
		saveDb();
		return { ok: true, raffle, winner };
	}

	function adminDeleteRaffle(id) {
		const db = getDb();
		const shop = ensureShopDb(db);
		const idx = shop.raffles.findIndex((r) => r.id === id);
		if (idx < 0) {
			const err = new Error("Raffle not found.");
			err.statusCode = 404;
			throw err;
		}
		shop.raffles.splice(idx, 1);
		saveDb();
		return { ok: true };
	}

	function adminAdjustPoints({ username, delta, reason = "" }, actor = null) {
		const db = getDb();
		const target = typeof username === "string" ? username.trim().toLowerCase() : "";
		const user = db.users?.[target];
		if (!user) {
			const err = new Error("User not found.");
			err.statusCode = 404;
			throw err;
		}
		const d = Number(delta);
		if (!Number.isFinite(d) || d === 0) {
			const err = new Error("Delta must be a non-zero number.");
			err.statusCode = 400;
			throw err;
		}
		ensureUserShopFields(user);
		const shop = ensureShopDb(db);
		user.mathPoints = Math.max(0, user.mathPoints + d);
		addLedger(shop, {
			username: target,
			type: "admin-adjust",
			delta: d,
			balanceAfter: user.mathPoints,
			reason: typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 200) : "Admin adjustment",
			by: actor,
		});
		saveDb();
		return { ok: true, username: target, mathPoints: user.mathPoints };
	}

	return {
		autoDrawExpiredRaffles,
		dailyClaim,
		wheelSpin,
		getState,
		buyItem,
		enterRaffle,
		adminGetShop,
		adminUpsertItem,
		adminDeleteItem,
		adminResolveOrder,
		adminCreateRaffle,
		adminDrawRaffle,
		adminDeleteRaffle,
		adminAdjustPoints,
	};
}
