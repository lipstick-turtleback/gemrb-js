// Pass-3 parity recheck (round 262): Identify (op 149). fx_identify
// (FXOpcodes.cpp:4822): for a party-member target, BASE_SET(IE_IDENTIFYMODE, 1)
// and SetEventFlag(EF_IDENTIFY) — the host's identify screen (onIdentify seam).
// FX_NOT_APPLIED (instant). The item-identification UI itself is host-side.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	Game,
	OPCODE_IDENTIFY,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1,
	duration: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const spell = (effects) => ({
	name: "IDENTIFY",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = () => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	return a;
};

test("op 149 sets IDENTIFYMODE for a party member and fires onIdentify", () => {
	const game = new Game({ rng: () => 0.5 });
	const target = makeActor();
	game.party.push(target);
	let fired = null;
	game.onIdentify = (e) => {
		fired = e;
	};
	applySpellEffects(target, spell([fx({ opcode: OPCODE_IDENTIFY })]), 0, 1, target, game);
	assert.equal(target.stats.getBase(STAT.IDENTIFYMODE), 1, "BASE_SET(IE_IDENTIFYMODE, 1)");
	assert.ok(fired, "EF_IDENTIFY → onIdentify seam fired");
	assert.equal(fired.target, target);
});

test("op 149 does nothing for a non-party target", () => {
	const game = new Game({ rng: () => 0.5 });
	const target = makeActor(); // not in game.party
	let fired = null;
	game.onIdentify = (e) => {
		fired = e;
	};
	applySpellEffects(target, spell([fx({ opcode: OPCODE_IDENTIFY })]), 0, 1, target, game);
	assert.equal(target.stats.getBase(STAT.IDENTIFYMODE), 0, "no mode for non-party");
	assert.equal(fired, null, "no EF_IDENTIFY for non-party");
});

test("op 149 is instant (FX_NOT_APPLIED, no live record)", () => {
	const game = new Game({ rng: () => 0.5 });
	const target = makeActor();
	game.party.push(target);
	applySpellEffects(target, spell([fx({ opcode: OPCODE_IDENTIFY })]), 0, 1, target, game);
	const live = (target.fxqueue?.effects ?? []).filter(
		(f) => f.opcode === OPCODE_IDENTIFY && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "instant, does not stick");
});
