// r1564 — verify TryToHide (Actor.cpp:11099–11169) in Actor.js against upstream:
// DISABLEDBUTTON bit ACT_STEALTH(0) → HideFailed + false; 3ed + already-invisible →
// TryToHideIWD2; non-3ed d100 roll with roll==1 critical fail; seen && !shadowdancer →
// HideFailed(1) but continues; skill = STEALTH (or (HIS+STEALTH)/2 with
// HAS_HIDE_IN_SHADOWS); lightness math with ref_lightness 43 in unsigned arithmetic;
// chance = (100 - lightDiff) * skill / 100 (non-3ed); 3ed: crelight LIGHTMOD,
// chance = skill - trunc(lightness*hideMod*skill/10000) + 10, roll+1, ROLL9 feedback;
// roll > chance → HideFailed(0, skill, roll) + false; else VerbalConstant(Hide) when
// not continuing; non-3ed returns true without the roll string.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { Actor, IE } from "../src/index.js";

function mkHider({
	third = false,
	disabled = false,
	invisible = false,
	roll = 30,
	seen = false,
	stealth = 50,
	hideInShadows = 0,
	lightness = 43,
	hideMod = 0,
	kit = 0,
	thiefLevel = 0,
	hideFeature = false,
} = {}) {
	const applied = [];
	const verbals = [];
	const rollStrings = [];
	const a = new Actor({
		game: { getCurrentArea: () => ({ getLightLevel: () => lightness }) },
		hasFeature: (f) => f === GFFlags.HAS_HIDE_IN_SHADOWS && hideFeature,
		gameData: {
			loadTable: (ref) =>
				ref === "crelight"
					? { queryFieldSigned: (_race, col) => (col === "LIGHTMOD" ? hideMod : 0) }
					: null,
		},
		displaymsg: { displayRollStringName: (...args) => rollStrings.push(args) },
		applyEffect: (fx, target) => applied.push([fx, target]),
	});
	a.third = third;
	a.Modified[IE.IE_DISABLEDBUTTON] = disabled ? 1 : 0;
	a.Modified[IE.IE_STATE_ID] = invisible ? IE.STATE_INVISIBLE : 0;
	a.Modified[IE.IE_STEALTH] = stealth;
	a.Modified[IE.IE_HIDEINSHADOWS] = hideInShadows;
	a.BaseStats[IE.IE_KIT] = kit;
	a.Pos = { x: 0, y: 0 };
	a.svc = () => ({ stateInvisible: IE.STATE_INVISIBLE });
	a.luckyRoll = (dice, size, add) => {
		a.lastRollArgs = [dice, size, add];
		return roll;
	};
	a.getArmorSkillPenalty = () => 0; // the 1-arg form is the summed penalty (r1641)
	a.seeAnyOne = () => seen;
	a.getThiefLevel = () => thiefLevel;
	a.getRaceName = () => "HUMAN";
	a.verbalConstant = (v) => verbals.push(v);
	a.fxqueue = {
		svc: () => ({ resolveEffect: () => 100 }),
		createEffect: (opcode, p1, p2, dur) => ({ opcode, p1, p2, dur }),
	};
	return { a, applied, verbals, rollStrings };
}

test("r1564: DISABLEDBUTTON ACT_STEALTH → HideFailed (DisableButton effect) + false (:11101–11105)", () => {
	const { a, applied } = mkHider({ disabled: true });
	assert.equal(a.tryToHide(), false);
	assert.equal(applied.length, 1, "HideFailed applied DisableButton");
	assert.equal(applied[0][0].opcode, 100);
	assert.equal(applied[0][0].p2, 0, "ACT_STEALTH = 0");
});

test("r1564: 3ed + already invisible → TryToHideIWD2 continuation (:11108–11110)", () => {
	const { a } = mkHider({ third: true, invisible: true });
	a.tryToHideIWD2 = () => "IWD2PATH";
	assert.equal(a.tryToHide(), "IWD2PATH");
});

test("r1564: non-3ed d100, roll 1 is a critical failure (:11113–11119)", () => {
	const { a, applied } = mkHider({ roll: 1 });
	assert.equal(a.tryToHide(), false);
	assert.deepEqual(a.lastRollArgs, [1, 100, 0], "LuckyRoll(1, 100, armor penalty)");
	assert.equal(applied.length, 1, "HideFailed");
});

test("r1564: seen && !shadowdancer → HideFailed(1) but the hide can still succeed (:11136–11138, :11156–11160)", () => {
	const seen = mkHider({ seen: true, roll: 30, stealth: 50, lightness: 43 });
	// lightness 43 → lightDiff 0 → chance = 50; roll 30 ≤ 50 → success despite being seen
	assert.equal(seen.a.tryToHide(), true);
	assert.equal(seen.applied.length, 1, "HideFailed(1) fired (DisableButton effect applied)");
	assert.deepEqual(seen.verbals, [Verbal.Hide], "VerbalConstant(Hide) on first hide (:11158)");

	// shadowdancer (thief + kit 0x21) skips the seen check entirely
	const sd = mkHider({
		seen: true,
		roll: 30,
		stealth: 50,
		lightness: 43,
		kit: 0x21,
		thiefLevel: 9,
	});
	assert.equal(sd.a.tryToHide(), true);
	assert.equal(sd.applied.length, 0, "shadowdancer hides in plain sight (:11134–11135)");
});

test("r1564: roll > chance → HideFailed(0, skill, roll) + false; dark spots raise chance (:11143–11157)", () => {
	// lightness 43 → diff 0 → chance = skill; roll 60 > 50 → fail
	const fail = mkHider({ roll: 60, stealth: 50, lightness: 43 });
	assert.equal(fail.a.tryToHide(), false);
	assert.equal(fail.applied.length, 1);

	// lightness 100 → diff = trunc(trunc(57*100/57)/2) = 50 → chance = trunc(50*50/100) = 25
	const bright = mkHider({ roll: 30, stealth: 50, lightness: 100 });
	assert.equal(bright.a.tryToHide(), false, "bright spot: chance 25 < roll 30");
	// lightness 0 → (0-43) wraps unsigned → huge → diff huge → chance wraps; upstream parity kept
	// dark spot: lightness 20 → diff = trunc(trunc((20-43)>>>0 *100/57)/2) — unsigned wrap, matches upstream
	const dark = mkHider({ roll: 90, stealth: 95, lightness: 20 });
	assert.equal(dark.a.tryToHide(), true, "high skill succeeds even on the wrap math");
});

test("r1564: HAS_HIDE_IN_SHADOWS averages HIS + STEALTH (:11124–11128)", () => {
	const h = mkHider({ stealth: 40, hideInShadows: 60, hideFeature: true, lightness: 43, roll: 49 });
	// skill = floor(100/2) = 50 → chance 50; roll 49 ≤ 50 → true
	assert.equal(h.a.tryToHide(), true);
	const h2 = mkHider({
		stealth: 40,
		hideInShadows: 60,
		hideFeature: true,
		lightness: 43,
		roll: 51,
	});
	assert.equal(
		h2.a.tryToHide(),
		false,
		"skill 50, roll 51 > chance 50 → fail (proves the average)",
	);
});

test("r1564: 3ed — d20, crelight LIGHTMOD, chance = skill − trunc(light*mod*skill/10000) + 10, roll+1, ROLL9 (:11112, :11150–11166)", () => {
	// skill 60, lightness 50, hideMod 20 → chance = 60 - trunc(50*20*60/10000) + 10 = 60 - 6 + 10 = 64; roll 30+1=31 ≤ 64
	const ok = mkHider({ third: true, roll: 30, stealth: 60, lightness: 50, hideMod: 20 });
	assert.equal(ok.a.tryToHide(), true);
	assert.deepEqual(ok.a.lastRollArgs, [1, 20, 0], "LuckyRoll(1, 20, penalty) in 3ed");
	assert.deepEqual(ok.verbals, [Verbal.Hide]);
	assert.deepEqual(
		ok.rollStrings[0],
		[ieStrRef.ROLL9, GUIColors.LIGHTGREY, ok.a, 64, 31, ok.a.getAbilityBonus(IE.IE_DEX)],
		"ROLL9 with skill=chance 64, roll+1 = 31, DEX bonus (:11163–11166)",
	);

	// boundary: roll 63 → 64 > 64 is false → success (strict >, not >=) (:11156)
	const edge = mkHider({ third: true, roll: 63, stealth: 60, lightness: 50, hideMod: 20 });
	assert.equal(edge.a.tryToHide(), true, "roll+1 == chance → success");

	// chance 64, roll 64 → 65 > 64 → fail
	const bad = mkHider({ third: true, roll: 64, stealth: 60, lightness: 50, hideMod: 20 });
	assert.equal(bad.a.tryToHide(), false);
	assert.equal(bad.rollStrings.length, 1);
	assert.equal(
		bad.rollStrings[0][0],
		ieStrRef.ROLL10,
		"failure → HideFailed emits ROLL10, not the success ROLL9",
	);

	// continuing (already invisible would route to IWD2, so use non-3ed invisible instead):
	// non-3ed invisible → no VerbalConstant
	const cont = mkHider({ invisible: true, roll: 10, stealth: 90, lightness: 43 });
	assert.equal(cont.a.tryToHide(), true);
	assert.equal(cont.verbals.length, 0, "continuation → no Hide verbal (:11158)");
});

test("STH-1: classic hide skill wraps before averaging (Actor.cpp:11128–11147)", () => {
	const { a, applied } = mkHider({
		hideInShadows: 0xfffffff0,
		stealth: 20,
		hideFeature: true,
		lightness: 45,
		roll: 5,
	});
	assert.equal(a.tryToHide(), false, "wrapped skill average of 2 yields a chance of 1");
	assert.equal(applied.length, 1);
});

test("STH-2: IWD2 narrows the light product before division (Actor.cpp:11149–11166)", () => {
	const { a, rollStrings } = mkHider({
		third: true,
		stealth: 10,
		lightness: 100,
		hideMod: -1,
		roll: 20,
	});
	assert.equal(a.tryToHide(), true);
	assert.equal(rollStrings[0][0], ieStrRef.ROLL9);
	assert.deepEqual(rollStrings[0].slice(3, 5), [4294537820, 21]);
});

test("STH-2: IWD2 increments the initial d20 in unsigned arithmetic (Actor.cpp:11112–11116,11153–11160)", () => {
	const failed = mkHider({ third: true, stealth: 0, roll: -2 });
	assert.equal(failed.a.tryToHide(), false, "the adjusted unsigned roll is 0xffffffff");
	assert.deepEqual(failed.rollStrings[0].slice(3, 5), [10, -1]);
	const { a, rollStrings } = mkHider({ third: true, stealth: 0, roll: -1 });
	assert.equal(a.tryToHide(), true);
	assert.deepEqual(rollStrings[0].slice(3, 5), [10, 0]);
});
