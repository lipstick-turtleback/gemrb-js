// StoreSession: sell/identify/rooms/drinks/cures/buy-space rollback over synthetic stores
import assert from "node:assert/strict";
import test from "node:test";
import { ASI, IE_INV_ITEM } from "../src/core/Inventory.js";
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
		{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 2, infinite: false },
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
			getSlotItem: (i) => slots[i] ?? null,
			removeItem: (i) => slots.splice(i, 1)[0] ?? null,
			addSlotItem(item) {
				if (!space) return ASI.FAILED;
				slots.push(item);
				return ASI.SUCCESS;
			},
		},
	};
	const game = {
		partyGold: gold,
		addGold(n) {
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

test("buy: stock decrements, sold-out entries vanish, no space refunds nothing", () => {
	const t = make();
	assert.equal(t.sess.buy(t.pc, 0).ok, true);
	assert.equal(t.game.partyGold, 900);
	assert.equal(t.sess.store.items[0].AmountInStock, 1);
	assert.equal(t.sess.buy(t.pc, 0).ok, true);
	assert.equal(t.sess.store.items.length, 0, "sold out");
	const full = make({}, false);
	assert.deepEqual(full.sess.buy(full.pc, 0), { ok: false, reason: "space" });
	assert.equal(full.game.partyGold, 1000);
	assert.equal(make({ flags: 0x4 }).sess.buy(make().pc, 0).reason, "not-for-sale");
});

test("sell: only accepted categories at the buy markup; identify and rooms/drinks/cures charge gold", () => {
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
	// identify: ID price once, refused when known or too poor
	const id = make();
	id.slots.push({ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0 });
	assert.equal(id.sess.identify(id.pc, 0).cost, 30);
	assert.equal(id.slots[0].Flags & IE_INV_ITEM.IDENTIFIED, 1);
	assert.equal(id.sess.identify(id.pc, 0).reason, "identified");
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
