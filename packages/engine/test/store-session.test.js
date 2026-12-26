// SPDX-License-Identifier: GPL-2.0-or-later
// StoreSession: buy/sell/steal/identify/store services over synthetic stores
import assert from "node:assert/strict";
import test from "node:test";
import { ASI, IE_INV_ITEM, Inventory } from "../src/core/Inventory.js";
import { STOItem, StoreActionFlags, StoreActionType } from "../src/core/Store.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";

const rec = (over = {}) => ({
	type: 0,
	nameStrRef: 1,
	flags: 0x7 /* buy|sell|id */,
	sellMarkup: 100,
	buyMarkup: 50,
	depreciation: 10,
	stealFail: 0,
	capacity: 0,
	lore: 0,
	idPrice: 30,
	roomFlags: 0,
	roomPrices: [5, 10, 20, 40],
	saleItems: [
		{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 2, infiniteSupply: 0 },
	],
	drinks: [{ rumour: "R", nameStrRef: 2, price: 7, strength: 1 }],
	cures: [{ resref: "SPPR504", price: 50 }],
	purchasedCategories: [5],
	...over,
});
const items = {
	SW1H01: {
		Price: 100,
		ItemType: 5,
		MaxStackAmount: 0,
		extHeaders: [],
		LoreToID: 0,
		getExtHeader: () => null,
	},
};
function make(over, space = true, gold = 1000) {
	const slots = [];
	const pc = {
		inventory: {
			Slots: slots,
			storeCalls: [],
			pstState: false,
			getSlotItem: (i) => slots[i] ?? null,
			removeItem: (i) => slots.splice(i, 1)[0] ?? null,
			addSlotItem(item) {
				if (!space) return ASI.FAILED;
				slots.push(item);
				return ASI.SUCCESS;
			},
			addStoreItem(item, action) {
				this.storeCalls.push([item, action]);
				return Inventory.prototype.addStoreItem.call(this, item, action);
			},
			svc: () => ({ hasFeature: () => pc.inventory.pstState }),
		},
	};
	const game = {
		partyGold: gold,
		// TRADE-STORES-5: the shop must never reach `Game::AddGold` (Game.cpp:1414–1426) —
		// GUISTORE writes the absolute total through GameSetPartyGold (GUIScript.cpp:4900–4913),
		// which floats no GotGold/LostGold message.
		goldCalls: [],
		addGold(n) {
			this.goldCalls.push(n);
			this.partyGold += n;
		},
	};
	const applied = [];
	const sess = new StoreSession(storeFromRecord(rec(over), "T"), {
		game,
		services: {
			getItem: (r) => items[r.toUpperCase()] ?? null,
			makeItem: (si) => ({ ItemResRef: si.ItemResRef, Usages: [...si.Usages], Flags: si.Flags }),
			chrBonus: () => 0,
			repMod: () => null,
			isJewelry: () => false,
			applySpell: (...a) => applied.push(a),
		},
	});
	return { sess, pc, game, applied, slots };
}

test("shop and bag transfers move stock directly and preserve the remainder when full", () => {
	const { sess, pc, game } = make();
	const shop = sess.store;
	const bag = storeFromRecord(rec({ saleItems: [], capacity: 1 }), "BAG");
	const stock = shop.items[0];
	assert.deepEqual(sess.transferBetweenStores(shop, bag, stock, 2, StoreActionFlags.Buy), {
		ok: false,
		reason: "space",
	});
	assert.equal(stock.AmountInStock, 1);
	assert.equal(stock.PurchasedAmount, 0);
	assert.equal(bag.items[0].AmountInStock, 1);
	assert.equal(
		sess.transferBetweenStores(bag, shop, bag.items[0], 1, StoreActionFlags.Sell).ok,
		true,
	);
	assert.equal(bag.items.length, 0);
	assert.equal(shop.items[0].AmountInStock, 2);
	assert.equal(pc.inventory.Slots.length, 0);
	assert.equal(game.partyGold, 1000, "the calling script owns gold accounting");
});

test("buy: stock decrements, sold-out entries vanish, no space refunds nothing", () => {
	const t = make();
	const entry = t.sess.store.items[0];
	entry.Flags |= IE_INV_ITEM.SELECTED;
	assert.equal(t.sess.buy(t.pc, 0).ok, true);
	assert.equal(t.pc.inventory.storeCalls[0][1], StoreActionType.BuySell);
	assert.equal(t.game.partyGold, 900);
	assert.equal(entry.AmountInStock, 1);
	assert.equal(entry.Flags & IE_INV_ITEM.SELECTED, 0);
	assert.equal(t.sess.buy(t.pc, 0).ok, true);
	assert.equal(t.sess.store.items.length, 0, "sold out");
	const full = make({}, false);
	full.sess.store.items[0].Flags |= IE_INV_ITEM.SELECTED;
	assert.deepEqual(full.sess.buy(full.pc, 0), { ok: false, reason: "space" });
	assert.equal(full.sess.store.items[0].PurchasedAmount, 1);
	assert.equal(full.sess.store.items[0].Flags & IE_INV_ITEM.SELECTED, IE_INV_ITEM.SELECTED);
	assert.equal(full.game.partyGold, 1000);
	assert.equal(make({ flags: 0x4 }).sess.buy(make().pc, 0).reason, "not-for-sale");
});

test("shop money is written absolutely and floats no gold message (TRADE-STORES-5)", () => {
	const t = make();
	t.sess.store.items[0].Flags |= IE_INV_ITEM.SELECTED;
	assert.equal(t.sess.buy(t.pc, 0).ok, true);
	assert.equal(t.game.partyGold, 900, "the purchase debits its cost exactly");
	assert.deepEqual(t.game.goldCalls, [], "and never calls AddGold, so nothing floats");

	const stack = {
		ItemResRef: "SW1H01",
		Usages: [4, 0, 0],
		Flags: IE_INV_ITEM.DESTRUCTIBLE | IE_INV_ITEM.IDENTIFIED,
	};
	t.slots.length = 0; // the bought copy is not resellable; sell this one
	t.slots.push(stack);
	const gain = t.sess.salePrice(stack);
	assert.deepEqual(t.sess.sellSelected(t.pc, [0]), { ok: true, gain });
	assert.equal(t.game.partyGold, 900 + gain, "the sale credits its quote");
	assert.deepEqual(t.game.goldCalls, [], "silently");
});

test("a partial purchase keeps earlier copies but charges no gold; batch sales use the displayed quote", () => {
	const t = make();
	const stack = { ItemResRef: "SW1H01", Usages: [4, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE };
	t.slots.push(stack);
	let calls = 0;
	t.pc.inventory.addSlotItem = () => {
		if (++calls !== 1) return ASI.FAILED;
		stack.Usages[0]++;
		return ASI.SUCCESS;
	};
	assert.deepEqual(t.sess.buy(t.pc, 0, 2), { ok: false, reason: "space" });
	assert.equal(t.game.partyGold, 1000);
	assert.equal(t.sess.store.items[0].AmountInStock, 1);
	assert.equal(t.sess.store.items[0].PurchasedAmount, 1);
	assert.equal(t.slots[0], stack);
	assert.equal(stack.Usages[0], 5, "successful copy stays despite the failed purchase");
	assert.equal(t.pc.inventory.storeCalls[0][1], StoreActionType.BuySell);

	// The synthetic inventory removes items with splice, so sell in reverse slot order.
	stack.Flags |= IE_INV_ITEM.IDENTIFIED;
	t.slots.push({ ...stack, Usages: [...stack.Usages] });
	const gain = t.sess.salePrice(stack);
	// SellPressed credits SellSum once for ALL selected rows (GUISTORE.py:1131)
	assert.deepEqual(t.sess.sellSelected(t.pc, [1, 0]), { ok: true, gain: 2 * gain });
	assert.equal(t.game.partyGold, 1000 + 2 * gain);
	assert.equal(t.slots.length, 0);
});

test("SellSum counts an unidentified (SHOP_ID) item as 1 gold (GUISTORE.py:1226–1227, 1131)", () => {
	const t = make();
	const unknown = { ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE };
	t.slots.push(unknown);
	assert.ok(t.sess.salePrice(unknown) > 1, "the row label still shows the full price");
	assert.equal(t.sess.saleQuote(t.pc, unknown), 1);
	assert.deepEqual(t.sess.sellSelected(t.pc, [0]), { ok: true, gain: 1 });
	assert.equal(t.game.partyGold, 1001);
});

test("sell: only accepted categories at the buy markup; rooms/drinks/cures charge gold", () => {
	const stocked = make(); // two copies held: 50% - 2 x 10% depreciation
	stocked.slots.push({ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE });
	assert.equal(stocked.sess.sell(stocked.pc, 0).gain, 30);
	const t = make({ saleItems: [] });
	t.slots.push({ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE });
	const r = t.sess.sell(t.pc, 0);
	assert.equal(r.ok, true);
	assert.equal(r.gain, 50);
	assert.equal(t.game.partyGold, 1050);
	assert.equal(t.slots.length, 0);
	// a category the store does not purchase is refused and stays in the pack
	const other = make({ purchasedCategories: [9] });
	other.slots.push({ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE });
	assert.deepEqual(other.sess.sell(other.pc, 0), { ok: false, reason: "unsellable" });
	assert.equal(other.slots.length, 1);
	// identify: the session marks the item and moves NO gold — the aggregate charge is
	// the GUI script's (GUISTORE.py:1458–1483, `GameSetPartyGold (EndGold)` in the loop;
	// r2121/ST-21). The old assertion here pinned the divergent per-item debit.
	const id = make();
	id.slots.push({ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0 });
	const before = id.game.partyGold;
	assert.equal(id.sess.identify(id.pc, 0).ok, true);
	assert.equal(id.slots[0].Flags & IE_INV_ITEM.IDENTIFIED, 1);
	assert.equal(id.game.partyGold, before, "ChangeStoreItem(..., ID) takes no gold");
	// STORE17-F4 (r2107): the binding answers ASI_SUCCESS with a bare bit-set — the port's
	// "already identified" refusal (pinned by this very line until r2107) was the divergence.
	assert.deepEqual(id.sess.identify(id.pc, 0), { ok: true });
	// inn rooms / tavern drinks / temple cures
	const inn = make({ type: 2, roomFlags: 0b0011 });
	assert.equal(inn.sess.rentRoom(1).cost, 10);
	assert.equal(inn.sess.rentRoom(3).reason, "unavailable");
	assert.equal(inn.sess.buyDrink(0).cost, 7);
	const temple = make({ type: 3 }, true, 40);
	assert.equal(temple.sess.buyCure(0, {}).reason, "gold");
	const rich = make({ type: 3 });
	assert.equal(rich.sess.buyCure(0, { id: 1 }).ok, true);
	assert.equal(rich.applied[0][0], "SPPR504");
});

test("steal: pickpocket skill must beat the roll; success marks the item stolen, failure closes the store", () => {
	const mk = (skill, rollValue) => {
		const t = make({ flags: 0x7 | 0x8, stealFail: 20 });
		const calls = { failed: 0 };
		t.sess.sv.pickpocket = () => skill;
		t.sess.sv.roll = (_n, _s, add) => rollValue + add;
		t.sess.sv.stealFailed = () => calls.failed++;
		return { ...t, calls };
	};
	const ok = mk(90, 30); // difficulty 30 + 0 (stealFailureChance applied by the store below)
	ok.sess.store.StealFailureChance = 20;
	ok.sess.store.items[0].Flags |= IE_INV_ITEM.SELECTED;
	assert.equal(ok.sess.steal(ok.pc, 0).ok, true, "90 > 50");
	assert.equal(ok.slots[0].Flags & IE_INV_ITEM.STOLEN, IE_INV_ITEM.STOLEN);
	assert.equal(ok.pc.inventory.storeCalls[0][1], StoreActionType.Steal);
	assert.equal(ok.game.partyGold, 1000, "no gold changes hands");
	assert.equal(ok.sess.store.items[0].AmountInStock, 1);
	assert.equal(ok.sess.store.items[0].Flags & IE_INV_ITEM.SELECTED, 0);
	const pst = mk(90, 30);
	pst.sess.store.StealFailureChance = 20;
	pst.pc.inventory.pstState = true;
	assert.equal(pst.sess.steal(pst.pc, 0).ok, true);
	assert.equal(pst.slots[0].Flags & IE_INV_ITEM.STOLEN, 0, "PST theft is not marked stolen");
	const caught = mk(40, 30);
	caught.sess.store.StealFailureChance = 20;
	const r = caught.sess.steal(caught.pc, 0);
	assert.deepEqual(r, { ok: false, reason: "caught", closed: true });
	assert.equal(caught.calls.failed, 1);
	assert.equal(caught.slots.length, 0);
	// THF34-1 (r2127): the comparison is made on the value the *binding* reports. A skill whose
	// stored dword wrapped negative is −7 upstream (GUIScript.cpp:6134–6137), so the same store
	// catches it; reading the raw dword here would steal. The seam narrows (boot.js), this keeps
	// the store's half of the law honest.
	const negative = mk(-7, 50);
	negative.sess.store.StealFailureChance = 0;
	assert.deepEqual(negative.sess.steal(negative.pc, 0), {
		ok: false,
		reason: "caught",
		closed: true,
	});
	assert.equal(negative.slots.length, 0);
	const raw = mk(0xfffffff9, 50);
	raw.sess.store.StealFailureChance = 0;
	assert.equal(raw.sess.steal(raw.pc, 0).ok, true, "the un-narrowed dword would steal");
	// a store that does not allow theft, or an unstealable entry
	const closed = make({ flags: 0x7 });
	closed.sess.sv.pickpocket = () => 100;
	closed.sess.sv.roll = () => 1;
	assert.equal(closed.sess.steal(closed.pc, 0).reason, "no-steal");
	for (const flag of [IE_INV_ITEM.UNSTEALABLE, IE_INV_ITEM.UNDROPPABLE]) {
		const blocked = mk(100, 1);
		blocked.sess.store.items[0].Flags |= flag;
		assert.equal(blocked.sess.steal(blocked.pc, 0).reason, "no-steal");
		assert.equal(blocked.slots.length, 0);
	}
});

test("r1354 sell refusal: a full store refuses with the upstream 'Store is full.' log (GUIScript.cpp:7563–7567)", async () => {
	const { addLogWriter, getMainLogLevel, setMainLogLevel, toggleLogging } = await import(
		"@gemrb-js/formats/core/Logging/Logging.js"
	);
	const { LogLevel } = await import("@gemrb-js/formats/core/Logging/Logger.js");
	const t = make({ capacity: 1 }); // one stocked entry ⇒ real stock size 1 ⇒ Capacity <= size
	t.slots.push({
		ItemResRef: "SW1H01",
		Usages: [0, 0, 0],
		Flags: IE_INV_ITEM.DESTRUCTIBLE | IE_INV_ITEM.IDENTIFIED,
	});
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	let res;
	try {
		res = t.sess.sell(t.pc, 0);
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	assert.deepEqual(res, { ok: false, reason: "full" });
	assert.ok(
		lines.some((l) => l.includes("Store is full.")),
		`upstream log emitted: ${lines}`,
	);
	assert.equal(t.slots.length, 1, "the item stays in the inventory");
	assert.equal(t.game.partyGold, 1000, "no gold moved");
	// with room again the same sell goes through
	t.sess.store.Capacity = 0;
	assert.equal(t.sess.sell(t.pc, 0).ok, true);
	assert.equal(t.slots.length, 0);
});

test("r1355 SellBetweenStores: copies move store→bag with per-copy capacity check and upstream log (GUIScript.cpp:7388–7411)", async () => {
	const { addLogWriter, getMainLogLevel, setMainLogLevel, toggleLogging } = await import(
		"@gemrb-js/formats/core/Logging/Logging.js"
	);
	const { LogLevel } = await import("@gemrb-js/formats/core/Logging/Logger.js");
	const t = make();
	const src = t.sess.store.items[0]; // SW1H01, stock 2
	src.PurchasedAmount = 2;
	const dest = storeFromRecord(rec({ type: 4, capacity: 0, saleItems: [] }), "BAG"); // BG2Cont bag
	assert.equal(t.sess.sellBetweenStores(src, StoreActionFlags.Buy, dest), ASI.SUCCESS);
	assert.equal(src.PurchasedAmount, 0);
	assert.equal(src.AmountInStock, 0, "source stock depleted");
	assert.equal(dest.getRealStockSize(), 1, "GetRealStockSize counts entries (Store.cpp:65–69)");
	assert.equal(
		dest.items[0].AmountInStock,
		2,
		"both copies landed in the bag, merged into one entry",
	);
	assert.equal(dest.items[0].Flags & IE_INV_ITEM.SELECTED, 0, "SELECTED cleared on transfer");

	// steal marks the transferred copy stolen (GUIScript.cpp:7392–7394)
	const t2 = make();
	const src2 = t2.sess.store.items[0];
	src2.PurchasedAmount = 1;
	const dest2 = storeFromRecord(rec({ type: 4, capacity: 0, saleItems: [] }), "BAG");
	t2.sess.sellBetweenStores(src2, StoreActionFlags.Steal, dest2);
	assert.equal(dest2.items[0].Flags & IE_INV_ITEM.STOLEN, IE_INV_ITEM.STOLEN);

	// a full destination stops the transfer mid-way with the upstream log (GUIScript.cpp:7397–7400)
	const t3 = make();
	const src3 = t3.sess.store.items[0];
	src3.PurchasedAmount = 2;
	const full = storeFromRecord(rec({ type: 4, capacity: 2, saleItems: [] }), "BAG");
	const pre = new STOItem();
	pre.ItemResRef = "POTN08"; // different resref so copies add entries, not merge
	pre.Flags = 1;
	pre.AmountInStock = 1;
	full.items.push(pre);
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	let res;
	try {
		res = t3.sess.sellBetweenStores(src3, StoreActionFlags.Buy, full);
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	assert.equal(res, ASI.FAILED, "full destination fails the transfer");
	assert.ok(
		lines.some((l) => l.includes("Store is full.")),
		`upstream log emitted: ${lines}`,
	);
	assert.equal(src3.PurchasedAmount, 1, "one copy moved before the refusal");
	assert.equal(src3.AmountInStock, 1);
	assert.equal(full.getRealStockSize(), 2, "destination at capacity (2 entries, Capacity 2)");
});

test("r1357 FEAT_MERCANTILE_BACKGROUND shifts the markup ±5 in both modes (GUISTORE.py:1760–1766)", () => {
	const t = make(); // SW1H01: price 100, SellMarkup 100, BuyMarkup 50, Depreciation 10, stock 2
	const sellBase = t.sess.price("sell", "SW1H01", 1, 1);
	const buyBase = t.sess.price("buy", "SW1H01", 1, 1);
	assert.equal(sellBase, 100, "sell-mode: 100gp * 100%");
	assert.equal(buyBase, 30, "buy-mode: max(50 - 2*10, 20) = 30% of 100gp");
	t.sess.sv.mercantile = () => true;
	assert.equal(t.sess.price("sell", "SW1H01", 1, 1), 95, "store sells: SellMarkup - 5");
	assert.equal(t.sess.price("buy", "SW1H01", 1, 1), 35, "store buys: BuyMarkup - depreciation + 5");
	t.sess.sv.mercantile = () => false;
	assert.equal(t.sess.price("sell", "SW1H01", 1, 1), 100, "no feat: unchanged");
});

test("r1358 FindStoreItem semantics: infinite stock counts 0, duplicate entries count only the first (GUIScript.cpp:7301–7329)", () => {
	const t = make({
		saleItems: [
			{
				resref: "SW1H01",
				expiration: 0,
				charges: [0, 0, 0],
				flags: 1,
				stock: 2,
				infiniteSupply: 0,
			},
			{
				resref: "SW1H01",
				expiration: 0,
				charges: [0, 0, 0],
				flags: 1,
				stock: 5,
				infiniteSupply: 0,
			},
			{
				resref: "POTN08",
				expiration: 0,
				charges: [1, 0, 0],
				flags: 1,
				stock: 0,
				infiniteSupply: -1,
			},
		],
	});
	assert.equal(t.sess.stock("SW1H01"), 2, "first matching entry only, not the sum 7");
	assert.equal(t.sess.stock("POTN08"), 0, "infinite supply counts 0 (no depreciation)");
	assert.equal(t.sess.stock("MISSING"), 0);
	// depreciation uses that count: buy-mode mod = max(50 - 2*10, 20) = 30
	assert.equal(t.sess.price("buy", "SW1H01", 1, 1), 30);
});

test("ChangeStoreItem (GUIScript binding law): buy/steal move the selected copies, id marks, sell restocks", () => {
	const t = make();
	const entry = t.sess.store.items[0];
	entry.PurchasedAmount = 2;
	assert.equal(t.sess.changeStoreItem(t.pc, 0, StoreActionFlags.Buy), ASI.SUCCESS);
	assert.equal(t.pc.inventory.storeCalls.at(-1)[1], StoreActionType.BuySell);
	assert.equal(entry.AmountInStock, 0);
	assert.equal(t.sess.store.items.length, 0, "sold out entry is removed");
	assert.equal(t.game.partyGold, 1000, "the calling script owns gold accounting");

	// steal forces exactly one copy (GUIScript.cpp:7502–7504)
	const steal = make();
	assert.equal(steal.sess.changeStoreItem(steal.pc, 0, StoreActionFlags.Steal), ASI.SUCCESS);
	assert.equal(steal.pc.inventory.storeCalls.at(-1)[1], StoreActionType.Steal);
	assert.equal(steal.sess.store.items[0].AmountInStock, 1);

	// a full pack leaves PurchasedAmount set and reports ASI_FAILED
	const full = make({}, false);
	full.sess.store.items[0].PurchasedAmount = 1;
	assert.equal(full.sess.changeStoreItem(full.pc, 0, StoreActionFlags.Buy), ASI.FAILED);
	assert.equal(full.sess.store.items[0].PurchasedAmount, 1);

	// identify marks the pc's slot item
	const id = make();
	id.slots.push({ ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] });
	assert.equal(id.sess.changeStoreItem(id.pc, 0, StoreActionFlags.ID), ASI.SUCCESS);
	assert.ok(id.slots[0].Flags & IE_INV_ITEM.IDENTIFIED);

	// sell removes the pc's item and restocks it only when resellable
	const sell = make();
	sell.slots.push({ ItemResRef: "SW1H01", Flags: IE_INV_ITEM.RESELLABLE, Usages: [0, 0, 0] });
	assert.equal(sell.sess.changeStoreItem(sell.pc, 0, StoreActionFlags.Sell), ASI.SUCCESS);
	assert.equal(sell.slots.length, 0);
	assert.equal(sell.sess.store.items.at(-1).ItemResRef, "SW1H01");
	const vanished = make();
	vanished.slots.push({ ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] });
	assert.equal(vanished.sess.changeStoreItem(vanished.pc, 0, StoreActionFlags.Sell), ASI.SUCCESS);
	assert.equal(vanished.sess.store.items.length, 1, "not resellable: it just vanishes");

	// upstream RuntimeError -> null (logged), never ASI_SUCCESS
	const missing = make();
	assert.equal(missing.sess.changeStoreItem(missing.pc, 9, StoreActionFlags.Buy), null);
	assert.equal(missing.sess.changeStoreItem(missing.pc, 0, StoreActionFlags.ID), null);
	assert.equal(missing.sess.changeStoreItem(missing.pc, 0, StoreActionFlags.Donate), ASI.FAILED);
});

test("ChangeStoreItem's rhstore branch moves copies between the shop and the open container", () => {
	const t = make();
	const bag = storeFromRecord(rec({ saleItems: [], capacity: 2 }), "BAG");
	const entry = t.sess.store.items[0];
	entry.PurchasedAmount = 2;
	assert.equal(t.sess.changeStoreItem(t.pc, 0, StoreActionFlags.Steal, bag), ASI.SUCCESS);
	assert.equal(bag.items.length, 1, "stealing moves exactly one copy");
	assert.equal(entry.AmountInStock, 1);
	assert.equal(entry.PurchasedAmount, 0);
	assert.equal(t.pc.inventory.storeCalls.length, 0, "no pc inventory in the two-window mode");
	// the bag is full: nothing moves and the entry keeps its remainder
	const full = make();
	const small = storeFromRecord(rec({ saleItems: [], capacity: 1 }), "BAG");
	full.sess.store.items[0].PurchasedAmount = 2;
	assert.equal(full.sess.changeStoreItem(full.pc, 0, StoreActionFlags.Buy, small), ASI.FAILED);
	assert.equal(small.items.length, 1);
});

test("ChangeSelectedStoreItem toggles SELECTED and keeps PurchasedAmount in step", () => {
	const t = make();
	const entry = t.sess.store.items[0];
	assert.equal(t.sess.changeSelectedStoreItem(t.pc, 0, StoreActionFlags.Buy), ASI.SUCCESS);
	assert.equal(entry.Flags & IE_INV_ITEM.SELECTED, IE_INV_ITEM.SELECTED);
	assert.equal(entry.PurchasedAmount, 1);
	assert.equal(t.sess.changeSelectedStoreItem(t.pc, 0, StoreActionFlags.Buy), ASI.SUCCESS);
	assert.equal(entry.PurchasedAmount, 0);
	assert.equal(entry.Flags & IE_INV_ITEM.SELECTED, 0);
	// the pc side toggles the slot item, the bag side also tracks PurchasedAmount
	t.slots.push({ ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] });
	assert.equal(t.sess.changeSelectedStoreItem(t.pc, 0, StoreActionFlags.Sell), ASI.SUCCESS);
	assert.equal(t.slots[0].Flags & IE_INV_ITEM.SELECTED, IE_INV_ITEM.SELECTED);
	const bag = storeFromRecord(rec({ saleItems: [] }), "BAG");
	bag.addItem({ ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] });
	assert.equal(t.sess.changeSelectedStoreItem(t.pc, 0, StoreActionFlags.Sell, bag), ASI.SUCCESS);
	assert.equal(bag.items[0].PurchasedAmount, 1);
	assert.equal(t.sess.changeSelectedStoreItem(t.pc, 5, StoreActionFlags.Buy), null);
});
