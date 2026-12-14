// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spell-cast-opcode.md, §"Spell:CastPoint": which action parameter
// carries the *level* of a forced cast. The law is easy to invert, and inverting it is silent —
// a forced cast would still happen, at the wrong caster level:
//   if (SC_SETLEVEL) level = resref0Parameter.IsEmpty() ? int1Parameter : int0Parameter;
// (GSUtils.cpp:2430–2436 in SpellPointCore, and word for word the same at :2271–2277 in
// SpellCore, whose comment spells it out: "int1Parameter; // int0 was the spell id".) So with a
// resref the level is int0; with an empty resref the spell is named by number in int0 and the
// level is int1. Without SC_SETLEVEL the local stays 0, which downstream means "the caster's
// own level", never "int0".
// This drives the real spellCore/spellPointCore over a fake sender that records the level it
// hands to castSpell/castSpellPoint; the port mirrors the ternary at
// core/GameScript/GSUtils.js:1825,1967.
import assert from "node:assert/strict";
import test from "node:test";
import { spellCore, spellPointCore } from "../../../packages/engine/src/core/GameScript/GSUtils.js";
import { SC } from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { Point, ScriptableType, SPLExtHeader, Spell } from "../../../packages/engine/src/index.js";

/** SPWI304 as the action encodes a spell number: type 2 (SPWI) * 1000 + 304. */
const NUMERIC_SPWI304 = 2304;

/** A game-data stub that "has" SPWI304 and nothing else. */
function spell() {
	const spl = new Spell();
	spl.SpellType = 1;
	spl.ext_headers = [new SPLExtHeader()];
	return spl;
}
function gameData() {
	const spl = spell();
	return {
		getSpell: (ref) => (ref === "SPWI304" ? spl : null),
		freeSpell: () => {},
	};
}

/**
 * The sender and its world, minimal but real enough for the two cores: an actor-typed
 * scriptable with a point-cast target position, and the level handed to castSpell(Point).
 */
function scene() {
	const levels = [];
	const target = {
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(100, 200),
		SMPos: new Point(10, 20),
		getGlobalID: () => 1,
	};
	const sender = {
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(0, 0),
		SMPos: new Point(0, 0),
		SpellResRef: "",
		CurrentActionTicks: 0,
		CurrentActionInterruptible: true,
		setSpellResRef(ref) {
			sender.SpellResRef = ref;
		},
		immobile: () => false,
		getVisualRange: () => 30,
		getCasterLevel: () => 1,
		setOrientationFromPoints: () => {},
		setModal: () => {},
		getCurrentArea: () => null,
		releaseCurrentAction: () => {},
		castSpell: (_tar, _deplete, _instant, _noInterrupt, level) => {
			levels.push(["castSpell", level]);
			return 0;
		},
		castSpellPoint: (_point, _deplete, _instant, _noInterrupt, level) => {
			levels.push(["castSpellPoint", level]);
			return 0;
		},
		castSpellEnd: (level) => levels.push(["castSpellEnd", level]),
		castSpellPointEnd: (level) => levels.push(["castSpellPointEnd", level]),
		objects: { LastSpellTarget: target, LastTargetPos: new Point(100, 200) },
	};
	const runtime = {
		gameData: gameData(),
		hasFeature: () => false,
		matching: {
			getStoredActorFromObject: () => target,
		},
	};
	return { sender, runtime, levels, target };
}

/** An action in the shape the two cores read: resref0 names the spell, or int0 does. */
function action(parameters) {
	return { actionID: 1, int2Parameter: 1, pointParameter: new Point(100, 200), ...parameters };
}

const READY = SC.SETLEVEL | SC.NOINTERRUPT | SC.INSTANT;

test("SpellCore reads the level from int0 when resref0 names the spell", () => {
	const { sender, runtime, levels } = scene();
	spellCore(
		sender,
		action({ resref0Parameter: "SPWI304", int0Parameter: 7, int1Parameter: 99 }),
		READY,
		runtime,
	);
	assert.equal(levels[0][1], 7, "resref0 present → int0Parameter is the level");
	assert.equal(levels[1][1], 7, "castSpellEnd gets the same level");
});

test("SpellCore reads the level from int1 when int0 is the numeric spell id", () => {
	const { sender, runtime, levels } = scene();
	// int0 2304 = type 2 (SPWI) * 1000 + 304 resolves to SPWI304 without a resref.
	spellCore(
		sender,
		action({ resref0Parameter: "", int0Parameter: NUMERIC_SPWI304, int1Parameter: 5 }),
		READY,
		runtime,
	);
	assert.equal(sender.SpellResRef, "SPWI304", "int0 2304 is the spell number");
	assert.equal(levels[0][1], 5, "empty resref0 → int1Parameter is the level");
});

test("SpellPointCore has the same two arms; the point cast is what receives the level", () => {
	const byRef = scene();
	spellPointCore(
		byRef.sender,
		action({ resref0Parameter: "SPWI304", int0Parameter: 11, int1Parameter: 99 }),
		READY,
		byRef.runtime,
	);
	assert.deepEqual(byRef.levels[0], ["castSpellPoint", 11]);
	assert.deepEqual(byRef.levels[1], ["castSpellPointEnd", 11]);

	const byNumber = scene();
	spellPointCore(
		byNumber.sender,
		action({ resref0Parameter: "", int0Parameter: NUMERIC_SPWI304, int1Parameter: 3 }),
		READY,
		byNumber.runtime,
	);
	assert.equal(byNumber.levels[0][1], 3, "the same inversion hazard as SpellCore");
});

test("without SC_SETLEVEL the level stays 0, which means 'the caster's own level'", () => {
	const { sender, runtime, levels } = scene();
	spellCore(
		sender,
		action({ resref0Parameter: "SPWI304", int0Parameter: 7, int1Parameter: 99 }),
		SC.NOINTERRUPT,
		runtime,
	);
	assert.equal(levels[0][1], 0, "int0 is not a fallback level");
	const point = scene();
	spellPointCore(
		point.sender,
		action({ resref0Parameter: "SPWI304", int0Parameter: 7 }),
		SC.NOINTERRUPT,
		point.runtime,
	);
	assert.equal(point.levels[0][1], 0);
});
