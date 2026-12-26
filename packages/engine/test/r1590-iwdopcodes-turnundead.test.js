// r1590 — verify fx_turn_undead2 (IWDOpcodes.cpp:1566–1642) and fx_turn_undead3
// (:1646–1700) in plugins/IWDOpcodes/IWDOpcodes.js against upstream. turn_undead2:
// FirstApply → play "ACT_06"; SetSpellState(SS_TURNED); Parameter2==4 (undead ward) →
// caster LuckyRoll(1,20,1)+CHR bonus, levelMod (C++ trunc toward zero), maxTurnableLevel =
// Clamp(TURNUNDEADLEVEL+levelMod, 0, 50); < CLASSLEVELSUM → RESOURCE token + ResResisted +
// NOT_APPLIED; else Parameter2 = evil ? (CasterLevel<=sum*2) : that+2, then the mode switch:
// 0 command → Opcode=ResolveEffect("ControlUndead"), Parameter2=4, COMMANDED msg, turnedby
// trigger; 1 rebuke → SS_REBUKED + (FirstApply: trigger + REBUKED msg) + AC.HandleFxBonus(-2,
// TimingMode==INSTANT_PERMANENT); 2 destroy → LastDamageType |= DAMAGE_CHUNKING + Die(owner);
// 3 panic → (FirstApply: trigger + TURNED msg) + Panic(owner, RunAway); default →
// Turn(owner, Parameter1 || owner TURNUNDEADLEVEL). turn_undead3: target must be an Actor
// with an area; check = LuckyRoll(1,20,1)+CHR; maxTurnableLevel = TURNUNDEADLEVEL+levelMod;
// maxTurnedLevels = LuckyRoll(2,6,2)+CHR (+2 if ImprovedTurning feat, never decremented —
// upstream bug kept); radius actors (GA_NO_SELF|NO_DEAD|NO_LOS|NO_UNSCHEDULED, range/2);
// skip non-undead or already SS_TURNED; skip if either level check fails; spell = evil →
// EffTU2/EffTU1, else EffTU4/EffTU3 by turnUndeadStat < levelSum*2; ApplySpell(spell,
// subTarget, target, turnUndeadStat).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { getTokenDictionary, resetDictionaries } from "../src/core/Interface.js";
import { Actor, PanicMode } from "../src/core/Scriptable/Actor.js";
import { TRIGGER, TriggerEntry } from "../src/core/Scriptable/Scriptable.js";
import { DAMAGE } from "../src/includes/damages.js";
import { Feat } from "../src/includes/ie_feats.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { buildIwdOpcodes, FX_RESULT, GUIColors, HCStrings, IE, ieStrRef } from "../src/index.js";

const tu2 = (ctx) => buildIwdOpcodes(ctx).find((d) => d.name === "TurnUndead2");
const tu3 = (ctx) => buildIwdOpcodes(ctx).find((d) => d.name === "TurnUndead3");

function mkCtx(over = {}) {
	const calls = { sounds: [], strings: [], consts: [], dict: [], resolved: [], spells: [] };
	const ctx = {
		playSound: (s) => calls.sounds.push(s),
		displayStringName: (...a) => calls.strings.push(a),
		displayConstantStringName: (...a) => calls.consts.push(a),
		resolveEffect: (r) => (calls.resolved.push(r), 999),
		applySpell: (...a) => calls.spells.push(a),
		...over,
	};
	return { ctx, calls };
}

function mkActor(over = {}) {
	const a = new Actor({});
	Object.assign(a, over);
	return a;
}

test("r1590: fx_turn_undead2 — modes 0..3 + default Turn (:1567–1641)", () => {
	const owner = mkActor({ getGlobalID: () => "OWN1" });
	owner.getStat = () => 7;

	// mode 0: command → ControlUndead opcode, Parameter2=4, COMMANDED, turnedby
	{
		const { ctx, calls } = mkCtx();
		const target = mkActor({});
		const triggers = [];
		target.setSpellState = (s) => (target.ss = s);
		target.addTrigger = (t) => triggers.push(t);
		const fx = {
			FirstApply: true,
			Parameter2: 0,
			Parameter1: 0,
			CasterLevel: 10,
			SourceRef: "SPL",
		};
		assert.equal(tu2(ctx).fn(owner, target, fx), FX_RESULT.APPLIED);
		assert.deepEqual(calls.sounds, ["ACT_06"], "FirstApply → ACT_06 (:1568–1570)");
		assert.equal(target.ss, OpcodeParams.SS_TURNED, "SetSpellState(SS_TURNED) (:1571)");
		assert.equal(fx.Opcode, 999);
		assert.deepEqual(calls.resolved, ["ControlUndead"]);
		assert.equal(fx.Parameter2, 4);
		assert.deepEqual(calls.strings[0].slice(0, 2), [ieStrRef.COMMANDED, GUIColors.WHITE]);
		assert.equal(triggers[0].triggerID, TRIGGER.turnedby);
		assert.equal(triggers[0].param1, "OWN1");
	}

	// mode 1: rebuke — SS_REBUKED, FirstApply trigger+msg, AC bonus -2 with permanent flag
	{
		const { ctx, calls } = mkCtx();
		const target = mkActor({});
		const triggers = [];
		let ss = null;
		let acBonus = null;
		target.setSpellState = (s) => (ss = s);
		target.addTrigger = (t) => triggers.push(t);
		target.AC = { HandleFxBonus: (v, perm) => (acBonus = [v, perm]) };
		const fx = { FirstApply: true, Parameter2: 1, TimingMode: FX_DURATION.INSTANT_PERMANENT };
		tu2(ctx).fn(owner, target, fx);
		assert.equal(ss, OpcodeParams.SS_REBUKED);
		assert.equal(triggers.length, 1);
		assert.deepEqual(calls.strings[0].slice(0, 2), [ieStrRef.REBUKED, GUIColors.WHITE]);
		assert.deepEqual(acBonus, [-2, true], "HandleFxBonus(-2, INSTANT_PERMANENT) (:1614)");

		// non-first-apply: no trigger/msg, bonus not permanent
		const t2 = mkActor({});
		t2.AC = { HandleFxBonus: (v, perm) => (acBonus = [v, perm]) };
		const c2 = mkCtx();
		tu2(c2.ctx).fn(owner, t2, { FirstApply: false, Parameter2: 1, TimingMode: 5 });
		assert.deepEqual(acBonus, [-2, false]);
		assert.equal(c2.calls.strings.length, 0);
	}

	// mode 2: destroy — chunking damage + Die(owner)
	{
		const { ctx } = mkCtx();
		const target = mkActor({});
		let died = null;
		target.LastDamageType = 0;
		target.die = (o) => (died = o);
		const fx = { FirstApply: false, Parameter2: 2 };
		tu2(ctx).fn(owner, target, fx);
		assert.ok(target.LastDamageType & DAMAGE.DAMAGE_CHUNKING, "DAMAGE_CHUNKING (:1620)");
		assert.equal(died, owner, "Die(Owner) (:1621)");
	}

	// mode 3: panic — TURNED msg + Panic(owner, RunAway)
	{
		const { ctx, calls } = mkCtx();
		const target = mkActor({});
		let panicArgs = null;
		target.panic = (o, m) => (panicArgs = [o, m]);
		tu2(ctx).fn(owner, target, { FirstApply: true, Parameter2: 3 });
		assert.deepEqual(calls.strings[0].slice(0, 2), [ieStrRef.TURNED, GUIColors.WHITE]);
		assert.deepEqual(panicArgs, [owner, PanicMode.RunAway], "Panic(Owner, RunAway) (:1627)");
	}

	// default: Parameter1 → Turn(owner, Parameter1); else owner's TURNUNDEADLEVEL
	{
		const { ctx } = mkCtx();
		const target = mkActor({});
		const turns = [];
		target.turn = (o, lvl) => turns.push(lvl);
		tu2(ctx).fn(owner, target, { FirstApply: false, Parameter2: 9, Parameter1: 13 });
		tu2(ctx).fn(owner, target, { FirstApply: false, Parameter2: 9, Parameter1: 0 });
		assert.deepEqual(
			turns,
			[13, 7],
			"Parameter1 else owner GetStat(IE_TURNUNDEADLEVEL) (:1631–1638)",
		);
	}
});

test("r1590: fx_turn_undead2 — Parameter2==4 ward: level check, ResResisted, mode remap (:1574–1591)", () => {
	// caster level 10 + CHR bonus 0, roll 20 → check 21 → levelMod = trunc(11/3) = 3 → max = min(50, 10+3) = 13
	const caster = mkActor({});
	caster.luckyRoll = () => 20;
	caster.getAbilityBonus = () => 0;
	caster.getStat = (s) => (s === IE.IE_TURNUNDEADLEVEL ? 10 : 0);
	caster.getStat = (s) => (s === IE.IE_TURNUNDEADLEVEL ? 10 : s === IE.IE_ALIGNMENT ? 0x22 : 0); // good

	// target levelSum 20 > 13 → resisted
	{
		resetDictionaries(); // the token store is process-wide (Interface.h)
		const { ctx, calls } = mkCtx({ getCasterObject: () => caster });
		const target = mkActor({});
		target.getStat = (s) => (s === IE.IE_CLASSLEVELSUM ? 20 : 0);
		target.setSpellState = () => {};
		const fx = { FirstApply: false, Parameter2: 4, CasterLevel: 10, SourceRef: "WARD" };
		assert.equal(
			tu2(ctx).fn(null, target, fx),
			FX_RESULT.NOT_APPLIED,
			"maxTurnable 13 < 20 → NOT_APPLIED (:1584–1588)",
		);
		// IWDOpcodes.cpp:1584 writes the *token* dictionary (`core->GetTokenDictionary()`), the store
		// `<RESOURCE>` expands from — wave 19 W19-S4-06; the GUI dictionary is not touched.
		assert.equal(getTokenDictionary().get("RESOURCE"), "WARD");
		assert.deepEqual(calls.consts[0].slice(0, 2), [HCStrings.ResResisted, GUIColors.WHITE]);
	}

	// target levelSum 5 ≤ 13, caster good, CasterLevel 10 <= 5*2=10 → Parameter2 = 0+2 = 2 → destroy path
	{
		const { ctx } = mkCtx({ getCasterObject: () => caster });
		const owner = mkActor({ getGlobalID: () => "O1" });
		const target = mkActor({});
		target.getStat = (s) => (s === IE.IE_CLASSLEVELSUM ? 5 : 0);
		target.setSpellState = () => {};
		let died = false;
		target.die = () => (died = true);
		target.LastDamageType = 0;
		const fx = { FirstApply: false, Parameter2: 4, CasterLevel: 11, SourceRef: "WARD" };
		assert.equal(tu2(ctx).fn(owner, target, fx), FX_RESULT.APPLIED);
		assert.equal(
			fx.Parameter2,
			2,
			"good caster, CasterLevel 11 > sum*2=10 → 0+2=2 (destroy) (:1590–1591)",
		);
		assert.ok(died && target.LastDamageType & DAMAGE.DAMAGE_CHUNKING, "fell through to mode 2");
	}

	// evil caster → Parameter2 = (CasterLevel <= sum*2) ? 1 : 0
	{
		const evilCaster = mkActor({});
		evilCaster.luckyRoll = () => 20;
		evilCaster.getAbilityBonus = () => 0;
		evilCaster.getStat = (s) =>
			s === IE.IE_TURNUNDEADLEVEL ? 10 : s === IE.IE_ALIGNMENT ? 0x23 : 0; // evil
		const { ctx, calls } = mkCtx({ getCasterObject: () => evilCaster });
		const target = mkActor({});
		target.getStat = (s) => (s === IE.IE_CLASSLEVELSUM ? 5 : 0);
		target.setSpellState = () => {};
		target.AC = { HandleFxBonus: () => {} };
		const fx = { FirstApply: false, Parameter2: 4, CasterLevel: 20, SourceRef: "WARD" }; // 20 > 10 → remap 0 (command)
		const owner = mkActor({ getGlobalID: () => "O2" });
		target.addTrigger = () => {};
		tu2(ctx).fn(owner, target, fx);
		// evil remap gave 0 → fell into case 0, which rewrites Parameter2=4 and sets the opcode
		assert.equal(
			fx.Opcode,
			999,
			"evil, CasterLevel>sum*2 → remap 0 → command mode (:1589, :1600–1603)",
		);
		assert.equal(fx.Parameter2, 4, "case 0 rewrites Parameter2=4");
		assert.deepEqual(calls.strings[0].slice(0, 2), [ieStrRef.COMMANDED, GUIColors.WHITE]);
	}
});

test("r1590: fx_turn_undead3 — radius scan, level gates, spell choice, no per-target decrement (:1648–1699)", () => {
	const turner = mkActor({});
	turner.Pos = { x: 0, y: 0 };
	turner.luckyRoll = (n) => (n === 1 ? 20 : 2); // check 21+1, 2d6+2 = 4 (+2 feat = 6)
	turner.getAbilityBonus = () => 1; // CHR bonus 1 → check 22, levelMod 4; maxTurned 2+1+2=5 (feat load-bearing)
	let stats = { [IE.IE_TURNUNDEADLEVEL]: 10, [IE.IE_ALIGNMENT]: 0x22 };
	turner.getStat = (s) => stats[s] ?? 0;
	turner.hasFeat = (f) => f === Feat.ImprovedTurning;
	turner.getVisualRange = () => 100;
	const undead5 = mkActor({}); // levelSum 5, undead
	undead5.getStat = (s) => (s === IE.IE_GENERAL ? 4 : s === IE.IE_CLASSLEVELSUM ? 5 : 0);
	undead5.hasSpellState = () => false;
	const undead20 = mkActor({}); // levelSum 20 > maxTurnable 13 → skipped
	undead20.getStat = (s) => (s === IE.IE_GENERAL ? 4 : s === IE.IE_CLASSLEVELSUM ? 20 : 0);
	undead20.hasSpellState = () => false;
	const turned = mkActor({}); // already SS_TURNED → skipped
	turned.getStat = (s) => (s === IE.IE_GENERAL ? 4 : s === IE.IE_CLASSLEVELSUM ? 1 : 0);
	turned.hasSpellState = (s) => s === OpcodeParams.SS_TURNED;
	const alive = mkActor({}); // not undead → skipped
	alive.getStat = (s) => (s === IE.IE_GENERAL ? 1 : 0);
	alive.hasSpellState = () => false;
	let radiusArgs = null;
	const area = {
		getAllActorsInRadius: (pos, flags, range, exclude) => {
			radiusArgs = [pos, flags, range, exclude];
			return [undead5, undead20, turned, alive];
		},
	};
	turner.getCurrentArea = () => area;

	const { ctx, calls } = mkCtx();
	assert.equal(tu3(ctx).fn(null, turner, {}), FX_RESULT.APPLIED);
	assert.deepEqual(
		radiusArgs.slice(1),
		[GA.NO_SELF | GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED, 50, turner],
		"flags + visualRange/2 (:1672–1676)",
	);
	// maxTurnable = 10 + trunc((22-10)/3)=4 → 14; maxTurned = 2+1 +2(feat) = 5; undead5 sum 5 passes both
	// turnUndeadStat 10 < 5*2=10? no → good caster → EffTU3
	assert.deepEqual(
		calls.spells,
		[["EffTU3", undead5, turner, 10]],
		"good, stat>=sum*2 → EffTU3 (:1693–1696, :1698)",
	);

	// evil turner, stat < sum*2 → EffTU2
	stats = { [IE.IE_TURNUNDEADLEVEL]: 4, [IE.IE_ALIGNMENT]: 0x23 };
	turner.luckyRoll = (n) => (n === 1 ? 20 : 2); // maxTurnable = 4 + 4 = 8 ≥ 5; maxTurned 5 ≥ 5
	const c2 = mkCtx();
	tu3(c2.ctx).fn(null, turner, {});
	assert.deepEqual(
		c2.calls.spells[0],
		["EffTU2", undead5, turner, 4],
		"evil, stat 4 < 10 → EffTU2 (:1690–1691)",
	);

	// no area → NOT_APPLIED
	const noArea = mkActor({});
	noArea.getCurrentArea = () => null;
	const c3 = mkCtx();
	assert.equal(
		tu3(c3.ctx).fn(null, noArea, {}),
		FX_RESULT.NOT_APPLIED,
		"no area → NOT_APPLIED (:1653–1654)",
	);
});
