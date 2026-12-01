// Wave-10 LOW batch 5b pins (round 1677): `StoreSession.isValidStoreItem` is the whole
// IsValidStoreItem chain with upstream's `type` semantics (W10-GS-4), and the shadowed
// duplicate trigger registrations are gone with one canonical row per name (W10-GS-11).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dialogTriggerLinks } from "../src/core/GameScript/DialogLinks.js";
import { triggerLinks } from "../src/core/GameScript/ScriptLinks.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { variableTriggerLinks } from "../src/core/GameScript/VariableLinks.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { StoreActionFlags as F } from "../src/core/Store.js";
import {
	ITEM_BAG,
	ITEM_PC,
	ITEM_STORE,
	StoreSession,
	storeFromRecord,
} from "../src/core/StoreSession.js";

// ── W10-GS-4: one IsValidStoreItem, upstream's chain ───────────────────────

const item = (over = {}) => ({
	Price: 100,
	ItemType: 5,
	MaxStackAmount: 0,
	extHeaders: [],
	LoreToID: 0,
	getExtHeader: () => null,
	...over,
});

function makeSession(over = {}, services = {}) {
	const record = {
		type: 0,
		nameStrRef: 1,
		flags: 0x7,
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
			{
				resref: "SW1H01",
				expiration: 0,
				charges: [0, 0, 0],
				flags: 1,
				stock: 2,
				infiniteSupply: 0,
			},
		],
		drinks: [],
		cures: [],
		purchasedCategories: [5],
		...over,
	};
	const store = storeFromRecord(record, "BAG01");
	return {
		store,
		session: new StoreSession(store, {
			game: { partyGold: 100, addGold() {} },
			services: {
				getItem: (r) => (String(r).toUpperCase() === "SW1H01" ? item(services.item) : null),
				makeItem: (si) => ({ ItemResRef: si.ItemResRef, Usages: [...si.Usages], Flags: si.Flags }),
				chrBonus: () => 0,
				repMod: () => null,
				isJewelry: () => false,
				...services,
			},
		}),
	};
}

test("r1677 W10-GS-4: the pc-side gates apply to type 0/2 only (GUIScript.cpp:7248, :7269)", () => {
	const bought = { session: null, store: null };
	// a shop that buys nothing: acceptableItemType keeps Sell only for `pc` queries
	const shop = makeSession(
		{ purchasedCategories: [], flags: 0x1 | 0x2 },
		{ item: { ItemType: 3 } },
	);
	bought.session = shop.session;
	bought.store = shop.store;
	const entry = { ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] };
	assert.equal(
		shop.session.isValidStoreItem(null, entry, ITEM_PC) & F.Sell,
		0,
		"ITEM_PC: the store's purchased categories refuse an unlisted type",
	);
	assert.equal(
		shop.session.isValidStoreItem(null, entry, ITEM_STORE) & F.Sell,
		F.Sell,
		"ITEM_STORE: upstream passes `type == 0 || type == 2`, so stock-side queries skip that gate",
	);
	assert.equal(
		shop.session.isValidStoreItem(null, entry, ITEM_BAG) & F.Sell,
		0,
		"ITEM_BAG behaves like ITEM_PC",
	);
});

test("r1677 W10-GS-4: SELECTED, bag-into-itself, capacity, pickpocket and rhstore (GUIScript.cpp:7250–7284)", () => {
	const { session, store } = makeSession({}, { item: { ItemType: 5 } });
	const entry = { ItemResRef: "SW1H01", Flags: 0, Usages: [0, 0, 0] };
	// the SELECTED flag report hack (:7260–7262)
	assert.equal(
		session.isValidStoreItem(null, { ...entry, Flags: IE_INV_ITEM.SELECTED }, ITEM_PC) & F.Select,
		F.Select,
	);
	assert.equal(session.isValidStoreItem(null, entry, ITEM_PC) & F.Select, 0);
	// a bag cannot be sold into itself (:7256–7258)
	const intoItself = session.isValidStoreItem(null, { ...entry, ItemResRef: store.Name }, ITEM_PC);
	assert.equal(intoItself & F.Sell, 0, "~Sell for the bag's own resref");
	// capacity: Capacity bit set, Sell cleared (:7264–7267)
	store.Capacity = 1;
	assert.equal(store.getRealStockSize(), 1);
	const full = session.isValidStoreItem(null, entry, ITEM_PC);
	assert.equal(full & F.Capacity, F.Capacity);
	assert.equal(full & F.Sell, 0);
	store.Capacity = 0;
	// the pickpocket gate (:7250–7252) rides the actor's base skill
	const noPick = { getBase: () => 0 };
	assert.equal(session.isValidStoreItem(noPick, entry, ITEM_PC) & F.Steal, 0);
	const pick = { getBase: () => 20 };
	assert.equal(session.isValidStoreItem(pick, entry, ITEM_PC) & F.Steal, F.Steal);
	// the rhstore cross-check (:7269–7284) clears Buy when the bag refuses Sell
	const rhstore = { Capacity: 0, getRealStockSize: () => 0, acceptableItemType: () => F.Buy };
	const intoBag = session.isValidStoreItem(null, entry, ITEM_BAG, rhstore);
	assert.equal(intoBag & F.Buy, 0, "the bag does not accept its stock for sale → no buy");
});

test("r1677 W10-GS-4: `actionsFor` is gone — the engine exposes one IsValidStoreItem", () => {
	const { session } = makeSession();
	assert.equal(session.actionsFor, undefined);
	assert.equal(typeof session.isValidStoreItem, "function");
	const src = readFileSync(new URL("../src/core/StoreSession.js", import.meta.url), "utf8");
	assert.ok(!src.includes("actionsFor("), "no second home for the flag chain");
	assert.ok(src.includes("GUIScript.cpp:7245–7285"), "and the oracle cite is on the law");
});

// ── W10-GS-11: one registration row per trigger name ──────────────────────

test("r1677 W10-GS-11: no trigger name is registered twice (GameScript.cpp first-wins)", () => {
	const seen = new Map();
	const dupes = [];
	for (const [name] of [
		...triggerLinks,
		...statTriggerLinks,
		...variableTriggerLinks,
		...dialogTriggerLinks,
	]) {
		const key = String(name).toLowerCase();
		if (seen.has(key)) dupes.push(key);
		else seen.set(key, true);
	}
	assert.deepEqual(dupes, [], "shadowed duplicates deleted, not merely out-voted");
});

test("r1677 W10-GS-11: GlobalBAndGlobalExact compares ieDword values unsigned (Triggers.cpp:579–589)", () => {
	const handler = Object.fromEntries([
		...triggerLinks,
		...variableTriggerLinks,
	]).globalbandglobalexact;
	const values = { a: -1, b: 0x80000000 }; // 0xffffffff and bit 31 as signed ints
	const runtime = {
		variables: {
			checkVariable: (_s, name) => (name in values ? values[name] : null),
		},
	};
	// (0xffffffff & 0x80000000) === 0x80000000 → bit 31 must match under >>> 0
	assert.equal(
		handler(null, { string0Parameter: "a", string1Parameter: "b" }, runtime),
		1,
		"the canonical row keeps the unsigned law",
	);
	const missing = { variables: { checkVariable: () => null } };
	assert.equal(handler(null, { string0Parameter: "x", string1Parameter: "y" }, missing), 0);
});
