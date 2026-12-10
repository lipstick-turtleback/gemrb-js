// r1591 — verify fx_area_effect (IWDOpcodes.cpp:2424–2476) and
// fx_projectile_use_effect_list (:2666–2695) in plugins/IWDOpcodes/IWDOpcodes.js against
// upstream. area_effect: dead target → NOT_APPLIED; map from target else game's current;
// no map → REPEAT?APPLIED:NOT_APPLIED; FirstApply → Parameter3 = (Parameter3 || 1) *
// defaultTicksPerSec, Parameter4 = 0; Parameter4 >= gameTime → APPLIED (no-op this tick);
// else Parameter4 = gameTime + Parameter3; spell = GetSpell(Resource) (copy); queue =
// spell.GetEffectBlock(Owner, Pos, 0, CasterLevel); queue.SetOwner(Owner);
// AffectAllInRange(map, Pos, 0, 0, Parameter1/16, Parameter2&AE_TARGETEXCL ? target : null);
// return REPEAT ? APPLIED : NOT_APPLIED. projectile_use_effect_list: !owner or !map →
// NOT_APPLIED; spell by Resource; pro = GetProjectileByIndex(Parameter2); if pro:
// SetEffects(GetEffectBlock(Owner, Pos, 0, CasterLevel, Parameter2)), SetCaster(CasterID,
// CasterLevel), map->AddProjectile(pro, Pos, target ? target.globalID : Pos, false);
// always returns NOT_APPLIED.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { buildIwdOpcodes, FX_RESULT, IE } from "../src/index.js";

const areaFx = (ctx) => buildIwdOpcodes(ctx).find((d) => d.name === "AreaEffect");
const pulFx = (ctx) => buildIwdOpcodes(ctx).find((d) => d.name === "ProjectileUseEffectList");

const AE_REPEAT = 1;
const AE_TARGETEXCL = 2;

function mkSpell(effectBlockArgs) {
	return {
		clone() {
			return this;
		},
		getEffectBlock(...a) {
			effectBlockArgs.push(a);
			return {
				tag: "QUEUE",
				setOwner(o) {
					this.owner = o;
				},
				affectAllInRange(...b) {
					this.range = b;
				},
			};
		},
	};
}

test("DUR-2: repeating area effects wrap their deadline and release each spell lookup (IWDOpcodes.cpp:2444–2473)", () => {
	const blocks = [];
	const spell = mkSpell(blocks);
	const releases = [];
	const game = { gameTime: 0xfffffffa, getCurrentArea: () => ({}) };
	const handler = areaFx({
		getGame: () => game,
		defaultTicksPerSec: 15,
		getSpell: () => spell,
		freeSpell: (_spell, ref, remove) => releases.push([ref, remove]),
		makeQueue: () => ({}),
		applyEffectQueue: () => {},
	});
	const record = {
		FirstApply: true,
		Parameter1: 160,
		Parameter2: AE_REPEAT,
		Parameter3: 0x11111112,
		Parameter4: 0,
		Resource: "ARSPL",
		Pos: { x: 0, y: 0 },
		CasterLevel: 1,
	};
	assert.equal(handler.fn(null, null, record), FX_RESULT.APPLIED);
	assert.equal(record.Parameter3, 14);
	assert.equal(record.Parameter4, 8);
	record.FirstApply = false;
	game.gameTime = 8;
	handler.fn(null, null, record);
	assert.equal(blocks.length, 1, "the deadline itself is still gated");
	game.gameTime = 9;
	handler.fn(null, null, record);
	assert.equal(blocks.length, 2);
	assert.deepEqual(releases, [
		["ARSPL", false],
		["ARSPL", false],
	]);
});

test("r1591: fx_area_effect — dead gate, map fallback, repeat timing, AffectAllInRange (:2427–2475)", () => {
	const blockArgs = [];
	const spell = mkSpell(blockArgs);
	let gameTime = 1000;
	const game = { gameTime, getCurrentArea: () => "GAMEMAP" };
	const map = { tag: "MAP" };
	const ctx = {
		getGame: () => game,
		defaultTicksPerSec: 15,
		getGameTime: () => gameTime,
		getSpell: (ref) => (ref === "ARSPL" ? spell : null),
		makeQueue: () => ({}),
		applyEffectQueue: () => {},
	};

	// dead target → NOT_APPLIED
	const dead = { stateGet: (m) => m, getCurrentArea: () => map };
	assert.equal(
		areaFx(ctx).fn(null, dead, {
			Parameter2: AE_REPEAT,
			Resource: "ARSPL",
			Pos: { x: 1, y: 2 },
			CasterLevel: 5,
		}),
		FX_RESULT.NOT_APPLIED,
		"STATE_DEAD → NOT_APPLIED (:2431–2433)",
	);

	// no map at all → REPEAT ? APPLIED : NOT_APPLIED
	const noMapGame = { gameTime: 0, getCurrentArea: () => null };
	const ctxNoMap = { ...ctx, getGame: () => noMapGame };
	assert.equal(
		areaFx(ctxNoMap).fn(null, null, {
			Parameter2: AE_REPEAT,
			Resource: "ARSPL",
			Pos: { x: 0, y: 0 },
		}),
		FX_RESULT.APPLIED,
		"no map + AE_REPEAT → APPLIED (:2439–2441)",
	);
	assert.equal(
		areaFx(ctxNoMap).fn(null, null, { Parameter2: 0, Resource: "ARSPL", Pos: { x: 0, y: 0 } }),
		FX_RESULT.NOT_APPLIED,
		"no map, no repeat → NOT_APPLIED",
	);

	// FirstApply: Parameter3 0 → 15; set → *15; Parameter4 = 0; then gameTime gate
	const target = { stateGet: () => 0, getCurrentArea: () => map };
	const fx1 = {
		FirstApply: true,
		Parameter2: AE_REPEAT,
		Parameter3: 0,
		Parameter4: 999,
		Resource: "ARSPL",
		Pos: { x: 3, y: 4 },
		CasterLevel: 7,
		Parameter1: 160,
	};
	assert.equal(areaFx(ctx).fn(null, target, fx1), FX_RESULT.APPLIED, "REPEAT → APPLIED after work");
	assert.equal(fx1.Parameter3, 15, "Parameter3 0 → defaultTicksPerSec (:2445–2447)");
	assert.equal(fx1.Parameter4, 1000 + 15, "Parameter4 = gameTime + Parameter3 (:2454)");
	assert.deepEqual(
		blockArgs[0].slice(0, 4),
		[null, { x: 3, y: 4 }, 0, 7],
		"GetEffectBlock(Owner, Pos, 0, CasterLevel) (:2466)",
	);
	const q = spell; // queue came from spell.getEffectBlock
	// affectAllInRange args: (map, Pos, 0, 0, Parameter1/16, excl?target:null)
	// (captured on the returned queue object — re-grab via a fresh call)
	const fx2 = {
		FirstApply: true,
		Parameter2: AE_TARGETEXCL,
		Parameter3: 2,
		Parameter4: 0,
		Resource: "ARSPL",
		Pos: { x: 9, y: 9 },
		CasterLevel: 3,
		Parameter1: 160,
	};
	let capturedQueue = null;
	const spell2 = {
		clone() {
			return this;
		},
		getEffectBlock() {
			capturedQueue = {
				setOwner(o) {
					this.owner = o;
				},
				affectAllInRange(...b) {
					this.range = b;
				},
			};
			return capturedQueue;
		},
	};
	const ctx2 = { ...ctx, getSpell: () => spell2 };
	// Parameter4 was reset to 0 by FirstApply, gameTime 1000 → proceeds
	assert.equal(
		areaFx(ctx2).fn(null, target, fx2),
		FX_RESULT.NOT_APPLIED,
		"no REPEAT → NOT_APPLIED after work (:2474–2475)",
	);
	assert.equal(fx2.Parameter3, 30, "Parameter3 2 → 2*15 (:2448–2449)");
	assert.deepEqual(
		capturedQueue.range,
		[map, { x: 9, y: 9 }, 0, 0, 10, target],
		"AffectAllInRange(map, Pos, 0, 0, P1/16, TARGETEXCL→target) (:2469)",
	);
	assert.equal(capturedQueue.owner, null, "SetOwner(Owner=null)");

	// timing gate: Parameter4 >= gameTime → APPLIED without work
	gameTime = 2000;
	const fx3 = {
		FirstApply: false,
		Parameter2: AE_REPEAT,
		Parameter3: 15,
		Parameter4: 2001,
		Resource: "ARSPL",
		Pos: { x: 0, y: 0 },
	};
	const before = blockArgs.length;
	assert.equal(
		areaFx(ctx).fn(null, target, fx3),
		FX_RESULT.APPLIED,
		"Parameter4 >= gameTime → APPLIED (:2456–2457)",
	);
	assert.equal(blockArgs.length, before, "no spell work this tick");

	// missing spell → NOT_APPLIED
	const fx4 = {
		FirstApply: true,
		Parameter2: AE_REPEAT,
		Parameter3: 0,
		Parameter4: 0,
		Resource: "NOPE",
		Pos: { x: 0, y: 0 },
	};
	assert.equal(
		areaFx(ctx).fn(null, target, fx4),
		FX_RESULT.NOT_APPLIED,
		"missing spell → NOT_APPLIED (:2460–2462)",
	);
});

test("r1591: fx_projectile_use_effect_list — owner/map gates, projectile spawn, NOT_APPLIED (:2668–2694)", () => {
	const blockArgs = [];
	const spell = {
		clone() {
			return this;
		},
		getEffectBlock(...a) {
			blockArgs.push(a);
			return { tag: "FXQ" };
		},
	};
	const pro = {
		effects: null,
		caster: null,
		setEffects(q) {
			this.effects = q;
		},
		setCaster(id, lvl) {
			this.caster = [id, lvl];
		},
	};
	const added = [];
	const map = { addProjectile: (...a) => added.push(a) };
	const owner = { getCurrentArea: () => map };
	const target = { getGlobalID: () => "TGT9" };
	const ctx = {
		getSpell: (ref) => (ref === "PSPL" ? spell : null),
		getProjectileByIndex: (i) => (i === 42 ? pro : null),
		makeQueue: () => ({}),
		applyEffectQueue: () => {},
	};
	const fx = {
		Resource: "PSPL",
		Parameter2: 42,
		Pos: { x: 5, y: 6 },
		CasterID: 77,
		CasterLevel: 9,
	};

	// no owner → NOT_APPLIED
	assert.equal(
		pulFx(ctx).fn(null, target, fx),
		FX_RESULT.NOT_APPLIED,
		"!Owner → NOT_APPLIED (:2671–2673)",
	);
	// owner without area → NOT_APPLIED
	assert.equal(
		pulFx(ctx).fn({ getCurrentArea: () => null }, target, fx),
		FX_RESULT.NOT_APPLIED,
		"!map → NOT_APPLIED (:2674–2676)",
	);
	// happy path
	assert.equal(
		pulFx(ctx).fn(owner, target, fx),
		FX_RESULT.NOT_APPLIED,
		"always NOT_APPLIED (:2694)",
	);
	assert.deepEqual(
		blockArgs[0].slice(0, 4),
		[owner, { x: 5, y: 6 }, 0, 9],
		"GetEffectBlock(Owner, Pos, 0, CasterLevel, Parameter2) (:2684)",
	);
	assert.equal(blockArgs[0][4], 42, "header index Parameter2 passed (:2684)");
	assert.deepEqual(pro.effects, { tag: "FXQ" }, "SetEffects (:2683)");
	assert.deepEqual(pro.caster, [77, 9], "SetCaster(CasterID, CasterLevel) (:2685)");
	assert.deepEqual(
		added[0],
		[pro, { x: 5, y: 6 }, "TGT9", false],
		"AddProjectile(pro, Pos, target globalID, false) (:2687–2688)",
	);

	// no target → origin as target
	const added2 = [];
	const map2 = { addProjectile: (...a) => added2.push(a) };
	const ctx2 = { ...ctx };
	pulFx(ctx2).fn({ getCurrentArea: () => map2 }, null, fx);
	assert.deepEqual(
		added2[0].slice(1, 3),
		[
			{ x: 5, y: 6 },
			{ x: 5, y: 6 },
		],
		"no target → AddProjectile(pro, Pos, Pos) (:2690)",
	);

	// unknown projectile index → NOT_APPLIED, nothing spawned
	assert.equal(pulFx(ctx).fn(owner, target, { ...fx, Parameter2: 99 }), FX_RESULT.NOT_APPLIED);
	assert.equal(added.length, 1, "no extra projectile");
});
