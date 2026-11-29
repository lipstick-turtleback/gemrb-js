// r1542 — verify the class/kit accessor cluster in Actor.js against upstream
// Actor.cpp: GetKitIndex (:656–677), GetClassLevel (:10743–10780), GetLevelInClass
// (:10723–10741), GetClassMask (:11281–11291), GetBookMask (:11293–11303),
// GetActiveClass (:11655–11682).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE_IWD2_SPELL_WIZARD } from "../src/core/Spellbook.js";
import { Actor, CREVersion, IE } from "../src/index.js";

const IDENTITY13 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const KIT_BASECLASS = 0x4000;
const KIT_BARBARIAN = KIT_BASECLASS + 31; // Actor.js:979

function mkActor(services = {}, stats = {}) {
	const a = new Actor({
		classesiwd2: IDENTITY13,
		levelStats: Array.from({ length: 24 }, () => [
			IE.IE_LEVEL,
			IE.IE_LEVEL2,
			IE.IE_LEVEL3,
			0,
			0,
			IE.IE_LEVEL,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
		]),
		...services,
	});
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1542: GetClassMask/GetBookMask — iwd2 level stats → class/book bitmasks (:11281–11303)", () => {
	const a = mkActor({}, { [IE.IE_LEVELFIGHTER]: 3, [IE.IE_LEVELMAGE]: 5, [IE.IE_LEVELCLERIC]: 1 });
	// identity classesiwd2: isClass 0 → class 1 (fighter), 1 → 2 (mage), 5 → 6 (cleric)
	assert.equal(
		a.getClassMask(),
		1 | 2 | (1 << 5),
		"mask bit (classesiwd2[i]-1) per nonzero level (:11286–11288)",
	);
	// booksiwd2: [0]=-1 skip, [1]=IE_IWD2_SPELL_WIZARD, [5]=IE_IWD2_SPELL_CLERIC; cleric book id = 7? only wizard asserted here
	const bm = a.getBookMask();
	assert.ok(bm & (1 << IE_IWD2_SPELL_WIZARD), "mage level → wizard book bit (:11298)");
	assert.ok(!(bm & 1), "fighter booksiwd2 = -1 → skipped (:11297)");
});

test("r1542: GetClassLevel — level stat lookup, barbarian kit special case, dual-swap zero (:10743–10780)", () => {
	// non-iwd2, IE_CLASS=1 (fighter, classID 0), levelStats[0] = [IE_LEVEL, IE_LEVEL2, IE_LEVEL3, ...]
	let a = mkActor({}, { [IE.IE_CLASS]: 1, [IE.IE_LEVEL]: 7, [IE.IE_LEVEL2]: 4, [IE.IE_LEVEL3]: 9 });
	a.hasPlayerClass = () => true;
	a.isDualClassed = () => false;
	assert.equal(
		a.getClassLevel(0),
		7,
		"isClass 0 → levelStats[classID][0] = IE_LEVEL (:10769–10777)",
	);
	assert.equal(a.getClassLevel(1), 4);
	assert.equal(a.getClassLevel(2), 9);
	assert.equal(a.getClassLevel(3), 0, "levelStats[0][3] = 0 → return 0 (:10775)");
	assert.equal(a.getClassLevel(13), 0, "isClass >= ISCLASSES → 0 (:10745)");

	// barbarian: isClass 3 (ISBARBARIAN), levelStats[classID][ISFIGHTER=0] set, IE_KIT == KIT_BARBARIAN → IE_LEVEL (:10754–10758)
	a = mkActor({}, { [IE.IE_CLASS]: 1, [IE.IE_LEVEL]: 11, [IE.IE_KIT]: KIT_BARBARIAN });
	a.hasPlayerClass = () => true;
	a.isDualClassed = () => false;
	assert.equal(a.getClassLevel(3), 11, "barbarian kit → IE_LEVEL (:10757)");

	// dual-swap: old class inactive + searched class is the old one → 0 (:10769–10773)
	a = mkActor(
		{},
		{ [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 7, [IE.IE_LEVEL2]: 4, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER },
	);
	a.hasPlayerClass = () => true;
	a.isDualClassed = () => true;
	a.isDualInactive = () => true;
	assert.equal(a.getClassLevel(0), 0, "inactive old class (fighter) searched → 0 (:10772)");
	assert.equal(a.getClassLevel(1), 4, "the active class still reports");

	// not a PC → 0
	a = mkActor({}, { [IE.IE_CLASS]: 1, [IE.IE_LEVEL]: 7 });
	a.hasPlayerClass = () => false;
	assert.equal(a.getClassLevel(0), 0, "HasPlayerClass false → 0 (:10750)");

	// iwd2: creVersion V2_2 → BaseStats[iwd2LevelStats[isClass]] directly (:10747–10749)
	a = mkActor({}, { [IE.IE_LEVELMAGE]: 6 });
	a.creVersion = CREVersion.V2_2;
	assert.equal(a.getClassLevel(1), 6);
});

test("r1542: GetLevelInClass — bg levelslotsbg mapping, V2_2 classesiwd2 scan (:10723–10741)", () => {
	const a = mkActor({}, { [IE.IE_CLASS]: 1, [IE.IE_LEVEL]: 7, [IE.IE_LEVEL2]: 4 });
	a.hasPlayerClass = () => true;
	a.isDualClassed = () => false;
	// bgClassSlots[1] = 1 (mage internal index) → GetClassLevel(1) → IE_LEVEL2 = 4
	assert.equal(a.getLevelInClass(1), 4);
	// bgClassSlots[0] = 0 → fighter → IE_LEVEL = 7
	assert.equal(a.getLevelInClass(0), 7);
	// classid >= levelslotsbg.length (23) → cid = 0 → fighter
	assert.equal(a.getLevelInClass(99), 7, "out-of-range classid wraps to 0 (:10736–10738)");

	// V2_2: scan classesiwd2 for the class id
	const b = mkActor({}, { [IE.IE_LEVELMAGE]: 6 });
	b.creVersion = CREVersion.V2_2;
	assert.equal(
		b.getLevelInClass(2),
		6,
		"V2_2: classid 2 == classesiwd2[1] → GetClassLevel(1) (:10730–10733)",
	);
	assert.equal(b.getLevelInClass(99), 0);
});

test("r1542: GetKitIndex — baseclass kit without baseclass → 0, table lookup else, npos → 0 (:656–677)", () => {
	const calls = [];
	const a = mkActor({
		getIWD2KitIndex: (kit, bc) => (calls.push([kit, bc]), kit === 0x4001 ? 5 : -1),
	});
	assert.equal(
		a.getKitIndex(KIT_BASECLASS, 0),
		0,
		"(kit & BG2_KITMASK) == KIT_BASECLASS && !baseclass → 0 (:665–667)",
	);
	assert.equal(calls.length, 0, "no table lookup for a baseclass kit");
	assert.equal(a.getKitIndex(0x4001, 3), 5, "table lookup with explicit baseclass (:670)");
	assert.deepEqual(calls[0], [0x4001, 3]);
	assert.equal(
		a.getKitIndex(0x8001, 0),
		0,
		"npos (-1) → 0 (:671–673); baseclass defaults to GetActiveClass",
	);
	assert.deepEqual(calls[1], [0x8001, a.getActiveClass()]);

	const b = mkActor({ getIWD2KitIndex: (kit, bc) => (calls.push(["v2", kit, bc]), 9) });
	b.creVersion = CREVersion.V2_2;
	assert.equal(b.getKitIndex(0x4001, 3), 9, "V2_2 → GetIWD2KitIndex directly (:660–662)");
});

test("r1542: GetActiveClass — Modified/Base fallback, dual-inactive old-class mask walk (:11655–11682)", () => {
	let a = mkActor({}, { [IE.IE_CLASS]: 4 });
	assert.equal(a.getActiveClass(), 4, "Modified[IE_CLASS] set → it wins (:11660)");
	a = mkActor({}, { [IE.IE_CLASS]: 4 });
	a.Modified[IE.IE_CLASS] = 0;
	assert.equal(a.getActiveClass(), 4, "Modified 0 on load → BaseStats fallback (:11659)");

	// dual-inactive: MC_WAS_FIGHTER → oldclass = classesiwd2[0] = 1; multiclass 0b11 → new mask 0b10 → returns 2
	a = mkActor({}, { [IE.IE_CLASS]: 2, [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER });
	a.isDualInactive = () => true;
	a.multiclass = 0b11;
	assert.equal(
		a.getActiveClass(),
		2,
		"new class = lowest set bit of multiclass minus old class (:11663–11678)",
	);
});
