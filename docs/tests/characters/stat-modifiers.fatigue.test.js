// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/stat-modifiers.md, "UpdateFatigue". Upstream's order:
// gates (party member, clock started, game control, not in dialog, not in a cutscene),
// then the rest estimate from the current fatigue level, then one fatigue point per four
// hours, then the Constitution subtraction, then the fatigmod luck lookup and its
// icon/complaint consequences. There is no fatigue-level table in GemRB: the level is
// only ever an additive stat, a rest-estimate input and a port into fatigmod.2da.
// Oracle: `Actor.cpp:3174–3230` (`UpdateFatigue`), `Interface.cpp:3996–4011`
// (`GetConstitutionBonus`), `GameScript/Actions.cpp:5543–5563` (script Rest zeroes the
// base stat), `Game.cpp:1487–1494` (a fatigue-free clock jump shifts both timers).
import assert from "node:assert/strict";
import test from "node:test";
import { signedStat } from "../../../packages/engine/src/core/ie_types.js";
import { Verbal } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { PI } from "../../../packages/engine/src/includes/opcode_params.js";
import { Actor, IE } from "../../../packages/engine/src/index.js";

const HOUR = 300; // hour_size, BG2's time.2da
const ROUND = 90; // round_size

/** An initialized actor whose clock and seams are the only stubs. */
function scene({
	gameTime = 100000,
	inParty = 1,
	inDialog = false,
	cutscene = false,
	fatigue = 0,
	con = 10,
	conBonus = 0,
	luckMod = 0,
	rollResult = 1,
} = {}) {
	const log = { verbals: [], rolls: [] };
	const a = new Actor({
		game: { gameTime },
		gameControl: { inDialog: () => inDialog },
		inCutSceneMode: () => cutscene,
		hasFeature: () => false, // AREA_OVERRIDE is a pst-only feature
		getConstitutionBonus: (which) => {
			assert.equal(which, 4, "STAT_CON_FATIGUE (Interface.h:208)");
			return conBonus;
		},
		roll: (dice, size) => {
			log.rolls.push([dice, size]);
			return rollResult;
		},
		gameData: {
			resolveStatBonus: (_a, key) => (key === "luck" ? luckMod : 0),
			getVBData: () => 2,
		},
	});
	a.createStats();
	a.InParty = inParty;
	a.Modified[IE.IE_CON] = con;
	a.Modified[IE.IE_FATIGUE] = fatigue;
	a.BaseStats[IE.IE_FATIGUE] = fatigue;
	a.Modified[IE.IE_LUCK] = 0;
	a.Timers = { lastRested: 0, lastFatigueCheck: 0, fatigueComplaintDelay: 0 };
	a.svc = () => ({ getTime: () => ({ hour_size: HOUR, round_size: ROUND }) });
	a.fxqueue = { hasEffectWithParam: () => false };
	a.verbalConstant = (verb, count) => log.verbals.push([verb, count]);
	return { a, log };
}

const hasIcon = (a) => Boolean(a.PCStats?.States.some((s) => s.enabled && s.state === PI.FATIGUE));

test("four gates return before any timer moves (:3178–3180)", () => {
	for (const [why, opts] of [
		["not in the party", { inParty: 0 }],
		["the clock has not started", { gameTime: 0 }],
		["in a dialogue", { inDialog: true }],
		["in a cutscene", { cutscene: true }],
	]) {
		const { a, log } = scene({ ...opts, luckMod: -1 });
		a.updateFatigue();
		assert.equal(a.Timers.lastFatigueCheck, 0, why);
		assert.equal(a.Modified[IE.IE_LUCK], 0, why);
		assert.deepEqual(log.rolls, [], why);
	}
	// a party member outside dialogue does run, and stamps the check timer
	const live = scene();
	live.a.updateFatigue();
	assert.equal(live.a.Timers.lastFatigueCheck, 100000);
});

test("with no rest stamp the fatigue level sets the estimate: now − 2·hour·(2·fatigue + 1) (:3183–3186)", () => {
	const tired = scene({ fatigue: 3 });
	tired.a.updateFatigue();
	assert.equal(tired.a.Timers.lastRested, 100000 - 2 * HOUR * (2 * 3 + 1), "= 95 800");
	const fresh = scene({ fatigue: 0 });
	fresh.a.updateFatigue();
	assert.equal(fresh.a.Timers.lastRested, 100000 - 2 * HOUR, "= 99 400: one 2-hour block");
});

test("one fatigue point per four hours since the rest, integer-divided (:3187–3192)", () => {
	const eight = scene({ fatigue: 0 });
	eight.a.Timers.lastRested = eight.a.services.game.gameTime - 8 * HOUR;
	eight.a.Timers.lastFatigueCheck = eight.a.Timers.lastRested;
	eight.a.updateFatigue();
	assert.equal(eight.a.BaseStats[IE.IE_FATIGUE], 2, "8 h / 4 h = 2");
	assert.equal(eight.a.Modified[IE.IE_FATIGUE], 2, "no CON bonus to subtract");
	// three hours is still the same period count
	const three = scene({ fatigue: 0 });
	three.a.Timers.lastRested = three.a.services.game.gameTime - 3 * HOUR;
	three.a.Timers.lastFatigueCheck = three.a.Timers.lastRested;
	three.a.updateFatigue();
	assert.equal(three.a.BaseStats[IE.IE_FATIGUE], 0, "3 h / 4 h truncates to 0");
	// a second pass over the same span adds nothing: the difference of period counts is 0
	eight.a.updateFatigue();
	assert.equal(eight.a.BaseStats[IE.IE_FATIGUE], 2, "no double count");
});

test("the Constitution term subtracts and floors at zero, it is not a clamp to the bonus (:3201–3206)", () => {
	const high = scene({ fatigue: 5, conBonus: 2 });
	high.a.updateFatigue();
	assert.equal(high.a.Modified[IE.IE_FATIGUE], 3, "5 − 2");
	const low = scene({ fatigue: 1, conBonus: 2 });
	low.a.updateFatigue();
	assert.equal(low.a.Modified[IE.IE_FATIGUE], 0, "1 − 2 is zero, not −1");
	const none = scene({ fatigue: 4, conBonus: 0, con: 3 });
	none.a.updateFatigue();
	assert.equal(none.a.Modified[IE.IE_FATIGUE], 4, "a low CON with a zero bonus changes nothing");
});

test("a negative fatigmod result adds luck, the FATIGUE icon and a staggered Roll(3, round)·5 complaint (:3209–3223)", () => {
	const tired = scene({ fatigue: 2, conBonus: 1, luckMod: -3, rollResult: 3 });
	tired.a.updateFatigue();
	// the stat is an ieDword (Actor.h:448–452), so the penalty is C++'s wrap and
	// reads back as −3 only where the oracle casts
	assert.equal(tired.a.Modified[IE.IE_LUCK], 0xfffffffd, "the luck penalty wraps like ieDword");
	assert.equal(signedStat(tired.a.Modified[IE.IE_LUCK]), -3, "(int) reads −3");
	assert.ok(hasIcon(tired.a), "PI::FATIGUE is added");
	assert.deepEqual(tired.log.rolls, [[3, ROUND]], "Roll(3, round_size, 0)");
	// 3 × 5 = 15, minus the countdown the same pass runs
	assert.equal(tired.a.Timers.fatigueComplaintDelay, 14);
	const calm = scene({ fatigue: 2, conBonus: 1, luckMod: 0 });
	calm.a.addPortraitIcon(PI.FATIGUE);
	calm.a.updateFatigue();
	assert.ok(!hasIcon(calm.a), "a non-negative result clears the icon");
	assert.equal(calm.a.Timers.fatigueComplaintDelay, 0);
});

test("the complaint speaks Verbal::Tired on the pass its delay reaches zero (:3225–3230)", () => {
	const { a, log } = scene({ fatigue: 2, conBonus: 1, luckMod: -1 });
	// a settled timestamp keeps this pass from re-rolling the delay
	a.Timers.lastRested = 99900;
	a.Timers.lastFatigueCheck = 99900;
	a.Timers.fatigueComplaintDelay = 1;
	a.updateFatigue();
	assert.deepEqual(log.verbals, [[Verbal.Tired, 2]], "VerbalConstant(Tired, SPECIAL_COUNT)");
	a.updateFatigue();
	assert.equal(log.verbals.length, 1, "the delay is zero now, so it stays quiet");
});
