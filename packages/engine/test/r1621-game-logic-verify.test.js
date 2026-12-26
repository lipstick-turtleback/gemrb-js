// r1621 game-logic verification sweep — pins for the fixes verified against the
// GemRB oracle this round:
//  - STO InfiniteSupply version switch (STOImporter.cpp:177–194): V1.0 default branch
//    normalizes any nonzero to -1; V0.0 (GemRB internal) keeps the raw value; V1.1
//    adds the per-item trigger strref + 56 B unknown2; PutItems writes the V1.1 tail
//    (double InfiniteSupply + unknown2) — STOImporter.cpp:340–353.
//  - storeFromRecord: crap items (signed ItemNameIdentified == -1) are dropped when the
//    ITM is resolvable (STOImporter.cpp:108–121); version follows SaveAsOriginal
//    (STOImporter.cpp:54–57, Store.h:181, InterfaceConfig.h:99 default 1).
//  - StoreSession.buy: SetPurchasedAmount clamps qty to stock (GUIScript.cpp:7372–7375)
//    and BuyPressed's `Price <= 0 → Purchased` floor (GUISTORE.py:1075–1077).
//  - StoreSession.price threads the bartering pc to the mercantile feat check
//    (GUISTORE.py:1760–1766).
//  - Store.getBagDepositRefusal: no expired/resellable/cursed refusal on the bag path
//    (SellBetweenStores → Store::AddItem, GUIScript.cpp:7388–7411 + Store.cpp:270–313).
//  - Highlightable.detectTrap: C++ trunc-toward-zero division (Math.trunc) for a
//    negative modified IE_TRAPS (Highlightable.cpp:274).
//  - pcf_hitpoint: signed ieDword 3× multiply wraps (Math.imul) (Actor.cpp:1161–1163).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	parseSto,
	putStore,
	STO_V0,
	STO_V1,
	STO_V1_1,
} from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import { ASI, IE_INV_ITEM } from "../src/core/Inventory.js";
import { Store, StoreActionFlags } from "../src/core/Store.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";
import { Highlightable, IE, pcf_hitpoint } from "../src/index.js";

// --- STO codec: the InfiniteSupply version switch ------------------------------

function buildSto({ version = STO_V1, items = [] } = {}) {
	const headerSize = 0x9c;
	const saleOffset = headerSize;
	const itemSize = version === STO_V1_1 ? 28 + 4 + 56 : 28;
	const size = saleOffset + items.length * itemSize;
	const buf = new ArrayBuffer(size);
	const dv = new DataView(buf);
	for (let i = 0; i < 8; i++) dv.setUint8(i, i < version.length ? version.charCodeAt(i) : 0);
	dv.setUint32(0x08, 0, true); // type
	dv.setUint32(0x34, saleOffset, true);
	dv.setUint32(0x38, items.length, true);
	items.forEach((it, i) => {
		const o = saleOffset + i * itemSize;
		for (let c = 0; c < 8; c++)
			dv.setUint8(o + c, c < it.resref.length ? it.resref.charCodeAt(c) : 0);
		dv.setUint16(o + 8, 0, true);
		dv.setUint16(o + 10, it.charges?.[0] ?? 0, true);
		dv.setUint16(o + 12, 0, true);
		dv.setUint16(o + 14, 0, true);
		dv.setUint32(o + 16, it.flags ?? 1, true);
		dv.setUint32(o + 20, it.stock ?? 1, true);
		dv.setUint32(o + 24, it.infinite >>> 0, true);
		if (version === STO_V1_1) {
			dv.setUint32(o + 28, it.trigger >>> 0, true);
			// 56 B unknown2 stay zero
		}
	});
	return new Uint8Array(buf);
}

test("STO V1.0: any nonzero InfiniteSupply normalizes to -1 (default branch, STOImporter.cpp:187–190)", () => {
	const bytes = buildSto({
		items: [
			{ resref: "AX1H04", stock: 25, infinite: 1 },
			{ resref: "BOW01", stock: 1, infinite: 0xffffffff },
			{ resref: "DAGG01", stock: 1, infinite: 0 },
		],
	});
	const sto = parseSto({ bytes, name: "T" });
	assert.deepEqual(
		sto.saleItems.map((i) => i.infiniteSupply),
		[-1, -1, 0],
	);
	// and it round-trips: -1 writes back as 0xFFFFFFFF
	const store = storeFromRecord(sto, "T");
	const out = putStore(store);
	const again = parseSto({ bytes: out, name: "T" });
	assert.deepEqual(
		again.saleItems.map((i) => i.infiniteSupply),
		[-1, -1, 0],
	);
});

test("STO V0.0 (GemRB internal): InfiniteSupply keeps the raw value (case 0, STOImporter.cpp:191–193)", () => {
	const bytes = buildSto({ version: STO_V0, items: [{ resref: "X", stock: 1, infinite: 7 }] });
	const sto = parseSto({ bytes, name: "T" });
	assert.equal(sto.saleItems[0].infiniteSupply, 7);
	const out = putStore(storeFromRecord(sto, "T", null, { saveAsOriginal: true }));
	assert.equal(parseSto({ bytes: out, name: "T" }).saleItems[0].infiniteSupply, 7);
});

test("STO V1.1 (PST): per-item trigger strref overrides, 56 B unknown2 round-trips (case 11, :175–186; PutItems :347–351)", () => {
	const bytes = buildSto({
		version: STO_V1_1,
		items: [
			{ resref: "A", stock: 1, infinite: 1, trigger: 0 },
			{ resref: "B", stock: 1, infinite: 0, trigger: 12345 },
		],
	});
	const sto = parseSto({ bytes, name: "T" });
	assert.deepEqual(
		sto.saleItems.map((i) => i.infiniteSupply),
		[-1, 12345],
	);
	assert.equal(sto.saleItems[0].unknown2.length, 56);
	// putStore writes InfiniteSupply twice + unknown2 for V1.1
	const store = storeFromRecord(sto, "T", null, { saveAsOriginal: true });
	const out = putStore(store);
	assert.equal(out.length, bytes.length, "same layout size");
	const again = parseSto({ bytes: out, name: "T" });
	assert.deepEqual(
		again.saleItems.map((i) => i.infiniteSupply),
		[-1, 12345],
	);
});

test("storeFromRecord drops crap items (signed ItemNameIdentified == -1) when the ITM resolves (STOImporter.cpp:108–121)", () => {
	const rec = {
		version: STO_V1,
		saleItems: [
			{ resref: "GOOD", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 1, infiniteSupply: 0 },
			{ resref: "CRAP", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 1, infiniteSupply: 0 },
		],
		drinks: [],
		cures: [],
		purchasedCategories: [],
		roomPrices: [0, 0, 0, 0],
	};
	const itm = (identified) => ({
		ItemNameIdentified: identified,
		LoreToID: 0,
		Flags: 0,
		MaxStackAmount: 0,
		extHeaders: [],
		getExtHeader: () => null,
	});
	const itemServices = {
		getItem: (r) => (r === "CRAP" ? itm(0xffffffff) : itm(5)),
		freeItem: () => {},
		hasFeature: () => false,
	};
	const store = storeFromRecord(rec, "T", itemServices);
	assert.deepEqual(
		store.items.map((i) => i.ItemResRef),
		["GOOD"],
	);
});

test("storeFromRecord version: SaveAsOriginal on keeps the file version, off writes GemRB V0.0 (STOImporter.cpp:54–57)", () => {
	const rec = {
		version: STO_V1,
		saleItems: [],
		drinks: [],
		cures: [],
		purchasedCategories: [],
		roomPrices: [0, 0, 0, 0],
	};
	assert.equal(storeFromRecord(rec, "T", null, { saveAsOriginal: true }).version, 10);
	assert.equal(storeFromRecord(rec, "T", null, { saveAsOriginal: false }).version, 0);
	assert.equal(
		storeFromRecord(rec, "T").version,
		10,
		"default: InterfaceConfig.h:99 SaveAsOriginal = 1",
	);
});

// --- StoreSession buy laws -------------------------------------------------------

function sessionFor(saleItems, extra = {}) {
	const rec = {
		version: STO_V1,
		type: 0,
		nameStrRef: 1,
		flags: StoreActionFlags.Buy | StoreActionFlags.Sell | StoreActionFlags.ID,
		sellMarkup: 100,
		buyMarkup: 50,
		depreciation: 10,
		stealFail: 0,
		capacity: 0,
		lore: 0,
		idPrice: 30,
		roomFlags: 0,
		roomPrices: [0, 0, 0, 0],
		saleItems,
		drinks: [],
		cures: [],
		purchasedCategories: [],
	};
	const items = {};
	for (const si of saleItems) {
		items[si.resref] = {
			Price: extra.price ?? 100,
			ItemType: 5,
			MaxStackAmount: 0,
			extHeaders: [],
			LoreToID: 0,
			getExtHeader: () => null,
		};
	}
	const slots = [];
	const pc = {
		inventory: {
			Slots: slots,
			getSlotItem: (i) => slots[i] ?? null,
			addStoreItem(item) {
				slots.push(item);
				item.PurchasedAmount = 0;
				return ASI.SUCCESS;
			},
		},
	};
	const game = {
		partyGold: extra.gold ?? 1000,
		addGold(n) {
			this.partyGold += n;
		},
	};
	const mercantileCalls = [];
	const sess = new StoreSession(storeFromRecord(rec, "T"), {
		game,
		services: {
			getItem: (r) => items[r.toUpperCase()] ?? null,
			makeItem: (si) => ({ ItemResRef: si.ItemResRef, Flags: 0, Usages: [1, 0, 0] }),
			chrBonus: () => 0,
			mercantile: (p) => {
				mercantileCalls.push(p);
				return false;
			},
			repMod: () => null,
			roll: (n, s, a) => a + 1,
			pickpocket: () => 100,
			isJewelry: () => false,
			hasFeature: () => false,
			...extra.services,
		},
	});
	return { sess, pc, game, mercantileCalls };
}

test("buy() clamps the requested qty to the finite stock (SetPurchasedAmount, GUIScript.cpp:7372–7375)", () => {
	const { sess, pc } = sessionFor([
		{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 2, infiniteSupply: 0 },
	]);
	const r = sess.buy(pc, 0, 5);
	assert.equal(r.ok, true);
	assert.equal(r.cost, 2 * 100, "only the 2 in stock are charged (sell markup 100% of base 100)");
});

test("buy() zero-priced entry still costs the selected count (BuyPressed, GUISTORE.py:1075–1077)", () => {
	const { sess, pc } = sessionFor(
		[{ resref: "FREE", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 9, infiniteSupply: -1 }],
		{ price: 0, gold: 100 },
	);
	const r = sess.buy(pc, 0, 3);
	assert.equal(r.ok, true);
	assert.equal(r.cost, 3, "Price <= 0 → Price = Purchased");
});

test("price() threads the bartering pc to the mercantile feat check (GUISTORE.py:1760–1766)", () => {
	const { sess, pc, mercantileCalls } = sessionFor([
		{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 1, stock: 2, infiniteSupply: 0 },
	]);
	sess.buy(pc, 0, 1);
	assert.deepEqual(
		mercantileCalls,
		[pc],
		"the feat is checked on the transacting pc, not the best-charisma pc",
	);
});

// --- bag deposit has no expired/cursed refusal (Store::AddItem law) --------------

test("getBagDepositRefusal accepts expired/cursed items into a bag (GUIScript.cpp:7388–7411, Store.cpp:270–313)", () => {
	const bag = new Store();
	bag.Flags = StoreActionFlags.Sell;
	bag.Capacity = 0;
	const item = {
		ItemResRef: "SW1H01",
		Flags: IE_INV_ITEM.CURSED | IE_INV_ITEM.RESELLABLE,
		Expired: 1,
	};
	const refusal = bag.getBagDepositRefusal(item, 5, null, { hasFeature: () => false });
	assert.equal(refusal, null);
});

// --- thieving trunc division for negative skills ---------------------------------

test("detectTrap uses trunc-toward-zero division for a negative modified skill (Highlightable.cpp:231)", () => {
	const rolls = [];
	const actor = {
		getStat: (s) => (s === IE.IE_TRAPS ? -3 : 0),
		getGlobalID: () => 1,
		getAbilityBonus: () => 0,
	};
	const h = new Highlightable(5, {
		roll: (n, s, a) => {
			rolls.push([n, s, a]);
			return 0;
		},
		hasFeature: () => false,
		game: { getActorByGlobalID: () => actor },
	});
	h.TrapDetectionDiff = 0;
	h.Trapped = 1;
	h.Scripts = [{}];
	// skill -3 → half = trunc(-3/2) = -1 (upstream); Math.floor would give -2
	h.detectTrap(-3, 1);
	assert.deepEqual(rolls, [[1, -1, 0]], "roll size is the truncated half, not floor");
});

// --- pcf_hitpoint wrap law ---------------------------------------------------------

test("pcf_hitpoint hurt-cry compare uses the wrapping signed 3× multiply (Actor.cpp:1161–1163)", () => {
	const cries = [];
	const actor = {
		Timers: { checkHP: 0 },
		getInternalFlag: () => 0,
		getSafeStat: (s) => (s === IE.IE_MAXHITPOINTS ? 100 : 0),
		setBaseHP() {},
		Modified: [],
		verbalConstant: (...a) => cries.push(a),
		services: { gameData: { getVBData: () => 0 } },
	};
	// oldValue = 0x40000000 → 3*oldValue wraps to 0xC0000000 = negative signed → no cry
	pcf_hitpoint(actor, 0x40000000, 10);
	assert.equal(cries.length, 0, "wrapped product is negative, so no 'below a third' cry");
	// oldValue = 50 → 150 > 100, h = 10 → 30 < 100 → cry fires
	pcf_hitpoint(actor, 50, 10);
	assert.equal(cries.length, 1);
});
