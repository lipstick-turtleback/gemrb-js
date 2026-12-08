// r1538 — verify AddStoreItem (ActionLinks.js) against upstream Actions.cpp:7816–7838:
// store missing → ERROR "AddStoreItem: store {} cannot be opened!" + return (:7819–7823);
// else CreateItemCore(itm, resref1, 1, 0, 0) — failure returns (:7826–7829) —
// itm->Flags |= int1 (:7830), while(int0--) store->AddItem(itm) (:7834), then
// gamedata->SaveStore(store) unconditionally (:7837) — even for int0 == 0.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Point } from "../src/index.js";

const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	resref1Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

function rt(store) {
	const saved = [];
	const gameData = {
		getStore: (ref) => (ref === "STO1" ? store : null),
		saveStore: (s) => saved.push(s),
		getItem: () => null,
		freeItem() {},
	};
	return {
		rec: { saved },
		gameData,
		matching: { game: { services: { gameData } } },
		hasFeature: () => false,
		log() {},
	};
}

function mkStore() {
	const added = [];
	const bags = [];
	return {
		added,
		bags,
		// Store::AddItem(item, services) — upstream's Store reads the global Game for a
		// conditional-stock merge (Store.cpp:280–324 ⇒ :59), so the action has to hand in the
		// bag (wave 19 W19-S4-07)
		addItem: (itm, bag) => (bags.push(bag), added.push({ ...itm })),
	};
}

test("r1538: AddStoreItem — create, flag OR, int0 addItem loop, unconditional SaveStore (:7816–7838)", () => {
	const store = mkStore();
	const r = rt(store);
	h.addstoreitem(
		{},
		act({
			resref0Parameter: "STO1",
			resref1Parameter: "ITEM1",
			int0Parameter: 3,
			int1Parameter: 0x40,
		}),
		r,
	);
	assert.equal(store.added.length, 3, "while(int0--) → 3 × AddItem (:7834)");
	assert.equal(store.added[0].ItemResRef, "ITEM1");
	assert.deepEqual(
		store.added[0].Usages,
		[1, 0, 0],
		"CreateItemCore(itm, resref1, 1, 0, 0) → Usages [1,0,0] (:7826)",
	);
	assert.equal(store.added[0].Flags, 0x40, "Flags |= int1 (:7830)");
	assert.equal(store.added[0].Expired, 0);
	assert.deepEqual(r.rec.saved, [store], "SaveStore(store) after the loop (:7837)");
	// W19-S4-07: every addItem call passes the shopper bag, carrying the runtime's Game
	assert.equal(store.bags.length, 3);
	assert.equal(store.bags[0].game, r.matching.game, "the bag carries `runtime.matching.game`");
	assert.equal(typeof store.bags[0].getItem, "function", "and the item table IdentifyItem needs");

	// int0 == 0 → zero AddItem but SaveStore STILL called (upstream quirk, :7834–7837)
	const store2 = mkStore();
	const r2 = rt(store2);
	h.addstoreitem(
		{},
		act({ resref0Parameter: "STO1", resref1Parameter: "ITEM1", int0Parameter: 0 }),
		r2,
	);
	assert.equal(store2.added.length, 0);
	assert.deepEqual(r2.rec.saved, [store2], "int0=0 → SaveStore still runs");
});

test("r1538: AddStoreItem — unknown store → error log + return, no save (:7819–7823)", () => {
	const store = mkStore();
	const r = rt(store);
	h.addstoreitem(
		{},
		act({ resref0Parameter: "NOPE", resref1Parameter: "ITEM1", int0Parameter: 5 }),
		r,
	);
	assert.equal(store.added.length, 0);
	assert.equal(r.rec.saved.length, 0, "GetStore failed → return before SaveStore");
});
