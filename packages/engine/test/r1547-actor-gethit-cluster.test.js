// r1547 — verify the hit/disruption cluster in Actor.js against upstream Actor.cpp:
// GetHit (:4116–4139, damage stance + BEING_HIT VB/sound unless immobile/REALLYDIED/
// killingBlow; STATE_SLEEP wake guard EXTSTATE_NO_WAKEUP|DOESNT_AWAKEN_ON_DAMAGE or
// SS_NOAWAKE → return, else CureSleep fx; CheckSpellDisruption → InterruptCasting),
// CheckSpellDisruption (:4144–4200, SIMPLE_DISRUPTION / EE concentr CHECK_MODE 0–4+
// default / 3ed concentration), GetHpAdjustment (:6137–6173, player-class + dead-on-load
// guard, TNO max(F/M/T) fighter bonus, warrior vs normal CON bonus, anti-kill clamp),
// IsReverseToHit (:9973–9976).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { Actor, GameData, GFFlags, IE, IE_ANI } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1547: GetHit — damage stance + VB, sleep wake guard, disruption flag (:4116–4139)", () => {
	const mk = (over = {}) => {
		const a = mkActor({
			gameData: { getVBData: () => 2 },
			playSound: (...args) => (a._played = args),
		});
		a.immobile = () => false;
		a.InternalFlags = 0;
		a.objects = { LastSpellTarget: null, LastTargetPos: { isInvalid: () => true } };
		const stances = [];
		a.setStance = (s) => stances.push(s);
		a.verbalConstant = () => true; // VB played, no fallback sound
		a.checkSpellDisruption = () => false;
		a._stances = stances;
		return Object.assign(a, over);
	};

	// normal hit → DAMAGE stance
	let a = mk();
	a.getHit(5, false);
	assert.deepEqual(a._stances, [IE_ANI.DAMAGE], "SetStance(IE_ANI_DAMAGE) (:4120)");

	// killingBlow / immobile / REALLYDIED → no stance
	a = mk();
	a.getHit(5, true);
	assert.equal(a._stances.length, 0, "killingBlow → no stance (:4119)");
	a = mk({ immobile: () => true });
	a.getHit(5, false);
	assert.equal(a._stances.length, 0);
	a = mk();
	a.InternalFlags = IF.REALLYDIED;
	a.getHit(5, false);
	assert.equal(a._stances.length, 0, "REALLYDIED → no stance");

	// VB fallback sound when verbalConstant fails
	a = mk();
	a.verbalConstant = () => false;
	a.getSoundFromFile = (sound) => (sound.ref = "DAMAGE01");
	a.Pos = { x: 1, y: 2 };
	a.getHit(5, false);
	assert.deepEqual(
		a._played,
		["DAMAGE01", a.Pos, 3, 17],
		"GetSoundFromFile + Play(sound, Spatial, Monster, Pos) (:4123–4125)",
	);

	// sleeping, no wake-block → CureSleep fx added
	a = mk();
	a.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
	a.Modified[IE.IE_EXTSTATE_ID] = 0;
	a.hasSpellState = () => false;
	const fxs = [];
	a.fxqueue = { createEffect: (...args) => ({ fx: args }), addEffect: (fx) => fxs.push(fx) };
	a.services.fxCureSleepRef = "CURE_SLEEP";
	a.getHit(5, false);
	assert.equal(fxs.length, 1, "CureSleep created+added (:4131–4134)");
	assert.equal(fxs[0].fx[0], "CURE_SLEEP");

	// sleeping with NO_WAKEUP extstate → early return, NO cure fx
	a = mk();
	a.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
	a.Modified[IE.IE_EXTSTATE_ID] = IE.EXTSTATE_NO_WAKEUP;
	a.hasSpellState = () => false;
	a.fxqueue = { createEffect: () => ({}), addEffect: (fx) => fxs.push(fx) };
	let fxs2 = [];
	a.fxqueue.addEffect = (fx) => fxs2.push(fx);
	a.getHit(5, false);
	assert.equal(fxs2.length, 0, "EXTSTATE_NO_WAKEUP → return before CureSleep (:4129)");

	// sleeping with SS_NOAWAKE spell state → return
	a = mk();
	a.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
	a.Modified[IE.IE_EXTSTATE_ID] = 0;
	a.hasSpellState = (s) => s === OpcodeParams.SS_NOAWAKE;
	fxs2 = [];
	a.fxqueue = { createEffect: () => ({}), addEffect: (fx) => fxs2.push(fx) };
	a.getHit(5, false);
	assert.equal(fxs2.length, 0, "SS_NOAWAKE → return (:4129)");

	// disruption → InterruptCasting
	a = mk();
	a.checkSpellDisruption = () => true;
	a.getHit(5, false);
	assert.equal(
		a.InterruptCasting,
		true,
		"CheckSpellDisruption(damage) → InterruptCasting (:4137–4138)",
	);
});

test("r1547: CheckSpellDisruption — not casting / SIMPLE / EE modes / 3ed concentration (:4144–4200)", () => {
	const mkCaster = (features, mode = 0, roll = 10) => {
		const a = mkActor({
			getSpell: () => ({ SpellLevel: 3 }),
			hasFeature: (f) => features.includes(f),
			gameData: {
				loadTable: (n) =>
					n === "concentr"
						? { queryFieldSigned: (c, r) => (c === "CHECK_MODE" && r === "VALUE" ? mode : 0) }
						: null,
			},
		});
		a.objects = { LastSpellTarget: {}, LastTargetPos: { isInvalid: () => false } };
		a.SpellResRef = "SPWI101";
		a.luckyRoll = () => roll;
		return a;
	};

	// not casting → false
	let a = mkActor({ getSpell: () => ({ SpellLevel: 3 }) });
	a.objects = { LastSpellTarget: null, LastTargetPos: { isInvalid: () => true } };
	assert.equal(
		a.checkSpellDisruption(5),
		false,
		"no LastSpellTarget + invalid pos → false (:4146–4149)",
	);
	// spell missing → false
	a = mkActor({ getSpell: () => null });
	a.objects = { LastSpellTarget: {}, LastTargetPos: { isInvalid: () => false } };
	a.SpellResRef = "GONE";
	assert.equal(a.checkSpellDisruption(5), false, "GetSpell null → false (:4153–4154)");

	// SIMPLE_DISRUPTION: roll < damage + level
	a = mkCaster([GFFlags.SIMPLE_DISRUPTION], 0, 7);
	assert.equal(a.checkSpellDisruption(5), true, "7 < 5+3 → disrupted (:4158)");
	a = mkCaster([GFFlags.SIMPLE_DISRUPTION], 0, 8);
	assert.equal(a.checkSpellDisruption(5), false, "8 !< 8");

	// EE CHECK_MODE 0 → always true; 1 → roll-1 < level+damage; 3 → roll-1 < level+15; default → true
	a = mkCaster([GFFlags.HAS_EE_EFFECTS], 0, 20);
	assert.equal(a.checkSpellDisruption(5), true, "CHECK_MODE 0 → true (:4165)");
	a = mkCaster([GFFlags.HAS_EE_EFFECTS], 1, 8);
	assert.equal(a.checkSpellDisruption(5), true, "mode 1: 7 < 3+5 (:4167)");
	a = mkCaster([GFFlags.HAS_EE_EFFECTS], 1, 9);
	assert.equal(a.checkSpellDisruption(5), false, "mode 1: 8 !< 8");
	a = mkCaster([GFFlags.HAS_EE_EFFECTS], 3, 18);
	assert.equal(a.checkSpellDisruption(5), true, "mode 3: 17 < 3+15=18 (:4170)");
	a = mkCaster([GFFlags.HAS_EE_EFFECTS], 99, 1);
	assert.equal(a.checkSpellDisruption(5), true, "unknown mode → default true (:4174)");
	// no concentr table → true
	a = mkCaster([GFFlags.HAS_EE_EFFECTS]);
	a.services.gameData = { loadTable: () => null };
	assert.equal(a.checkSpellDisruption(5), true, "no concentr.2da → true (:4161–4162)");

	// non-3ed without features → true
	a = mkCaster([], 0, 20);
	a.third = false;
	assert.equal(a.checkSpellDisruption(5), true, "!third → true (:4181–4183)");

	// 3ed concentration: roll + conc + bonus <= 10 + damage + level
	a = mkCaster([], 0, 10);
	a.third = true;
	a.getSkill = () => 5; // concentration
	a.hasFeat = () => false;
	a.getStat = (id) => (id === IE.IE_SPECFLAGS ? 0 : 0);
	assert.equal(a.checkSpellDisruption(5), true, "10+5+0=15 <= 10+5+3=18 → disrupted (:4197)");
	a.luckyRoll = () => 14;
	assert.equal(a.checkSpellDisruption(5), false, "14+5=19 > 18 → not disrupted");
	// SPECF_DRIVEN adds 10 concentration: 10 + (5+10) + 0 = 25 > 18 → NOT disrupted
	a.luckyRoll = () => 10;
	a.getStat = (id) => (id === IE.IE_SPECFLAGS ? IE.SPECF_DRIVEN : 0);
	assert.equal(a.checkSpellDisruption(5), false, "driven: 10+15 = 25 > 18 → not disrupted");
});

test("DSR-1: disruption releases the borrowed spell before reading the roll (Actor.cpp:4151–4158)", () => {
	const spell = { SpellLevel: 0xffffffff };
	const gameData = new GameData();
	gameData.SpellCache.setAt("SPWI101", spell);
	const actor = mkActor({
		getSpell: (ref, silent) => gameData.getSpell(ref, silent),
		freeSpell: (resource, ref, remove) => gameData.freeSpell(resource, ref, remove),
		hasFeature: (flag) => flag === GFFlags.SIMPLE_DISRUPTION,
	});
	actor.SpellResRef = "SPWI101";
	actor.objects.LastSpellTarget = 1;
	const counts = [];
	actor.luckyRoll = () => {
		counts.push(gameData.SpellCache.refCount("SPWI101"));
		return 1;
	};
	const disrupted = actor.checkSpellDisruption(1);
	assert.deepEqual(counts, [1]);
	assert.equal(disrupted, false, "the native int spell level is -1");
});

test("DSR-1: both EE Constitution checks read a negative stored stat (Actor.cpp:4170–4175)", () => {
	let checkMode = 2;
	const actor = mkActor({
		getSpell: () => ({ SpellLevel: 3 }),
		hasFeature: (flag) => flag === GFFlags.HAS_EE_EFFECTS,
		gameData: { loadTable: () => ({ queryFieldSigned: () => checkMode }) },
	});
	actor.SpellResRef = "SPWI101";
	actor.objects.LastSpellTarget = 1;
	actor.luckyRoll = () => 20;
	actor.setStat(IE.IE_CON, -3);
	assert.equal(actor.getStat(IE.IE_CON), 0xfffffffd);
	assert.equal(
		actor.checkSpellDisruption(20),
		true,
		"mode 2 uses the signed CON bonus vs level + 15",
	);
	checkMode = 4;
	assert.equal(
		actor.checkSpellDisruption(20),
		true,
		"mode 4 uses the signed CON bonus vs level + damage",
	);
});

test("r1547: GetHpAdjustment — guards, warrior/normal CON bonus, anti-kill clamp, TNO (:6137–6173)", () => {
	const services = {
		getConstitutionBonus: (stat, con) => (stat === "W" ? (con >= 15 ? 2 : 0) : 1),
		statConHpWarrior: "W",
		statConHpNormal: "N",
	};
	// not a player class → 0
	let a = mkActor(services, { [IE.IE_CON]: 16, [IE.IE_HITPOINTS]: 10 });
	a.hasPlayerClass = () => false;
	assert.equal(a.getHpAdjustment(3), 0, "!HasPlayerClass → 0 (:6144–6147)");

	// dead-on-load guard: STATE_DEAD + checkHP==2 → 0
	a = mkActor(services, {
		[IE.IE_CON]: 16,
		[IE.IE_HITPOINTS]: 10,
		[IE.IE_STATE_ID]: IE.STATE_DEAD,
	});
	a.hasPlayerClass = () => true;
	a.Timers = { checkHP: 2 };
	assert.equal(a.getHpAdjustment(3), 0, "_DEAD_STATES && checkHP==2 → 0 (:6146)");

	// warrior: fighter level 5 → warrior bonus 2 × mult
	a = mkActor(services, { [IE.IE_CON]: 16, [IE.IE_HITPOINTS]: 10 });
	a.hasPlayerClass = () => true;
	a.Timers = { checkHP: 0 };
	a.getFighterLevel = () => 5;
	a.getBarbarianLevel = () => 0;
	a.getRangerLevel = () => 0;
	a.getPaladinLevel = () => 0;
	assert.equal(a.getHpAdjustment(3), 6, "warrior CON16 → 2 × 3 (:6162–6166)");

	// non-warrior → normal bonus 1 × mult
	a.getFighterLevel = () => 0;
	assert.equal(a.getHpAdjustment(3), 3, "normal CON bonus (:6168)");

	// anti-kill clamp: HP + val*mult <= 0 → mult - HP
	a = mkActor(services, { [IE.IE_CON]: 16, [IE.IE_HITPOINTS]: 1 });
	a.hasPlayerClass = () => true;
	a.Timers = { checkHP: 0 };
	a.getFighterLevel = () => 5;
	a.getBarbarianLevel = a.getRangerLevel = a.getPaladinLevel = () => 0;
	assert.equal(
		a.getHpAdjustment(-1),
		-1 - 1,
		"1 + 2×(-1) = -1 ≤ 0 → return multiplier - HP (:6171–6172)",
	);

	// TNO: pstflags + SPECIFIC 2 → warrior bonus × max(F/M/T)
	a = mkActor(services, { [IE.IE_CON]: 16, [IE.IE_HITPOINTS]: 100, [IE.IE_SPECIFIC]: 2 });
	a.hasPlayerClass = () => true;
	a.Timers = { checkHP: 0 };
	a.svc = () => ({ pstflags: true });
	a.getFighterLevel = () => 4;
	a.getMageLevel = () => 9;
	a.getThiefLevel = () => 2;
	assert.equal(a.getHpAdjustment(2), 2 * 9, "TNO: fighter bonus × max(4,9,2) (:6153–6160)");
});

test("r1547: IsReverseToHit — plain ReverseToHit flag (:9973–9976)", () => {
	const a = mkActor();
	assert.equal(a.isReverseToHit(), 0);
	a.ReverseToHit = 1;
	assert.equal(a.isReverseToHit(), 1);
});
