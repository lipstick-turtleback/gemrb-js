// r1563 — verify GetStyleExtraAPR (Actor.cpp:3000–3029) and GetWildMod (:5249–5274) in
// Actor.js against upstream. GetStyleExtraAPR: 3ed or ranged weapon → 0; stars =
// proficiency & PROFS_MASK (SS_TENSER grants 1); prof 254 (monk fists) → 0; eligibility
// from clswpbon GETS_PROF_APR for class then kit (OR-ed, kit only when != KIT_BASECLASS);
// apr from GetWeaponStyleAPRBonus(stars, highestLevel-1) if eligible else (stars, 0).
// GetWildMod: only KIT_WILDMAGE; cached WMLevelMod short-circuits; level clamped to
// 1..MAX_LEVEL; mod = wmLevelMods[Roll(1, size, -1)][level-1]; LEVELDIF token = |mod|;
// FT_STATES feedback CasterLvlInc/CasterLvlDec by sign.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { Actor, HCStrings, IE, MAX_LEVEL } from "../src/index.js";

const KIT_BASECLASS = 0x4000;
const KIT_WILDMAGE = KIT_BASECLASS + 30;

function mkActor(services = {}) {
	return new Actor(services);
}

function styleActor({
	third = false,
	wflags = 0,
	prof = 10,
	stars = 3,
	clswpbon = {},
	kit = 0,
	highest = 11,
} = {}) {
	const bonusCalls = [];
	const a = mkActor({
		gameData: {
			loadTable: (ref) =>
				ref === "clswpbon"
					? { queryFieldSigned: (row, col) => (col === "GETS_PROF_APR" ? (clswpbon[row] ?? 0) : 0) }
					: null,
			getWeaponStyleAPRBonus: (s, lvl) => {
				bonusCalls.push([s, lvl]);
				return s * 2 + lvl;
			},
		},
	});
	a.third = third;
	a.weaponInfo = [{ wflags, prof }];
	a.getProficiency = () => stars;
	a.hasSpellState = () => false;
	a.getActiveClass = () => 1;
	a.getClassName = () => "FIGHTER";
	a.getKitName = () => "KITNAME";
	a.getHighestLevel = () => highest;
	a.BaseStats[IE.IE_KIT] = kit;
	a.Modified[IE.IE_KIT] = kit;
	return { a, bonusCalls };
}

test("r1563: GetStyleExtraAPR — 3ed or ranged weapon → 0, not eligible (:3003)", () => {
	assert.deepEqual(styleActor({ third: true }).a.getStyleExtraAPR(), { apr: 0, isEligible: false });
	assert.deepEqual(
		styleActor({ wflags: 2 }).a.getStyleExtraAPR(),
		{ apr: 0, isEligible: false },
		"WEAPON_RANGED → 0",
	);
});

test("r1563: GetStyleExtraAPR — no stars (unless TENSER) or monk fists prof 254 → 0 (:3005–3011)", () => {
	const noStars = styleActor({ stars: 0 });
	assert.deepEqual(noStars.a.getStyleExtraAPR(), { apr: 0, isEligible: false });
	noStars.a.hasSpellState = () => true; // SS_TENSER
	// stars become 1, eligible lookup happens now
	const r = noStars.a.getStyleExtraAPR();
	assert.equal(r.apr, 1 * 2 + 0, "TENSER grants 1 star; ineligible → level 0 row (:3006–3007)");

	const monk = styleActor({ prof: 254, stars: 5 });
	assert.deepEqual(
		monk.a.getStyleExtraAPR(),
		{ apr: 0, isEligible: false },
		"prof 254 → 0 (:3010–3011)",
	);
});

test("r1563: GetStyleExtraAPR — eligibility from class then kit (OR), apr by highest level (:3014–3028)", () => {
	const cls = styleActor({ clswpbon: { FIGHTER: 1 }, kit: KIT_BASECLASS, stars: 3, highest: 11 });
	const r1 = cls.a.getStyleExtraAPR();
	assert.equal(r1.isEligible, true, "class row GETS_PROF_APR (:3017)");
	assert.deepEqual(
		cls.bonusCalls[0],
		[3, 10],
		"GetWeaponStyleAPRBonus(stars, GetHighestLevel()-1) (:3026)",
	);
	assert.equal(r1.apr, 3 * 2 + 10);

	// kit enables the bonus even when the class doesn't
	const kitOnly = styleActor({ clswpbon: { KITNAME: 1 }, kit: 0x4123, stars: 2, highest: 5 });
	const r2 = kitOnly.a.getStyleExtraAPR();
	assert.equal(r2.isEligible, true, "kit row OR-ed in when KIT != KIT_BASECLASS (:3019–3022)");
	assert.deepEqual(kitOnly.bonusCalls[0], [2, 4]);

	// neither → ineligible, level 0 row
	const none = styleActor({ clswpbon: {}, kit: 0x4123, stars: 4, highest: 9 });
	const r3 = none.a.getStyleExtraAPR();
	assert.equal(r3.isEligible, false);
	assert.deepEqual(
		none.bonusCalls[0],
		[4, 0],
		"ineligible → GetWeaponStyleAPRBonus(stars, 0) (:3028)",
	);
});

function wildActor({
	kit = KIT_WILDMAGE,
	mods = [[1, -1, 2]],
	rollResult = 0,
	feedback = true,
} = {}) {
	const tokens = new Map();
	const msgs = [];
	const a = mkActor({
		wmLevelMods: mods,
		roll: () => rollResult,
		hasFeedback: (f) => f === FT.STATES && feedback,
		displaymsg: { displayConstantStringName: (...args) => msgs.push(args) },
		getTokenDictionary: () => tokens,
	});
	a.Modified[IE.IE_KIT] = kit;
	a.BaseStats[IE.IE_KIT] = kit;
	return { a, tokens, msgs };
}

test("r1563: GetWildMod — non-wildmage kit → 0; cached WMLevelMod → 0 (:5251–5259)", () => {
	const plain = wildActor({ kit: KIT_BASECLASS });
	assert.equal(plain.a.getWildMod(5), 0, "KIT != KIT_WILDMAGE → 0 (:5251–5253)");

	const w = wildActor({});
	w.a.WMLevelMod = 3;
	assert.equal(w.a.getWildMod(5), 0, "already rolled → 0 (:5257–5259)");
});

test("r1563: GetWildMod — level clamped, table roll, LEVELDIF token, inc/dec feedback (:5261–5273)", () => {
	// level 5 → index 4; mods table: row 0 = [1, -1, 2, 0, 3, ...] — build 128 entries
	const row = Array.from({ length: MAX_LEVEL }, (_, i) => i - 2); // index 4 → 2
	const w = wildActor({ mods: [row], rollResult: 0 });
	assert.equal(
		w.a.getWildMod(5),
		2,
		"wmLevelMods[Roll(1,size,-1)][level-1] = row[0][4] = 2 (:5263)",
	);
	assert.equal(w.tokens.get("LEVELDIF"), "2", "SetTokenAsString LEVELDIF = |mod| (:5264)");
	assert.deepEqual(
		w.msgs[0],
		[HCStrings.CasterLvlInc, GUIColors.WHITE, w.a],
		"mod > 0 → CasterLvlInc (:5266–5268)",
	);

	const neg = wildActor({ mods: [Array.from({ length: MAX_LEVEL }, () => -4)], rollResult: 0 });
	assert.equal(neg.a.getWildMod(1), -4);
	assert.equal(neg.tokens.get("LEVELDIF"), "4", "abs() in the token");
	assert.deepEqual(
		neg.msgs[0],
		[HCStrings.CasterLvlDec, GUIColors.WHITE, neg.a],
		"mod < 0 → CasterLvlDec (:5269–5271)",
	);

	const clamped = wildActor({ mods: [row], rollResult: 0 });
	assert.equal(clamped.a.getWildMod(0), row[0], "level clamped to 1 → index 0 (:5261)");
	const clamped2 = wildActor({ mods: [row], rollResult: 0 });
	assert.equal(
		clamped2.a.getWildMod(9999),
		row[MAX_LEVEL - 1],
		"level clamped to MAX_LEVEL (:5261)",
	);

	const noFb = wildActor({ feedback: false });
	noFb.a.getWildMod(5);
	assert.equal(noFb.msgs.length, 0, "no FT_STATES feedback → no message");
});
