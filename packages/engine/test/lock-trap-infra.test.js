// Round 404 pins: the lock/trap infrastructure leaves — GSUtils item cores
// (StoreHasItemCore/HasItemCore/RemoveStoreItem), GameData.GetXPBonus,
// Actor.LuckyRoll/FaceTarget, and the SX share-XP flags. These unblock the
// Highlightable lock/trap methods (TryUnlock/TryBashLock/TryPickLock/...).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { CachePath, cacheDirectory } from "@gemrb-js/formats/core/Streams/FileCache.js";

import {
	Actor,
	CREItem,
	GameData,
	hasItemCore,
	IE,
	Inventory,
	LR,
	Orient,
	Point,
	RAND,
	removeStoreItem,
	SLOT,
	STOItem,
	Store,
	SX,
	seedInstance,
	storeHasItemCore,
	Table,
	XP,
} from "../src/index.js";

const sto = (o) => Object.assign(new STOItem(), o);
const cre = (o) => Object.assign(new CREItem(), o);

/** SaveStore (GameData.cpp:378–400) writes <name>.sto into CachePath. */
function mkStoreGameData(stores) {
	cacheDirectory.clear();
	const saved = [];
	const gd = new GameData({ loadStore: (ref) => stores[ref.toLowerCase()] ?? null });
	const save = gd.saveStore.bind(gd);
	gd.saveStore = (store) => {
		save(store);
		if (cacheDirectory.has(`${CachePath}/${store.Name}.sto`)) saved.push(store.Name);
	};
	return { gd, saved };
}

test("StoreHasItemCore (GSUtils.cpp:215–230)", () => {
	const store = new Store();
	store.items.push(sto({ ItemResRef: "MISC01", AmountInStock: 1 }));
	const { gd, saved } = mkStoreGameData({ bag01: store });

	assert.equal(storeHasItemCore("BAG01", "MISC01", gd), true);
	assert.equal(storeHasItemCore("BAG01", "MISC02", gd), false);
	assert.deepEqual(saved, [], "read-only: the store stays cached, no SaveStore");

	const errors = [];
	assert.equal(
		storeHasItemCore("NOSUCH", "MISC01", gd, (lvl, msg) => errors.push([lvl, msg])),
		false,
	);
	assert.deepEqual(errors, [["error", "Store cannot be opened!"]]);
});

test("StoreHasItemCore ignores stock triggers (GSUtils.cpp:224–226)", () => {
	const store = new Store();
	// a trigger that would hide the item from a shopper — FindItem(false) must
	// still see it (pst-style triggers could create infinite loops).
	store.items.push(
		sto({ ItemResRef: "MISC01", AmountInStock: 1, triggers: { evaluate: () => false } }),
	);
	store.HasTriggers = true;
	const { gd } = mkStoreGameData({ bag01: store });
	assert.equal(storeHasItemCore("BAG01", "MISC01", gd), true);
});

test("HasItemCore direct hit + bag recursion (GSUtils.cpp:372–401)", () => {
	const bagStore = new Store();
	bagStore.items.push(sto({ ItemResRef: "GEM01", AmountInStock: 1 }));
	const { gd, saved } = mkStoreGameData({ bag01: bagStore });

	const items = {
		BAG01: { ItemType: 0, slotType: SLOT.BAG },
		SW1H01: { ItemType: 0, slotType: SLOT.WEAPON },
	};
	const freed = [];
	const gameData = {
		getStore: (ref) => gd.getStore(ref),
		getItem: (ref) => items[ref] ?? null,
		freeItem: (_item, ref) => freed.push(ref),
	};
	const checkItemType = (item, slotType) => (item.slotType & slotType) !== 0;

	const inv = new Inventory({ getItem: (ref) => items[ref] ?? null, hasFeature: () => false });
	inv.Slots.push(cre({ ItemResRef: "BAG01" }), cre({ ItemResRef: "SW1H01" }));

	// direct inventory hit short-circuits (no bag scan, no FreeItem)
	assert.equal(hasItemCore(inv, "SW1H01", 0, gameData, checkItemType), true);
	assert.deepEqual(freed, []);

	// the gem lives in the bag's store (store name == item resref)
	assert.equal(hasItemCore(inv, "GEM01", 0, gameData, checkItemType), true);
	assert.deepEqual(freed, ["SW1H01", "BAG01"], "every scanned slot item is freed");
	assert.deepEqual(saved, [], "bag lookup does not save the store");

	// absent everywhere
	assert.equal(hasItemCore(inv, "GEM02", 0, gameData, checkItemType), false);
});

test("HasItemCore skips non-bags and missing bag stores (GSUtils.cpp:385–396)", () => {
	const items = { SW1H01: { slotType: SLOT.WEAPON }, BAG02: { slotType: SLOT.BAG } };
	const gameData = {
		getStore: () => null,
		getItem: (ref) => items[ref] ?? null,
		freeItem: () => {},
	};
	const checkItemType = (item, slotType) => (item.slotType & slotType) !== 0;
	const inv = new Inventory({ getItem: (ref) => items[ref] ?? null, hasFeature: () => false });
	inv.Slots.push(cre({ ItemResRef: "SW1H01" }), null, cre({ ItemResRef: "BAG02" }));
	// weapon slot is not recursed; empty slot skipped; bag without store → false
	assert.equal(hasItemCore(inv, "GEM01", 0, gameData, checkItemType), false);
});

test("HasItemCore passes creFlags/itemFlags/negate through (GSUtils.cpp:374)", () => {
	const inv = new Inventory({ getItem: () => null, hasFeature: () => false });
	inv.Slots.push(cre({ ItemResRef: "SW1H01", Flags: 0b0011 }));
	const gameData = { getStore: () => null, getItem: () => null, freeItem: () => {} };
	const never = () => false;
	assert.equal(hasItemCore(inv, "SW1H01", 0b0001, gameData, never), true);
	assert.equal(hasItemCore(inv, "SW1H01", 0b0100, gameData, never), false, "missing cre flag");
	assert.equal(hasItemCore(inv, "SW1H01", 0b0100, gameData, never, 0, 1), true, "negate bit 1");
});

test("RemoveStoreItem (GSUtils.cpp:403–410)", () => {
	const store = new Store();
	store.items.push(sto({ ItemResRef: "MISC01", AmountInStock: 5 }));
	const { gd, saved } = mkStoreGameData({ bag01: store });

	assert.equal(removeStoreItem("BAG01", "MISC01", gd, 2), true);
	assert.equal(store.items[0].AmountInStock, 3, "partial count decrements stock");
	assert.deepEqual(saved, ["BAG01"], "the changed store is saved");

	assert.equal(removeStoreItem("BAG01", "MISC01", gd, 0), true);
	assert.equal(store.items.length, 0, "count 0 removes the whole stock entry");

	const errors = [];
	assert.equal(
		removeStoreItem("NOSUCH", "MISC01", gd, 0, (lvl, msg) => errors.push([lvl, msg])),
		false,
	);
	assert.deepEqual(errors, [["error", "Store cannot be opened!"]]);
});

test("GetXPBonus (GameData.cpp:1023–1042)", () => {
	const layout = "2DA V1.0\n0\n\t1\t2\t3\nLOCKPICK\t10\t20\t30\nDISARM\t5\t10\t15\n";
	const gd = new GameData({ loadTable: (name) => (name === "xpbonus" ? new Table(layout) : null) });
	assert.equal(gd.getXPBonus(XP.LOCKPICK, 1), 10);
	assert.equal(gd.getXPBonus(XP.LOCKPICK, 2), 20);
	assert.equal(gd.getXPBonus(XP.DISARM, 3), 15);
	assert.equal(gd.getXPBonus(XP.LOCKPICK, 99), 30, "levels past the table use the highest column");
});

test("XPROW-1: a picked lock pays as a lock, wherever its row stands in xpbonus.2da", () => {
	const reward = (rows) => {
		const layout = `2DA V1.0\n0\n\t1\t2\n${rows.join("\n")}\n`;
		const gd = new GameData({ loadTable: () => new Table(layout) });
		return [XP.LOCKPICK, XP.DISARM, XP.LEARNSPELL].map((kind) => gd.getXPBonus(kind, 1));
	};
	const [lock, trap, spell] = ["PICK_LOCK 25 25", "DISARM_TRAP 10 10", "LEARN_SPELL 7 8"];
	assert.deepEqual(reward([trap, lock, spell]), [25, 10, 7], "the order of BG1:EE");
	assert.deepEqual(reward([lock, trap, spell]), [25, 10, 7], "the order of BG2:EE");
});

test("GetXPBonus missing table is ignored forever (GameData.cpp:1025–1033)", () => {
	// the static ignore flag is process-wide (upstream `static bool ignore`);
	// this test runs after the table-present test in this file.
	let loads = 0;
	const gd = new GameData({
		loadTable: () => {
			loads++;
			return null;
		},
	});
	assert.equal(gd.getXPBonus(XP.LOCKPICK, 1), 0);
	assert.equal(gd.getXPBonus(XP.LOCKPICK, 1), 0);
	assert.equal(loads, 1, "second call never retries the load");
});

function mkActor(stats = {}) {
	const a = new Actor({});
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

// Find a seed whose first RAND(1,size) draw is `want` (deterministic criticals).
function seedForFirstRoll(size, want) {
	for (let s = 1; s < 100000; s++) {
		seedInstance(s);
		if (RAND(1, size) === want) return s;
	}
	throw new Error(`no seed with first roll ${want} on d${size}`);
}

test("LuckyRoll degenerate dice (Actor.cpp:10960–10962)", () => {
	const a = mkActor({ [IE.IE_LUCK]: 5 });
	assert.equal(a.luckyRoll(0, 20, 0), 5, "max(add+luck, 1)");
	assert.equal(a.luckyRoll(1, 0, -10), 1, "floor at 1");
	assert.equal(a.luckyRoll(0, 20, 3, LR.CRITICAL), 8, "add passes through");
});

test("LuckyRoll luck sources (Actor.cpp:10946–10958)", () => {
	const a = mkActor({ [IE.IE_LUCK]: 5, [IE.IE_DAMAGELUCK]: 3 });
	// degenerate dice expose the effective luck without RNG noise
	assert.equal(a.luckyRoll(0, 20, 0, LR.DAMAGELUCK), 8, "damageluck is additive");
	assert.equal(a.luckyRoll(0, 20, 0, LR.DAMAGELUCK | LR.NEGATIVE), 1, "negated: -8 floored");
	const opp = mkActor({ [IE.IE_LUCK]: 4 });
	assert.equal(a.luckyRoll(0, 20, 0, 0, opp), 1, "opponent luck subtracts: 5-4=1");
	assert.equal(a.luckyRoll(0, 20, 10, 0, opp), 11);
});

test("LuckyRoll per-die luck clamp (Actor.cpp:10964–10979)", () => {
	const hi = mkActor({ [IE.IE_LUCK]: 5 });
	const lo = mkActor({ [IE.IE_LUCK]: 0xfffffffb }); // -5 signed
	for (let s = 1; s <= 50; s++) {
		seedInstance(s);
		const r = hi.luckyRoll(1, 20, 0, 0);
		assert.ok(r >= 6 && r <= 20, `luck +5 clamps into [6,20], got ${r}`);
		seedInstance(s);
		const r2 = lo.luckyRoll(1, 20, 0, 0);
		assert.ok(r2 >= 1 && r2 <= 15, `luck -5 clamps into [1,15], got ${r2}`);
	}
});

test("LuckyRoll critical failure/success (Actor.cpp:10982–10984)", () => {
	const a = mkActor();
	seedInstance(seedForFirstRoll(20, 1));
	assert.equal(a.luckyRoll(1, 20, 0), 1, "natural 1 stays a critical miss");
	seedInstance(seedForFirstRoll(20, 20));
	assert.equal(a.luckyRoll(1, 20, 0), 20, "natural 20 stays a critical hit");
	// all dice min/max: size 1 always rolls 1 → all misses
	assert.equal(a.luckyRoll(3, 1, 0), 1);
});

test("LuckyRoll overbearing luck cannot fake a critical (Actor.cpp:10986–10992)", () => {
	const a = mkActor();
	for (let s = 1; s <= 50; s++) {
		seedInstance(s);
		const r = a.luckyRoll(1, 20, 100); // add alone overshoots size*dice
		assert.ok(r === 1 || r === 19 || r === 20, `got ${r}`);
		seedInstance(s);
		const plain = a.luckyRoll(1, 20, 100, 0); // no LR_CRITICAL: no cap
		assert.ok(plain >= 101 && plain <= 120, `got ${plain}`);
	}
});

test("FaceTarget (Actor.cpp:6684–6688)", () => {
	const a = mkActor();
	a.setPos(new Point(0, 0));
	a.setOrientation(Orient.N, false);
	a.faceTarget(null);
	assert.equal(a.getOrientation(), Orient.N, "null target is a no-op");
	const t = mkActor();
	t.setPos(new Point(0, 100));
	a.faceTarget(t);
	assert.equal(a.getOrientation(), Orient.S, "faces the target (immediate, not slow)");
});

test("SX share-XP flags (Game.h:38–40)", () => {
	assert.deepEqual({ ...SX }, { DIVIDE: 1, CR: 2, COMBAT: 4 });
});
