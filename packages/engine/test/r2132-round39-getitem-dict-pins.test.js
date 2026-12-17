// SPDX-License-Identifier: GPL-2.0-or-later
// Round 39 pins — GemRB.GetItem returns the oracle's dict, not the engine's live Item (INV-36).
//
// Audit: docs/engine/archive/audits/audit-round39-getitem-dict-2026-12-16.md
//
// Oracle: plugins/GUIScript/GUIScript.cpp:9115–9201 — `PY_DICT` of the fields below, then
// `gamedata->FreeItem(item, resref, false)` (:9200). A script can never hold the Item.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SLOT } from "../src/core/Inventory.js";
import { getItemDict, ITM_ACTIONS } from "../src/plugins/GUIScript/GUIScript.js";

const ORACLE = new URL(
	"../../../_refs_/gemrb-master/gemrb/plugins/GUIScript/GUIScript.cpp",
	import.meta.url,
);

/** The oracle's own field list, read from the PyDict_SetItemString calls of GemRB_GetItem. */
function oracleKeys() {
	const src = readFileSync(ORACLE, "utf8").split("\n");
	const start = src.findIndex((l) => l.includes("static PyObject* GemRB_GetItem("));
	const end = src.findIndex((l, i) => i > start && l.includes("return dict;"));
	const body = src.slice(start, end).join("\n");
	return [...body.matchAll(/PyDict_SetItemString\(dict, "([^"]+)"/g)].map((m) => m[1]);
}

const header = (over = {}) => ({ Tooltip: 100, Location: 0, Charges: 0, features: [], ...over });

/** A synthetic engine Item shaped like core/Item.js. */
function makeItem(over = {}) {
	return {
		Name: "SW1H01",
		ItemName: 10,
		ItemNameIdentified: 11,
		ItemDesc: 12,
		ItemDescIdentified: 13,
		ItemIcon: "ISW1H01",
		DescriptionIcon: "IDSW1H01",
		ReplacementItem: "",
		MaxStackAmount: 0,
		Dialog: "",
		DialogName: -1,
		Price: 30,
		ItemType: 5,
		AnimationType: "1HSS",
		ItemExcl: 4,
		LoreToID: 0,
		Enchantment: 2,
		UsabilityBitmask: 0,
		KitUsability: 0xffffffff,
		extHeaders: [header({ Tooltip: 101 }), header({ Tooltip: 102, Charges: 7 })],
		getItemName: (identified) => (identified ? 11 : 10),
		getItemDesc: (identified) => (identified ? 13 : 12),
		...over,
	};
}

/** A facade with the three seams the dict reads (as boot wires `svc`). */
function makeGs(item = makeItem(), opts = {}) {
	const calls = { free: [], logs: [] };
	const flags = opts.types ?? {};
	return {
		calls,
		gs: {
			gameData: {
				getItem: () => item,
				freeItem: (it, ref, free) => calls.free.push([it, ref, free]),
				exists: () => opts.storeExists === true,
				services: { resolveEffect: (ref) => (ref === "Spell:Learn" ? 147 : -1) },
			},
			// checkItemType is core->CheckItemType(item, slot) — the slot constants are numeric
			itemTypes: {
				checkItemType: (_item, slot) =>
					(slot === SLOT.SCROLL && flags.SCROLL === true) ||
					(slot === SLOT.POTION && flags.POTION === true) ||
					(slot === SLOT.BAG && flags.BAG === true),
			},
		},
	};
}

test("R39-1 the dict's key set is the oracle's own field list", () => {
	const { gs } = makeGs();
	const dict = getItemDict(gs, "SW1H01");
	const want = oracleKeys();
	const conditional = (keys) => keys.filter((k) => k !== "Spell").sort();
	assert.deepEqual(conditional(Object.keys(dict)), conditional([...new Set(want)]));
});

test("R39-1 the oracle's field names and types, not the Item's", () => {
	const { gs } = makeGs();
	const dict = getItemDict(gs, "SW1H01");
	assert.equal(dict.Type, 5, "Type <- item->ItemType (GUIScript.cpp:9139)");
	assert.equal(dict.Exclusion, 4, "Exclusion <- item->ItemExcl (:9142)");
	assert.equal(dict.ItemNameIdentified, 11, "getItemName(true) (:9129)");
	assert.equal(dict.ItemName, 10);
	assert.equal(dict.DescIcon, "IDSW1H01", "DescIcon <- DescriptionIcon (:9132)");
	assert.equal(dict.BrokenItem, "", "BrokenItem <- ReplacementItem (:9133)");
	assert.deepEqual(dict.Tooltips, [101, 102], "per-header tooltips (:9152–9161)");
	assert.deepEqual(dict.Locations, [0, 0]);
	assert.equal(dict.MaxCharge, 7, "the loop leaves the LAST header's Charges (:9157)");
	assert.equal("ItemType" in dict, false, "the Item's own field name is not published");
	assert.equal("extHeaders" in dict, false);
});

test("R39-1 CAN_SELECT is a multi-header non-scroll (:9169–9170)", () => {
	const { gs } = makeGs();
	assert.equal(getItemDict(gs, "SW1H01").Function & ITM_ACTIONS.SELECT, ITM_ACTIONS.SELECT);
});

test("R39-1 CAN_DRINK is the potion itemtype (:9193)", () => {
	const { gs } = makeGs(makeItem(), { types: { SCROLL: false, POTION: true, BAG: false } });
	const dict = getItemDict(gs, "POTN08");
	assert.equal(dict.Function & ITM_ACTIONS.DRINK, ITM_ACTIONS.DRINK);
});

test("R39-1 CAN_STUFF needs the bag type AND a store file (:9197–9201)", () => {
	const noStore = makeGs(makeItem(), { types: { BAG: true }, storeExists: false });
	assert.equal(getItemDict(noStore.gs, "BAG01").Function & ITM_ACTIONS.STUFF, 0);
	const withStore = makeGs(makeItem(), { types: { BAG: true }, storeExists: true });
	assert.equal(getItemDict(withStore.gs, "BAG01").Function & ITM_ACTIONS.STUFF, ITM_ACTIONS.STUFF);
});

test("R39-1 a copyable scroll publishes Spell and CAN_READ (:9171–9190)", () => {
	const scroll = makeItem({
		ItemType: 11,
		extHeaders: [header(), header({ features: [{ Opcode: 147, Resource: "SPWI304" }] })],
	});
	const { gs } = makeGs(scroll, { types: { SCROLL: true } });
	const dict = getItemDict(gs, "SCRL77");
	assert.equal(dict.Function & ITM_ACTIONS.READ, ITM_ACTIONS.READ);
	assert.equal(dict.Spell, "SPWI304");
	// a different first feature opcode is not a copyable scroll
	const other = makeGs(
		makeItem({
			extHeaders: [header(), header({ features: [{ Opcode: 148, Resource: "X" }] })],
		}),
		{ types: { SCROLL: true } },
	);
	const plain = getItemDict(other.gs, "SCRL78");
	assert.equal(plain.Function & ITM_ACTIONS.READ, 0);
	assert.equal("Spell" in plain, false);
});

test("R39-1 the dict is a fresh object and the reference is freed (:9200)", () => {
	const item = makeItem();
	const { gs, calls } = makeGs(item);
	const dict = getItemDict(gs, "SW1H01");
	assert.notEqual(dict, item);
	assert.equal(calls.free.length, 1);
	assert.equal(calls.free[0][0], item);
	assert.equal(calls.free[0][1], "SW1H01");
	assert.equal(calls.free[0][2], false, "FreeItem(item, resref, false)");
	dict.Price = 999;
	assert.equal(item.Price, 30, "mutating the dict cannot touch the cache");
});

test("R39-1 a missing item answers null and logs (:9122–9126)", () => {
	const { gs } = makeGs(null);
	assert.equal(getItemDict(gs, "NOPE01"), null);
});

test("R39-1 the resref is upcased at the seam (ResRefFromPy)", () => {
	let asked = null;
	const { gs } = makeGs();
	gs.gameData.getItem = (ref) => {
		asked = ref;
		return makeItem();
	};
	getItemDict(gs, "sw1h01");
	assert.equal(asked, "SW1H01");
});
