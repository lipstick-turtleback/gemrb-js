// r1456 — pin the branch-reviewed IWD2 opcode handlers (all 50 formerly-unchecked
// "mechanically translated" markers in IWDOpcodes.js were branch-diffed against
// IWDOpcodes.cpp and re-marked reviewed). These tests exercise the handler law
// through the same ctx seam names boot.js's fxctx now wires (createUnsummonEffect,
// getListFrom2DA, summonCreature, checkIWDTargeting, seeCore, …).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { buildIwdOpcodes, FX_RESULT, IE, Point } from "../src/index.js";

const getDesc = (name) => buildIwdOpcodes().find((d) => d.name === name);

const mkTarget = (over = {}) => ({
	stats: { [IE.IE_STATE_ID]: 0, [IE.IE_HITPOINTS]: 20, [IE.IE_MAXHITPOINTS]: 20 },
	...over,
	getCurrentArea() {
		return this._area ?? null;
	},
	stateGet(mod) {
		return this.stats[IE.IE_STATE_ID] & mod;
	},
	stateSet(mod) {
		this.stats[IE.IE_STATE_ID] |= mod;
	},
	getStat(s) {
		return this.stats[s] ?? 0;
	},
	getSafeStat(s) {
		return this.stats[s] ?? 0;
	},
	setSpellState() {
		return false;
	},
	addProjectileImmunity(p) {
		this.immunities ??= [];
		this.immunities.push(p);
	},
	extstateSet() {},
	setOverlay() {},
	addPortraitIcon() {},
	setColorMod() {},
	setGradient() {},
	damage() {},
	getInternalFlag() {
		return 0;
	},
});

test("r1456 fx_entropy_shield reads the projectile list via ctx.getListFrom2DA (IWDOpcodes.cpp:2517–2537)", () => {
	const target = mkTarget();
	let askedFor = null;
	const ctx = {
		getListFrom2DA: (ref) => {
			askedFor = ref;
			return [301, 305];
		},
		hasFeature: () => false,
	};
	const desc = buildIwdOpcodes(ctx).find((d) => d.name === "EntropyShield");
	assert.ok(desc, "EntropyShield registered");
	const res = desc.fn(null, target, { Resource: "", Parameter2: 0 });
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(askedFor, "ENTROPY", "empty Resource defaults to ENTROPY (:2522–2524)");
	assert.deepEqual(target.immunities, [301, 305]);
});

test("r1456 fx_summon_ally/enemy build the unsummon effect and summon with EAM_ALLY/EAM_ENEMY (IWDOpcodes.cpp:2171–2186)", () => {
	const t = mkTarget();
	for (const [name, eam] of [
		["SummonAlly", 3], // EAM_ALLY (Interface.h:200)
		["SummonEnemy", 2], // EAM_ENEMY (Interface.h:199)
	]) {
		const calls = [];
		const ctx = {
			createUnsummonEffect: (fx) => ({ unsummon: true, src: fx.Resource }),
			summonCreature: (...args) => calls.push(args),
		};
		const desc = buildIwdOpcodes(ctx).find((d) => d.name === name);
		assert.ok(desc, `${name} registered`);
		const res = desc.fn({}, t, { Resource: "MONSTER", Resource2: "VVC", Pos: { x: 1, y: 2 } });
		assert.equal(res, FX_RESULT.NOT_APPLIED);
		assert.equal(calls.length, 1);
		const [res1, res2, owner, tgt, pos, mode, , newfx] = calls[0];
		assert.equal(res1, "MONSTER");
		assert.equal(res2, "VVC");
		assert.deepEqual(pos, { x: 1, y: 2 });
		assert.equal(mode, eam, "EAM_ALLY=3 / EAM_ENEMY=2");
		assert.deepEqual(newfx, { unsummon: true, src: "MONSTER" });
	}
});

test("r1456 fx_damage_reduction defaults Parameter1 = 5 * Parameter2 (IWDOpcodes.cpp:2844–2852)", () => {
	const desc = getDesc("DamageReductionIWD2") ?? getDesc("DamageReduction");
	assert.ok(desc);
	const fx = { Parameter1: 0, Parameter2: 3 };
	assert.equal(desc.fn(null, null, fx), FX_RESULT.APPLIED);
	assert.equal(fx.Parameter1, 15);
	const fx2 = { Parameter1: 7, Parameter2: 3 };
	desc.fn(null, null, fx2);
	assert.equal(fx2.Parameter1, 7, "explicit Parameter1 untouched");
});

test("r1456 fx_cleave stays dormant off FirstApply and re-swings on a seen enemy (IWDOpcodes.cpp:2924–2965)", () => {
	const ctx = {
		seeCore: () => true,
		withinPersonalRange: () => true,
		getGameTime: () => 1000,
		getDictionaryValue: () => 0,
		setDictionaryValue: () => {},
		displayRollStringName: () => {},
	};
	const desc = buildIwdOpcodes(ctx).find((d) => d.name === "Cleave");
	assert.ok(desc);
	const t = mkTarget();
	// dormant without FirstApply
	assert.equal(desc.fn(null, t, { FirstApply: false, Parameter1: 1 }), FX_RESULT.APPLIED);
	// no area → NOT_APPLIED
	assert.equal(desc.fn(null, t, { FirstApply: true, Parameter1: 1 }), FX_RESULT.NOT_APPLIED);
	// with area + seen enemy in range → PerformAttack path
	const enemy = { id: 77, Pos: new Point(10, 0) };
	t.Pos = new Point(0, 0);
	const calls = [];
	t._area = {
		getActorByGlobalID: (id) => (id === 77 ? enemy : null),
	};
	t.getStat = (s) => (s === IE.IE_EA ? 200 : 0); // evilcutoff → looks for EA_ALLY? no: EA<EVILCUTOFF → EA_ENEMY
	t.objects = { LastSeen: 77, LastTarget: 0, LastTargetPersistent: 0 };
	t.getWeaponRange = () => 30;
	t.faceTarget = () => {};
	t.performAttack = (time) => calls.push(time);
	t.Timers = {};
	t.ToHit = { GetTotal: () => 12 };
	const fx = { FirstApply: true, Parameter1: 2 };
	assert.equal(desc.fn(null, t, fx, ctx), FX_RESULT.APPLIED);
	assert.equal(t.attackcount, 2, "attackcount reset to Parameter1 (:2945)");
	assert.deepEqual(calls, [1000], "PerformAttack(GameTime) (:2950)");
	assert.equal(t.objects.LastTarget, 77);
});
