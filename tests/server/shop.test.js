import test from "node:test";
import assert from "node:assert/strict";
import {
	STREAK_REWARDS,
	WHEEL_COOLDOWN_MS,
	WHEEL_SLICES,
	claimDailyStreak,
	createShop,
} from "../../lib/shop.js";

function makeHarness({ startMs = Date.UTC(2026, 0, 1, 12, 0, 0), random = () => 0 } = {}) {
	let nowMs = startMs;
	let saves = 0;
	const db = {
		users: {
			alice: { email: "alice" },
			bob: { email: "bob" },
		},
		shop: { items: [], orders: [], raffles: [], ledger: [] },
	};
	const shop = createShop({
		getDb: () => db,
		saveDb: () => { saves += 1; },
		now: () => nowMs,
		random: () => random(),
	});
	return {
		db,
		shop,
		getSaves: () => saves,
		advanceMs: (ms) => { nowMs += ms; },
		setNow: (ms) => { nowMs = ms; },
	};
}

test("daily streak escalates from Day 1 to Day 10+, blocks same-day reclaim, and resets after 48h", () => {
	const user = {};
	const dayMs = 24 * 60 * 60 * 1000;
	let t = Date.UTC(2026, 0, 1, 10, 0, 0);

	// Days 1..11 escalation
	const expected = [4, 10, 15, 20, 30, 40, 50, 65, 80, 100, 100];
	let totalMp = 0;
	for (let i = 0; i < expected.length; i++) {
		const res = claimDailyStreak(user, t);
		assert.equal(res.claimed, true);
		assert.equal(res.amount, expected[i]);
		assert.equal(res.streak, i + 1);
		totalMp += expected[i];
		assert.equal(res.mathPoints, totalMp);
		assert.equal(res.nextAmount, STREAK_REWARDS[Math.min(i + 1, STREAK_REWARDS.length - 1)]);

		// Same calendar day -> cannot claim again
		const sameDay = claimDailyStreak(user, t + 60 * 60 * 1000);
		assert.equal(sameDay.claimed, false);
		assert.equal(sameDay.amount, 0);
		assert.equal(sameDay.streak, i + 1);

		t += dayMs;
	}

	// Skip > 48h -> resets to Day 1 (4 MP)
	t += 49 * 60 * 60 * 1000;
	const afterGap = claimDailyStreak(user, t);
	assert.equal(afterGap.claimed, true);
	assert.equal(afterGap.streak, 1);
	assert.equal(afterGap.amount, 4);
	assert.equal(afterGap.nextAmount, 10);
});

test("lucky wheel enforces 8h cooldown and grants +1 Free Spin usable immediately", () => {
	// Weight sum is 100; last slice (freespin, weight 7) starts at 93/100 = 0.93
	let roll = 0.95;
	const h = makeHarness({ random: () => roll });

	// First spin uses 8h timer and lands on +1 Free Spin
	const s1 = h.shop.wheelSpin("alice");
	assert.equal(s1.slice.id, "freespin");
	assert.equal(s1.freeWheelSpins, 1);
	assert.ok(s1.nextFreeSpinAt > Date.UTC(2026, 0, 1, 12, 0, 0));

	// Second spin immediately consumes freeWheelSpins (lands on 4mp at roll=0.01)
	roll = 0.01;
	const s2 = h.shop.wheelSpin("alice");
	assert.equal(s2.slice.id, "4mp");
	assert.equal(s2.mathPoints, 4);
	assert.equal(s2.freeWheelSpins, 0);

	// Third spin within 8h with 0 freeWheelSpins throws cooldown error
	assert.throws(() => h.shop.wheelSpin("alice"), /cooldown/i);

	// Advance 8 hours -> can spin again
	h.advanceMs(WHEEL_COOLDOWN_MS);
	roll = 0.92; // 150mp slice (weights 0..93 -> 91..93 is 150mp)
	const s3 = h.shop.wheelSpin("alice");
	assert.equal(s3.slice.id, "150mp");
	assert.equal(s3.mathPoints, 154);
	assert.equal(WHEEL_SLICES.length, 8);
});

test("shop item catalog starts empty, handles buy/stock/limits, and admin deliver/refund", () => {
	const h = makeHarness();
	const initState = h.shop.getState("alice");
	assert.deepEqual(initState.items, []);

	// Give alice 100 MP
	h.shop.adminAdjustPoints({ username: "alice", delta: 100, reason: "test grant" }, "admin");
	assert.equal(h.db.users.alice.mathPoints, 100);

	// Create item with stock=2, maxPerUser=1, cooldownHours=24
	const { item } = h.shop.adminUpsertItem({
		name: "Sticker Pack",
		description: "Cool stickers",
		price: 40,
		stock: 2,
		maxPerUser: 1,
		cooldownHours: 24,
		category: "irl",
		active: true,
	});

	// Alice buys 1
	const buy1 = h.shop.buyItem("alice", { itemId: item.id, note: "Blue please" });
	assert.equal(buy1.mathPoints, 60);
	assert.equal(buy1.order.status, "pending");
	assert.equal(item.stock, 1);

	// Alice cannot buy a 2nd due to maxPerUser=1
	assert.throws(() => h.shop.buyItem("alice", { itemId: item.id }), /limit/i);

	// Admin refunds order -> restores 40 MP and stock back to 2
	const refunded = h.shop.adminResolveOrder(buy1.order.id, { action: "refund", adminNote: "Out of blue" }, "admin");
	assert.equal(refunded.order.status, "refunded");
	assert.equal(h.db.users.alice.mathPoints, 100);
	assert.equal(item.stock, 2);

	// Alice can buy again after refund, then admin delivers
	const buy2 = h.shop.buyItem("alice", { itemId: item.id, note: "Red please" });
	assert.equal(buy2.mathPoints, 60);
	assert.equal(item.stock, 1);
	const delivered = h.shop.adminResolveOrder(buy2.order.id, { action: "deliver", adminNote: "Handed in class" }, "admin");
	assert.equal(delivered.order.status, "delivered");
	assert.equal(h.db.users.alice.mathPoints, 60);
});

test("raffles handle ticket entry, maxTicketsPerUser, and MP + IRL prize draws", () => {
	const h = makeHarness({ random: () => 0 });
	h.shop.adminAdjustPoints({ username: "alice", delta: 100, reason: "seed" }, "admin");
	h.shop.adminAdjustPoints({ username: "bob", delta: 100, reason: "seed" }, "admin");

	// 1. MP Raffle with auto-draw on endsAt
	const { raffle: mpRaffle } = h.shop.adminCreateRaffle({
		title: "500 MP Jackpot",
		prizeType: "mp",
		prizeValue: 500,
		ticketPrice: 10,
		maxTicketsPerUser: 2,
		endsAt: Date.UTC(2026, 0, 1, 13, 0, 0),
	});
	const enterRes = h.shop.enterRaffle("alice", { raffleId: mpRaffle.id, tickets: 2 });
	assert.equal(enterRes.myTickets, 2);
	assert.equal(enterRes.mathPoints, 80);
	assert.throws(() => h.shop.enterRaffle("alice", { raffleId: mpRaffle.id, tickets: 1 }), /Max 2/i);

	// Advance past endsAt -> getState lazily auto-draws
	h.advanceMs(2 * 60 * 60 * 1000);
	const stateAfter = h.shop.getState("alice");
	const drawnMp = stateAfter.raffles.find((r) => r.id === mpRaffle.id);
	assert.equal(drawnMp.status, "drawn");
	assert.equal(drawnMp.winner, "alice");
	assert.equal(stateAfter.mathPoints, 580);

	// 2. IRL Raffle with manual draw -> creates pending fulfillment order for winner
	const { raffle: irlRaffle } = h.shop.adminCreateRaffle({
		title: "Free Hoodie",
		prizeType: "irl",
		prizeValue: "Size M",
		ticketPrice: 25,
		maxTicketsPerUser: 3,
	});
	h.shop.enterRaffle("bob", { raffleId: irlRaffle.id, tickets: 2 });
	assert.equal(h.db.users.bob.mathPoints, 50);

	const drawRes = h.shop.adminDrawRaffle(irlRaffle.id);
	assert.equal(drawRes.winner, "bob");
	assert.equal(drawRes.raffle.status, "drawn");

	const bobOrders = h.shop.getState("bob").myOrders;
	assert.equal(bobOrders.length, 1);
	assert.equal(bobOrders[0].status, "pending");
	assert.equal(bobOrders[0].raffleId, irlRaffle.id);
	assert.equal(bobOrders[0].price, 0);
	assert.match(bobOrders[0].itemName, /Free Hoodie/);
});
