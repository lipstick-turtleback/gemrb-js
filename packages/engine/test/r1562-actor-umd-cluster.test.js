// r1562 — verify RequiresUMD (Actor.cpp:9405–9439) and TryUsingMagicDevice (:9441–9486)
// in Actor.js against upstream, and pin the r1562 fix: the UMD failure damage was passed
// as DAMAGE.MAGIC (undefined — no such key) instead of DAMAGE_MAGIC (0x40, Actor.cpp:9482).
// RequiresUMD: !third → false; non wand/scroll → false; no thief/bard level → false;
// then every class with levels must have its classesiwd2 bit inside the item's
// UsabilityBitmask (classBit & ~itemvalue → false). TryUsingMagicDevice: no UMD → true;
// else skill (incl. CHA mod) + LuckyRoll(1,20) >= level + 20, level = fx.Power if set
// else fx.Parameter1; roll string ROLL14 displayed; success → MD_SUCCESS (feedback
// CASTING), fail → MD_FAIL + Damage(Roll(level, 6), DAMAGE_MAGIC).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { DAMAGE } from "../src/includes/damages.js";
import { Actor, IE } from "../src/index.js";

const IT_WAND = 35;
const IT_SCROLL = 36;

function mkActor() {
	const rolls = [];
	const strings = [];
	const damages = [];
	const a = new Actor({});
	a.services.classesiwd2 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
	a.services.displaymsg = {
		displayRollStringName: (...args) => rolls.push(args),
		displayStringNameRef: (...args) => strings.push(args),
	};
	a.services.hasFeedback = (f) => f === FT.CASTING;
	a.services.roll = (n, d, b) => n * d + b; // deterministic "Roll": max
	a.getSkill = (s) => (s === IE.IE_MAGICDEVICE ? 10 : 0);
	a.luckyRoll = () => 15;
	a.damage = (...args) => damages.push(args);
	return { a, rolls, strings, damages };
}

const wand = (bitmask) => ({ ItemType: IT_WAND, UsabilityBitmask: bitmask, KitUsability: 0 });

test("r1562: RequiresUMD — !third and non wand/scroll always false (:9408–9414)", () => {
	const { a } = mkActor();
	a.third = false;
	assert.equal(a.requiresUMD(wand(0xffffffff)), false, "!third → false (:9408)");
	a.third = true;
	assert.equal(
		a.requiresUMD({ ItemType: 10, UsabilityBitmask: 0xffffffff }),
		false,
		"not wand/scroll → false (:9412)",
	);
});

test("r1562: RequiresUMD — needs thief or bard level, then every class bit must be in the item mask (:9417–9437)", () => {
	const { a } = mkActor();
	a.third = true;
	a.getThiefLevel = () => 0;
	a.getBardLevel = () => 0;
	assert.equal(a.requiresUMD(wand(0xffffffff)), false, "no thief/bard → false (:9417)");

	a.getThiefLevel = () => 5;
	a.getBardLevel = () => 0;
	a.getClassLevel = (i) => (i === 2 ? 5 : 0); // thief only, classesiwd2[2] = 3 → bit 4
	a.BaseStats[IE.IE_CLASSLEVELSUM] = 5;
	assert.equal(a.requiresUMD(wand(0xffffffff)), true, "thief bit 4 in mask → true");
	assert.equal(
		a.requiresUMD(wand(~4 & 0xffffffff)),
		false,
		"thief bit 4 NOT in mask → false (:9434–9436)",
	);

	// multiclass with a mixin whose bit is outside the mask → false even with bard access
	a.getBardLevel = () => 3;
	a.getClassLevel = (i) => (i === 2 ? 5 : i === 4 ? 3 : 0); // thief (bit 4) + bard (classesiwd2[4]=5 → bit 16)
	a.BaseStats[IE.IE_CLASSLEVELSUM] = 8;
	assert.equal(a.requiresUMD(wand(4 | 16)), true, "both class bits covered → true");
	assert.equal(a.requiresUMD(wand(4)), false, "bard bit 16 missing from mask → false");
});

test("r1562: TryUsingMagicDevice — no UMD required → true without any roll (:9443)", () => {
	const { a, rolls } = mkActor();
	a.requiresUMD = () => false;
	assert.equal(a.tryUsingMagicDevice(wand(0), 0), true);
	assert.equal(rolls.length, 0);
});

test("r1562: TryUsingMagicDevice — success: skill + d20 >= level + 20, ROLL14 + MD_SUCCESS (:9445–9477)", () => {
	const { a, rolls, strings, damages } = mkActor();
	a.requiresUMD = () => true;
	const item = {
		ItemType: IT_WAND,
		UsabilityBitmask: 4,
		getExtHeader: () => ({ features: [{ Parameter1: 3, Power: 0 }] }), // scroll-style level 3
	};
	// skill 10 + roll 15 = 25 >= 3 + 20 = 23 → success
	assert.equal(a.tryUsingMagicDevice(item, 0), true);
	assert.deepEqual(
		rolls[0],
		[ieStrRef.ROLL14, GUIColors.LIGHTGREY, a, 25, 23, 3],
		"DisplayRollStringName(ROLL14, LIGHTGREY, skill+roll, level+20, level) (:9466)",
	);
	assert.deepEqual(
		strings[0],
		[ieStrRef.MD_SUCCESS, GUIColors.WHITE, a],
		"MD_SUCCESS on success (:9471–9473)",
	);
	assert.equal(damages.length, 0);

	// boundary: skill + roll == level + 20 exactly → success (>=, not >) (:9463)
	const b = mkActor();
	b.a.requiresUMD = () => true;
	b.a.luckyRoll = () => 13; // 10 + 13 = 23 = 3 + 20
	assert.equal(b.a.tryUsingMagicDevice(item, 0), true, "23 >= 23 → success (inclusive threshold)");
});

test("r1562: TryUsingMagicDevice — fx.Power overrides Parameter1; failure rolls level d6 MAGIC damage (:9455–9460, :9478–9485)", () => {
	const { a, rolls, strings, damages } = mkActor();
	a.requiresUMD = () => true;
	a.luckyRoll = () => 1; // skill 10 + 1 = 11
	const item = {
		ItemType: IT_SCROLL,
		UsabilityBitmask: 4,
		getExtHeader: () => ({ features: [{ Parameter1: 9, Power: 5 }] }), // wand-style: Power wins → level 5
	};
	// 11 >= 5 + 20 = 25? no → fail
	assert.equal(a.tryUsingMagicDevice(item, 0), false);
	assert.deepEqual(
		rolls[0].slice(3),
		[11, 25, 5],
		"level = fx.Power (5), not Parameter1 (9) (:9457–9460)",
	);
	assert.deepEqual(
		strings[0],
		[ieStrRef.MD_FAIL, GUIColors.WHITE, a],
		"MD_FAIL on failure (:9479–9481)",
	);
	assert.equal(damages.length, 1);
	assert.equal(
		damages[0][0],
		5 * 6 + 0,
		"Damage(Roll(level, 6, 0)) = 30 with the deterministic roll (:9482)",
	);
	assert.equal(
		damages[0][1],
		DAMAGE.DAMAGE_MAGIC,
		"r1562 fix: DAMAGE_MAGIC (0x40), was DAMAGE.MAGIC === undefined (Actor.cpp:9482)",
	);
	assert.equal(damages[0][1], 0x40);
	assert.equal(damages[0][2], null);
});

test("AUI-2: a device's effect level is a signed int before the skill check (Actor.cpp:9453–9468)", () => {
	const { a, rolls, damages } = mkActor();
	a.requiresUMD = () => true;
	const effect = { Parameter1: 0xffffffff, Power: 0 };
	const item = { getExtHeader: () => ({ features: [effect] }) };
	a.luckyRoll = () => 9; // 10 + 9 meets the signed level -1 threshold
	assert.equal(a.tryUsingMagicDevice(item, 0), true);
	effect.Parameter1 = 9;
	effect.Power = 0xffffffff; // nonzero Power takes precedence, with the same conversion
	assert.equal(a.tryUsingMagicDevice(item, 0), true);
	assert.deepEqual(
		rolls.map((entry) => entry.slice(3)),
		[
			[19, 19, -1],
			[19, 19, -1],
		],
	);
	assert.equal(damages.length, 0);
});
