// r1527 — verify the reviewed combat/equip action cluster in ActionLinks.js
// against upstream: AttackOneRound (Actions.cpp:5225–5255), AttackReevaluate
// (:5340–5388), ApplyDamage (:4943–4958, int1Parameter>>16 — signed int shift),
// Kill (:4023–4033), SwingOnce (:3359–3367), Hide (:6033–6043),
// EquipMostDamagingMelee/EquipRanged (:6718–6734).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { EQUIP } from "../src/core/Inventory.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { IE_ANI } from "../src/core/Scriptable/Movable.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_DOOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	pointParameter: new Point(0, 0),
	...o,
});

/** A stub actor good enough for the attack handlers + attackCore's immobile guard. */
function mkAttacker({ stopattack = false, useexit = false, immobile = true } = {}) {
	return {
		Type: ST_ACTOR,
		Pos: new Point(0, 0),
		objects: {},
		Timers: {},
		CurrentActionState: 0,
		CurrentActionTarget: 0,
		released: 0,
		internalFlags: (stopattack ? IF.STOPATTACK : 0) | (useexit ? IF.USEEXIT : 0) | IF.ACTIVE,
		getInternalFlag() {
			return this.internalFlags;
		},
		immobile() {
			return immobile;
		},
		getStat(id) {
			return id === IE.IE_PUPPETMASTERTYPE ? 0 : 0;
		},
		releaseCurrentAction() {
			this.released++;
		},
		getGlobalID() {
			return 11;
		},
	};
}

function mkTarget(type = ST_ACTOR, gid = 22) {
	return {
		Type: type,
		Pos: new Point(50, 0),
		getGlobalID() {
			return gid;
		},
		validTarget() {
			return true;
		},
	};
}

function rt({ stored = null, object = null, game = {} } = {}) {
	return {
		matching: {
			getStoredActorFromObject: () => stored,
			getScriptableFromObject: () => object,
			game: {
				time: { round_size: 100, defaultTicksPerSec: 15 },
				getActorByGlobalID: () => null,
				...game,
			},
		},
		hasFeature: () => false,
		log() {},
	};
}

test("r1527: AttackOneRound guards, round_size init and state countdown (:5197–5227)", () => {
	// non-actor sender: release
	const na = {
		releaseCurrentAction() {
			this.r = 1;
		},
	};
	h.attackoneround(na, act(), rt());
	assert.equal(na.r, 1);

	// null target / wrong-type target: release
	const a1 = mkAttacker();
	h.attackoneround(a1, act(), rt({ stored: null }));
	assert.equal(a1.released, 1);
	const a2 = mkAttacker();
	h.attackoneround(a2, act(), rt({ stored: { Type: 99 } }));
	assert.equal(a2.released, 1);

	// doors and containers are valid attack targets (not just actors)
	const a3 = mkAttacker();
	h.attackoneround(a3, act(), rt({ stored: mkTarget(ST_DOOR) }));
	assert.equal(a3.released, 1, "attackCore's immobile guard released once");
	assert.equal(
		a3.CurrentActionState,
		99,
		"init = round_size 100, then decremented (:5219,5225–5227)",
	);

	// STOPATTACK: release before any state init
	const a4 = mkAttacker({ stopattack: true });
	h.attackoneround(a4, act(), rt({ stored: mkTarget() }));
	assert.equal(a4.released, 1);
	assert.equal(a4.CurrentActionState, 0, "no init on the STOPATTACK path");

	// state <= 1 after attack: release again
	const a5 = mkAttacker();
	a5.CurrentActionState = 1;
	h.attackoneround(a5, act(), rt({ stored: mkTarget() }));
	assert.ok(a5.released >= 1);
});

test("r1527: AttackReevaluate revalidates the stored target and keys off int0/USEEXIT (:5340–5388)", () => {
	// state 0 → init from int0Parameter
	const a1 = mkAttacker();
	h.attackreevaluate(a1, act({ int0Parameter: 7 }), rt({ stored: mkTarget() }));
	assert.equal(a1.CurrentActionState, 7 - 1, "init from int0 then decremented (:5361,5385)");

	// existing state + invalid stored target → CurrentActionTarget cleared for re-grab
	const a2 = mkAttacker();
	a2.CurrentActionState = 5;
	a2.CurrentActionTarget = 999;
	const game = { getActorByGlobalID: () => null }; // stored target gone
	h.attackreevaluate(a2, act({ int0Parameter: 7 }), rt({ stored: mkTarget(), game }));
	assert.equal(a2.CurrentActionTarget, 0, "invalid current target cleared (:5349–5352)");
	assert.equal(a2.CurrentActionState, 4);

	// USEEXIT: early return, no decrement
	const a3 = mkAttacker({ useexit: true });
	a3.CurrentActionState = 5;
	h.attackreevaluate(a3, act({ int0Parameter: 7 }), rt({ stored: mkTarget() }));
	assert.equal(a3.CurrentActionState, 5, "IF_USEEXIT stops the normal flow (:5381–5383)");

	// state reaching 0 releases
	const a4 = mkAttacker();
	a4.CurrentActionState = 1;
	h.attackreevaluate(a4, act(), rt({ stored: mkTarget() }));
	assert.ok(a4.released >= 1, "released when state hits 0 (:5385–5387)");
});

test("r1527: ApplyDamage passes int0, int1>>16 (signed shift) and the damager (:4943–4958)", () => {
	const dmg = [];
	const damagee = {
		Type: ST_ACTOR,
		damage: (...a) => dmg.push(a),
	};
	const damager = { Type: ST_ACTOR };
	h.applydamage(
		damager,
		act({ int0Parameter: 12, int1Parameter: 0x00030000 }),
		rt({ object: damagee }),
	);
	assert.deepEqual(dmg, [[12, 3, damager]], "int1Parameter >> 16 extracts the damage type");

	// non-actor sender: damager falls back to the damagee itself (:4952–4954)
	dmg.length = 0;
	h.applydamage({ Type: 99 }, act({ int0Parameter: 5, int1Parameter: 0 }), rt({ object: damagee }));
	assert.deepEqual(dmg, [[5, 0, damagee]]);

	// signed shift parity: high bit set → negative, like C++ int >> 16
	dmg.length = 0;
	h.applydamage(damager, act({ int0Parameter: 1, int1Parameter: -1 }), rt({ object: damagee }));
	assert.deepEqual(
		dmg,
		[[1, -1, damager]],
		"int is signed (GameScript.h:195): >> 16 is arithmetic",
	);
});

test("r1527: Kill queues the Death effect as INSTANT_PERMANENT (:4023–4033)", () => {
	const added = [];
	const created = [];
	const fxdesc = { name: "Death", opcode: -1 };
	const target = {
		Type: ST_ACTOR,
		fxqueue: {
			svc: () => ({ resolveEffect: (q) => (assert.deepEqual(q, fxdesc), fxdesc) }),
			createEffect: (fx, a, b, dur) => (created.push([fx, a, b, dur]), { fx }),
			addEffect: (fx, flag) => added.push([fx, flag]),
		},
	};
	h.kill({}, act(), rt({ object: target }));
	assert.deepEqual(created, [[fxdesc, 0, 0, FX_DURATION.INSTANT_PERMANENT]]);
	assert.deepEqual(added, [[{ fx: fxdesc }, false]], "AddEffect(fx, false)");

	// non-actor target: logged refusal, no effect
	const logs = [];
	h.kill({}, act(), {
		matching: { getScriptableFromObject: () => ({ Type: ST_DOOR }) },
		log: (l, m) => logs.push(m),
	});
	assert.equal(added.length, 1);
	assert.ok(logs.some((m) => m.includes("target object not found")));
});

test("r1527: SwingOnce/Hide set stance, wait and stealth modal (:3359–3367, 6033–6043)", () => {
	const calls = [];
	const actor = {
		Type: ST_ACTOR,
		setStance: (s) => calls.push(["stance", s]),
		setWait: (w) => calls.push(["wait", w]),
		setModal: (m) => calls.push(["modal", m]),
		tryToHide: () => true,
	};
	h.swingonce(actor, act(), rt());
	assert.deepEqual(
		calls,
		[
			["stance", IE_ANI.ATTACK],
			["wait", 15],
		],
		"SetStance(ATTACK) + SetWait(defaultTicksPerSec)",
	);

	h.hide(actor, act(), rt());
	assert.deepEqual(calls[2], ["modal", Modal.Stealth], "successful hide enters stealth modal");

	const actor2 = {
		Type: ST_ACTOR,
		setModal: (m) => calls.push(["modal2", m]),
		tryToHide: () => false,
	};
	h.hide(actor2, act(), rt());
	assert.ok(!calls.some(([k]) => k === "modal2"), "failed hide sets no modal");

	// non-actor sender: no-op
	h.swingonce({ Type: 99 }, act(), rt());
	h.hide({ Type: 99 }, act(), rt());
});

test("r1527: EquipMostDamagingMelee/EquipRanged call EquipBestWeapon with the right mask (:6718–6734)", () => {
	const eq = [];
	const actor = { Type: ST_ACTOR, inventory: { equipBestWeapon: (mask) => eq.push(mask) } };
	h.equipmostdamagingmelee(actor, act(), rt());
	h.equipranged(actor, act(), rt());
	assert.deepEqual(eq, [EQUIP.MELEE, EQUIP.RANGED]);
	h.equipmostdamagingmelee({ Type: 99 }, act(), rt());
	assert.equal(eq.length, 2, "non-actor sender: no-op");
});

test("EQUIPWEAPON-1: in Icewind Dale II EquipWeapon leaves a held weapon alone, and bare hands take a bow first", () => {
	const masks = (game, { fists, bow = true }) => {
		const seen = [];
		const inventory = {
			fistsEquipped: () => fists,
			equipBestWeapon: (mask) => {
				seen.push(mask);
				return mask !== EQUIP.RANGED || bow;
			},
		};
		h.equipweapon({ Type: ST_ACTOR, inventory }, act(), { ...rt(), gameType: game });
		return seen;
	};
	assert.deepEqual(masks("iwd2", { fists: false }), [], "the archer keeps the bow");
	assert.deepEqual(masks("iwd2", { fists: true }), [EQUIP.RANGED]);
	assert.deepEqual(masks("iwd2", { fists: true, bow: false }), [EQUIP.RANGED, EQUIP.MELEE]);
	assert.deepEqual(masks("bg2ee", { fists: false }), [EQUIP.MELEE | EQUIP.RANGED]); // Actions.cpp:6765–6772
});

test("HIDDENTARGET-1: only AttackReevaluate may shoot at a creature whose picture is removed", () => {
	const shoot = (name) => {
		const triggers = [];
		const attacker = {
			...mkAttacker({ immobile: false }),
			getStat: () => 0,
			getName: () => "guard",
			stopAttack() {},
			addTrigger: (t) => triggers.push(t),
			inventory: { equipBestWeapon() {} },
			asked: 0,
			// no weapon: asking for one is the first thing past the guard under test
			getWeapon() {
				this.asked++;
				return null;
			},
		};
		const target = {
			...mkTarget(),
			getGlobalID: () => 7,
			getName: () => "stand-in",
			validTarget: () => true,
			isInvisibleTo: () => false,
			getSafeStat: () => 0,
			getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
			getStat: (stat) => (stat === IE.IE_AVATARREMOVAL ? 1 : 0),
		};
		h[name](attacker, act({ int0Parameter: 30 }), rt({ stored: target }));
		return attacker.asked;
	};
	assert.equal(shoot("attackreevaluate"), 1, "the guards of Saradush shoot at the besiegers");
	assert.equal(shoot("attack"), 0, "Attack still lets go (GSUtils.cpp:1573-1582)");
});
