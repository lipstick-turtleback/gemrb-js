// SPDX-License-Identifier: GPL-2.0-or-later
// Direct pins for the GSUtils.cpp cores re-verified against the oracle in the
// round-921 parity pass. Two behavioral fixes are pinned here:
//   * GetTalkPositionFromScriptable talks from InfoPoint.TalkPos (not TrapLaunch);
//     GetPositionFromScriptable(dest=true) is the one that falls through to TrapLaunch.
//   * ParamCopy/ParamCopyNoOverride keep the string/resref/variable union aliases
//     (defineStringUnion), so an ActionOverride'd CreateItem/Spell keeps its resref.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { defineStringUnion } from "../src/core/GameScript/ActionParams.js";
import {
	getEntryPoint,
	getItemContainer,
	getPositionFromScriptable,
	getTalkPositionFromScriptable,
	getVVCEffect,
	handleBitMod,
	numBouncingSpellLevelCore,
	numImmuneToSpellLevelCore,
	numItemsCore,
	objectCopy,
	paramCopy,
	paramCopyNoOverride,
	storeCountItems,
	storeGetItemCore,
} from "../src/core/GameScript/GSUtils.js";
import { BitOp } from "../src/core/globals.js";
import { Point, Region } from "../src/core/Region.js";

const {
	ST_ACTOR,
	ST_AREA,
	ST_GLOBAL,
	ST_TRIGGER,
	ST_PROXIMITY,
	ST_TRAVEL,
	ST_DOOR,
	ST_CONTAINER,
	ST_ANY,
} = ScriptableType;

test("HandleBitMod passes every BitOp through to SetBits (GSUtils.cpp:139–142)", () => {
	assert.equal(handleBitMod(0b1010, 0b0110, BitOp.SET), 0b0110);
	assert.equal(handleBitMod(0b1010, 0b0110, BitOp.AND), 0b0010);
	assert.equal(handleBitMod(0b1010, 0b0110, BitOp.OR), 0b1110);
	assert.equal(handleBitMod(0b1010, 0b0110, BitOp.XOR), 0b1100);
	assert.equal(handleBitMod(0b1010, 0b0110, BitOp.NAND), 0b1000);
	// unknown op → null (upstream SetBits returns false, flag unchanged)
	assert.equal(handleBitMod(0b1010, 0b0110, 99), null);
});

test("StoreCountItems logs and returns 0 for a missing store, else counts (GSUtils.cpp:205–215)", () => {
	const logs = [];
	const log = (lvl, msg) => logs.push([lvl, msg]);
	assert.equal(storeCountItems("NOPE", "ITEM", { getStore: () => null }, log), 0);
	assert.deepEqual(logs, [["error", "Store cannot be opened!"]]);
	const store = { countItems: (ref) => (ref === "SW1H01" ? 3 : 0) };
	assert.equal(storeCountItems("BAG", "SW1H01", { getStore: () => store }), 3);
});

test("GetEntryPoint models sscanf %d.%d partial conversion (GSUtils.cpp:2005–2015)", () => {
	const table = (cell) => ({ loadTable: () => ({ queryField: () => cell }) });
	assert.deepEqual(getEntryPoint("AR0602", "Entry", table("123.456")), new Point(123, 456));
	assert.deepEqual(getEntryPoint("A", "E", table("123")), new Point(123, 0)); // no 2nd component
	assert.deepEqual(getEntryPoint("A", "E", table("123.abc")), new Point(123, 0));
	assert.deepEqual(getEntryPoint("A", "E", table("abc")), new Point(0, 0));
	assert.deepEqual(getEntryPoint("A", "E", table("")), new Point(0, 0));
	assert.deepEqual(getEntryPoint("A", "E", table("  -5. +7")), new Point(-5, 7));
	// a literal '.' in the format does not skip whitespace before it…
	assert.deepEqual(getEntryPoint("A", "E", table("123 .456")), new Point(123, 0));
	// …but the second %d skips whitespace after the dot
	assert.deepEqual(getEntryPoint("A", "E", table("123. 456")), new Point(123, 456));
	// missing table / loader → default Point, not an error
	assert.deepEqual(getEntryPoint("A", "E", { loadTable: () => null }), new Point(0, 0));
	assert.deepEqual(getEntryPoint("A", "E", {}), new Point(0, 0));
});

test("NumItemsCore counts actor/container stacks and slices the ResRef view (GSUtils.cpp:2551–2569)", () => {
	let seenRef = null;
	const inv = {
		countItems: (ref, stacks) => {
			seenRef = ref;
			assert.equal(stacks, true, "CountItems' second arg is the stacks flag");
			return 2;
		},
	};
	const matching = (target) => ({ getScriptableFromObject: () => target });
	assert.equal(
		numItemsCore(
			{},
			{ resref0Parameter: "SW1H01LONGNAME" },
			matching({ Type: ST_ACTOR, inventory: inv }),
		),
		2,
	);
	assert.equal(seenRef, "SW1H01LO", "resref0Parameter is the 8-char ResRef union view");
	assert.equal(
		numItemsCore({}, { resref0Parameter: "X" }, matching({ Type: ST_CONTAINER, inventory: inv })),
		2,
	);
	// no target / non-inventory type → 0
	assert.equal(numItemsCore({}, {}, matching(null)), 0);
	assert.equal(numItemsCore({}, {}, matching({ Type: ST_DOOR })), 0);
	// harness seam: actor inventory may ride services.inventory
	assert.equal(
		numItemsCore(
			{},
			{ resref0Parameter: "X" },
			matching({ Type: ST_ACTOR, services: { inventory: inv } }),
		),
		2,
	);
});

test("GetTalkPositionFromScriptable: InfoPoint talks from TalkPos, not TrapLaunch (GSUtils.cpp:1044–1073)", () => {
	const usePoint = new Point(1, 1);
	const talkPos = new Point(2, 2);
	const trapLaunch = new Point(3, 3);
	const ip = {
		Type: ST_TRAVEL,
		UsePoint: usePoint,
		TalkPos: talkPos,
		TrapLaunch: trapLaunch,
		getUsePoint: () => false,
	};
	// THE FIX: without a use point the talk position is TalkPos, not TrapLaunch
	assert.deepEqual(getTalkPositionFromScriptable(ip), talkPos);
	ip.getUsePoint = () => true;
	assert.deepEqual(getTalkPositionFromScriptable(ip), usePoint);
	// all three InfoPoint flavors share the limb
	for (const Type of [ST_TRIGGER, ST_PROXIMITY, ST_TRAVEL]) {
		ip.Type = Type;
		ip.getUsePoint = () => false;
		assert.deepEqual(getTalkPositionFromScriptable(ip), talkPos);
	}
	// doors/containers use TrapLaunch
	assert.deepEqual(
		getTalkPositionFromScriptable({ Type: ST_DOOR, TrapLaunch: trapLaunch }),
		trapLaunch,
	);
	assert.deepEqual(
		getTalkPositionFromScriptable({ Type: ST_CONTAINER, TrapLaunch: trapLaunch }),
		trapLaunch,
	);
	// actors use the most-likely position; area/global the fake Pos
	const likely = new Point(9, 9);
	assert.deepEqual(
		getTalkPositionFromScriptable({ Type: ST_ACTOR, getMostLikelyPosition: () => likely }),
		likely,
	);
	const pos = new Point(5, 5);
	assert.deepEqual(getTalkPositionFromScriptable({ Type: ST_AREA, Pos: pos }), pos);
	assert.deepEqual(getTalkPositionFromScriptable({ Type: ST_GLOBAL, Pos: pos }), pos);
	// default limb leaves the caller's fresh Point (BeginDialog passes Point{})
	assert.deepEqual(getTalkPositionFromScriptable({ Type: ST_ANY, Pos: pos }), new Point(0, 0));
});

test("GetPositionFromScriptable: dest=false → Pos; dest=true InfoPoint falls through to TrapLaunch (GSUtils.cpp:1075–1108)", () => {
	const pos = new Point(5, 5);
	const usePoint = new Point(1, 1);
	const talkPos = new Point(2, 2);
	const trapLaunch = new Point(3, 3);
	const ip = {
		Type: ST_TRIGGER,
		Pos: pos,
		UsePoint: usePoint,
		TalkPos: talkPos,
		TrapLaunch: trapLaunch,
		getUsePoint: () => false,
	};
	assert.deepEqual(getPositionFromScriptable(ip, false), pos);
	// THE FIX: dest=true falls through to TrapLaunch (the talk variant uses TalkPos)
	assert.deepEqual(getPositionFromScriptable(ip, true), trapLaunch);
	assert.deepEqual(getTalkPositionFromScriptable(ip), talkPos);
	ip.getUsePoint = () => true;
	assert.deepEqual(getPositionFromScriptable(ip, true), usePoint);
	// actor / area / global limbs match the talk variant
	const likely = new Point(9, 9);
	assert.deepEqual(
		getPositionFromScriptable(
			{ Type: ST_ACTOR, Pos: pos, getMostLikelyPosition: () => likely },
			true,
		),
		likely,
	);
	assert.deepEqual(getPositionFromScriptable({ Type: ST_AREA, Pos: pos }, true), pos);
	assert.deepEqual(getPositionFromScriptable({ Type: ST_ANY, Pos: pos }, true), new Point(0, 0));
});

const fxActor = (effects) => ({
	Type: ST_ACTOR,
	fxqueue: { hasEffectWithPower: (ref, power) => effects[`${ref}:${power}`] ?? null },
});
const matchingFor = (target) => ({ getScriptableFromObject: () => target });

test("NumBouncingSpellLevelCore: plain → 0xFFFFFFFF, decrementing → Parameter1 (GSUtils.cpp:2573–2592)", () => {
	const plain = fxActor({ "Bounce:SpellLevel:3": { Parameter1: 0 } });
	assert.equal(numBouncingSpellLevelCore({}, { int0Parameter: 3 }, matchingFor(plain)), 0xffffffff);
	const dec = fxActor({ "Bounce:SpellLevelDec:3": { Parameter1: 5 } });
	assert.equal(numBouncingSpellLevelCore({}, { int0Parameter: 3 }, matchingFor(dec)), 5);
	assert.equal(numBouncingSpellLevelCore({}, { int0Parameter: 9 }, matchingFor(fxActor({}))), 0);
	// null actor / null fxqueue / non-actor → 0 (fxqueue guard is the harness seam)
	assert.equal(numBouncingSpellLevelCore({}, { int0Parameter: 3 }, matchingFor(null)), 0);
	assert.equal(
		numBouncingSpellLevelCore({}, { int0Parameter: 3 }, matchingFor({ Type: ST_ACTOR })),
		0,
	);
	assert.equal(
		numBouncingSpellLevelCore({}, { int0Parameter: 3 }, matchingFor({ Type: ST_DOOR })),
		0,
	);
});

test("NumImmuneToSpellLevelCore mirrors bounce with the Protection refs (GSUtils.cpp:2596–2615)", () => {
	// note the lowercase 'l' in "Protection:Spelllevel" (upstream EffectRef spelling)
	const plain = fxActor({ "Protection:Spelllevel:2": { Parameter1: 0 } });
	assert.equal(numImmuneToSpellLevelCore({}, { int0Parameter: 2 }, matchingFor(plain)), 0xffffffff);
	const dec = fxActor({ "Protection:SpellLevelDec:2": { Parameter1: 7 } });
	assert.equal(numImmuneToSpellLevelCore({}, { int0Parameter: 2 }, matchingFor(dec)), 7);
	assert.equal(numImmuneToSpellLevelCore({}, { int0Parameter: 9 }, matchingFor(fxActor({}))), 0);
	assert.equal(numImmuneToSpellLevelCore({}, { int0Parameter: 2 }, matchingFor(null)), 0);
});

test("ObjectCopy deep-copies arrays/region, carries the name union, null → null (GSUtils.cpp:1710–1719)", () => {
	const obj = {
		objectFields: [1, 2],
		objectFilters: [3],
		objectRect: new Region(1, 2, 3, 4),
		objectName: "Player1",
		objectNameVar: "Player1",
	};
	const copy = objectCopy(obj);
	assert.deepEqual(copy, obj);
	assert.notEqual(copy.objectFields, obj.objectFields);
	assert.notEqual(copy.objectFilters, obj.objectFilters);
	assert.notEqual(copy.objectRect, obj.objectRect);
	assert.equal(objectCopy(null), null);
	// a selector without objectName must not gain an undefined key
	const bare = { objectFields: [], objectFilters: [1], objectRect: new Region(0, 0, 0, 0) };
	assert.deepEqual(objectCopy(bare), bare);
	assert.ok(!("objectName" in objectCopy(bare)));
});

test("ParamCopy/ParamCopyNoOverride keep the resref/variable union aliases (GSUtils.cpp:1721–1751)", () => {
	const obj = (fields) => ({
		objectFields: fields,
		objectFilters: [],
		objectRect: new Region(0, 0, 0, 0),
	});
	const action = defineStringUnion({
		actionID: 42,
		int0Parameter: 1,
		int1Parameter: 2,
		int2Parameter: 3,
		pointParameter: new Point(7, 8),
		string0Parameter: "SW1H01",
		string1Parameter: "IMOEN",
		objects: [obj([1]), obj([2]), obj([3])],
		flags: 99,
	});
	// THE FIX: the copy still exposes resref0Parameter (the union view of string0)
	const full = paramCopy(action);
	assert.equal(full.resref0Parameter, "SW1H01");
	assert.equal(full.resref1Parameter, "IMOEN");
	assert.equal(full.variable0Parameter, "SW1H01");
	assert.equal(full.actionID, 42);
	assert.equal(full.flags, 0, "MakeAction default, not the source's flags");
	assert.equal(full.objects.length, 3);
	assert.notEqual(full.objects[0], action.objects[0]);
	assert.notEqual(full.pointParameter, action.pointParameter);
	full.resref0Parameter = "AX1H01"; // writing through the alias hits shared storage
	assert.equal(full.string0Parameter, "AX1H01");

	const noOverride = paramCopyNoOverride(action);
	assert.equal(noOverride.resref0Parameter, "SW1H01"); // THE FIX
	assert.equal(noOverride.resref1Parameter, "IMOEN");
	assert.equal(noOverride.objects[0], null, "override target dropped");
	assert.notEqual(noOverride.objects[1], action.objects[1]);
	assert.notEqual(noOverride.objects[2], action.objects[2]);
	assert.equal(noOverride.flags, 0);
});

test("GetVVCEffect: empty/missing → null, iterations>1 sets duration else playOnce (GSUtils.cpp:933–950)", () => {
	const logs = [];
	const log = (_lvl, msg) => logs.push(msg);
	assert.equal(getVVCEffect("", 1, {}, 15, log), null);
	assert.equal(getVVCEffect(null, 1, {}, 15, log), null);
	assert.equal(getVVCEffect("FIRE", 1, { getScriptedAnimation: () => null }, 15, log), null);
	assert.deepEqual(logs, ["Failed to create effect."]);
	const calls = [];
	const vvc = {
		setDefaultDuration: (d) => calls.push(["dur", d]),
		getSequenceDuration: (t) => t * 2,
		playOnce: () => calls.push(["once"]),
	};
	const gd = {
		getScriptedAnimation: (_ref, flag) => {
			assert.equal(flag, false);
			return vvc;
		},
	};
	assert.equal(getVVCEffect("FIRE", 1, gd, 15, log), vvc);
	assert.deepEqual(calls, [["once"]]); // iterations=1 → playOnce
	calls.length = 0;
	assert.equal(getVVCEffect("FIRE", 3, gd, 15, log), vvc);
	assert.deepEqual(calls, [["dur", 90]]); // getSequenceDuration(15*3)=90
});

test("StoreGetItemCore pulls a stack, decrements/removes stock, skips infinite (GSUtils.cpp:234–261)", () => {
	const logs = [];
	const log = (_lvl, msg) => logs.push(msg);
	assert.equal(storeGetItemCore({}, "NOPE", "X", 1, { getStore: () => null }, log), false);
	assert.deepEqual(logs, ["Store cannot be opened!"]);
	assert.equal(
		storeGetItemCore({}, "BAG", "X", 1, { getStore: () => ({ findItem: () => -1 }) }, log),
		false,
	);

	const si = { AmountInStock: 5, InfiniteSupply: 0 };
	const item = { MaxStackAmount: 10, Usages: [0, 0, 0], copySTOItem: () => {} };
	let removed = null;
	let saved = 0;
	const store = { findItem: () => 0, getItem: () => si, removeItem: (s) => (removed = s) };
	const gd = { getStore: () => store, saveStore: () => saved++ };
	assert.equal(storeGetItemCore(item, "BAG", "X", 2, gd, log), true);
	assert.equal(item.Usages[0], 2, "MaxStackAmount → Usages[0]=count");
	assert.equal(si.AmountInStock, 3, "5-2");
	assert.equal(saved, 1);
	assert.equal(removed, null);
	// count >= stock → RemoveItem instead of decrement
	si.AmountInStock = 2;
	assert.equal(storeGetItemCore(item, "BAG", "X", 2, gd, log), true);
	assert.equal(removed, si);
	// infinite supply → no stock change and no SaveStore
	const inf = { AmountInStock: 99, InfiniteSupply: -1 };
	const infStore = {
		findItem: () => 0,
		getItem: () => inf,
		removeItem: () => assert.fail("infinite must not remove"),
	};
	const infItem = { MaxStackAmount: 0, Usages: [0, 0, 0], copySTOItem: () => {} };
	const before = saved;
	assert.equal(
		storeGetItemCore(
			infItem,
			"BAG",
			"X",
			5,
			{ getStore: () => infStore, saveStore: () => saved++ },
			log,
		),
		true,
	);
	assert.equal(inf.AmountInStock, 99);
	assert.equal(saved, before, "no save for infinite supply");
	assert.equal(infItem.Usages[0], 0, "MaxStackAmount=0 leaves Usages untouched");
});

test("GetItemContainer searches bags via checkItemType and frees each probe (GSUtils.cpp:411–433)", () => {
	const bagItem = { ItemResRef: "BAG01" };
	const inventory = { getSlotCount: () => 1, getSlotItem: () => bagItem };
	const freed = [];
	const si = { AmountInStock: 3, InfiniteSupply: 0 };
	const store = {
		findItem: (ref) => (ref === "POTN08" ? 0 : -1),
		getItem: () => si,
		removeItem: () => {},
	};
	const gameData = {
		getItem: (ref) => (ref === "BAG01" ? { ItemType: 8192 } : null),
		freeItem: (_item, ref) => freed.push(ref),
		getStore: (name) => (name === "BAG01" ? store : null),
		saveStore: () => {},
	};
	const checkItemType = (item, slotType) => (item.ItemType & slotType) !== 0;
	const out = { MaxStackAmount: 10, Usages: [0, 0, 0], copySTOItem: () => {} };
	assert.equal(getItemContainer(out, inventory, "POTN08", 2, gameData, checkItemType), true);
	assert.equal(out.Usages[0], 2);
	assert.deepEqual(freed, ["BAG01"], "FreeItem called for the probed bag");
	// item not in the bag → false
	assert.equal(getItemContainer(out, inventory, "NONE", 1, gameData, checkItemType), false);
	// a non-bag slot is skipped
	const gdNonBag = { ...gameData, getItem: () => ({ ItemType: 0 }) };
	assert.equal(getItemContainer(out, inventory, "POTN08", 1, gdNonBag, checkItemType), false);
});
