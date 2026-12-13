// SPDX-License-Identifier: GPL-2.0-or-later
// The cast-time law of docs/engine/mechanics/magic/spellcasting.md (§ "Script casting and
// impact"), driven through the real `Actor.spellCast`:
//   ct = header->CastingTime; if a CastingSpeedModifier record with Parameter2 == 2 exists and
//   its Parameter1 ("max") is < 10 and below ct, then ct = max and mental speed is NOT
//   subtracted; otherwise ct -= IE_MENTALSPEED. Then clamp(ct, 0, 10) and
//   ticks = ct * round_size / 10, integer division (Scriptable.cpp:1360–1379).
// `casting-time.test.js` pins the plain arm; this file pins the two-knob branch and the
// SpellResRef/header bookkeeping that the page states.
import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import {
	Actor,
	Effect,
	EffectQueue,
	FX_DURATION,
	IE,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

/** `CastingSpeedModifier`'s own opcode number, from the vendored BG2:EE effects.ids. */
const SPEED_MODIFIER = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids").valueOf(
	"CastingSpeedModifier",
);

/**
 * A caster that can reach `spellCast()` without a live game: one ext header with the given
 * CastingTime, a round size of 90 ticks, and `IE_AVATARREMOVAL` set so the casting-glow
 * queue is skipped (Scriptable.cpp:1386).
 */
function caster({ castingTime = 4, roundSize = 90 } = {}) {
	const spl = new Spell();
	spl.SpellType = 1; // IE_SPL_WIZARD
	spl.ext_headers = [new SPLExtHeader()];
	spl.ext_headers[0].CastingTime = castingTime;
	const actor = new Actor({
		game: { time: { round_size: roundSize } },
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
		resolveEffect: (ref) =>
			typeof ref === "string" ? (ref === "CastingSpeedModifier" ? SPEED_MODIFIER : -1) : -1,
		getCasterLevel: () => 6,
	});
	actor.Modified[IE.IE_AVATARREMOVAL] = 1;
	actor.SpellResRef = "TRACE";
	actor.spellbook = { haveSpell: () => true };
	// a real Actor derives the caster level from class tables; this pin only needs the value
	actor.getCasterLevel = () => 6;
	return { actor, spl };
}

/**
 * Add the `CastingSpeedModifier` record the cap arm looks for. The queue needs its own
 * `resolveEffect` seam: `hasEffectWithParam("CastingSpeedModifier", 2)` resolves the name
 * before it can match the opcode (`EffectQueue.cpp:1731–1740`).
 */
function withCap(actor, parameter1, parameter2 = 2) {
	actor.fxqueue = new EffectQueue({
		roll: () => 0,
		resolveEffect: (ref) =>
			typeof ref === "string" ? (ref === "CastingSpeedModifier" ? SPEED_MODIFIER : -1) : -1,
	});
	actor.fxqueue.effects.push(
		Object.assign(new Effect(), {
			Opcode: SPEED_MODIFIER,
			Parameter1: parameter1,
			Parameter2: parameter2,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
	);
	return actor;
}

test("mental speed is subtracted when no cap applies (Scriptable.cpp:1373)", () => {
	for (const [castingTime, mentalSpeed, ticks] of [
		[4, 0, 36],
		[4, 2, 18],
		[4, -3, 63],
		[4, 20, 0],
		[4, -20, 90],
	]) {
		const { actor } = caster({ castingTime });
		actor.Modified[IE.IE_MENTALSPEED] = mentalSpeed;
		assert.equal(actor.spellCast(false, null, 1), ticks, `ct ${castingTime} mental ${mentalSpeed}`);
	}
});

test("the cap arm replaces the time and skips mental speed entirely", () => {
	// ct = 4, cap 2 → 2 ticks units → 18 ticks; mental speed 3 must NOT make it 1 (9 ticks)
	const { actor } = caster({ castingTime: 4 });
	actor.Modified[IE.IE_MENTALSPEED] = 3;
	withCap(actor, 2);
	assert.equal(actor.spellCast(false, null, 1), 18, "ct = max = 2, not 4 - 3");

	// the cap only wins while it is strictly below 10 AND below the header time
	const high = caster({ castingTime: 4 }).actor;
	high.Modified[IE.IE_MENTALSPEED] = 1;
	withCap(high, 12); // max >= 10 → mental-speed arm
	assert.equal(high.spellCast(false, null, 1), 27, "4 - 1 = 3");

	const equal = caster({ castingTime: 2 }).actor;
	equal.Modified[IE.IE_MENTALSPEED] = 1;
	withCap(equal, 2); // ct == max → not "ct > max" → mental-speed arm
	assert.equal(equal.spellCast(false, null, 1), 9, "2 - 1 = 1");

	// Parameter2 is the selector, not the cap: a record at Parameter2 3 is invisible
	const wrongSelector = caster({ castingTime: 4 }).actor;
	wrongSelector.Modified[IE.IE_MENTALSPEED] = 1;
	actor.fxqueue.effects.length = 0;
	withCap(wrongSelector, 2, 3);
	assert.equal(wrongSelector.spellCast(false, null, 1), 27, "no cap → 4 - 1 = 3");
});

test("the clamp is applied after either arm, and idle casts still take 0 ticks", () => {
	const { actor } = caster({ castingTime: 40 }); // above the clamp
	actor.Modified[IE.IE_MENTALSPEED] = 0;
	assert.equal(actor.spellCast(false, null, 1), 90, "clamp(40, 0, 10) = 10 → 90 ticks");
	assert.equal(actor.spellCast(true, null, 1), 0, "instant skips the countdown (:1380–1382)");
	const zero = caster({ castingTime: 0 }).actor;
	zero.Modified[IE.IE_MENTALSPEED] = -5; // would want 5
	assert.equal(zero.spellCast(false, null, 1), 45, "0 - (-5) = 5 → 45 ticks");
});

test("round_size is the only clock input: 60 gives 6 ticks per unit", () => {
	const { actor } = caster({ castingTime: 4, roundSize: 60 });
	actor.Modified[IE.IE_MENTALSPEED] = 0;
	assert.equal(actor.spellCast(false, null, 1), 24);
});

test("level 0 falls back to the caster level and selects the header; the ref survives", () => {
	const { actor, spl } = caster({ castingTime: 4 });
	spl.getHeaderIndexFromLevel = (level) => {
		assert.equal(level, 6, "level 0 → GetCasterLevel(SpellType)");
		return 0;
	};
	actor.Modified[IE.IE_MENTALSPEED] = 0;
	assert.equal(actor.spellCast(false, null, 0), 36);
	assert.equal(actor.SpellHeader, 0, "SpellHeader is the resolved index");
	assert.equal(actor.SpellResRef, "TRACE", "spellCast reads the ref; ResetCastingState clears it");
});
