// SPDX-License-Identifier: GPL-2.0-or-later
// Pins combat/resurrection.md: Cure:Death is op 32 (FXOpcodes.cpp:2128–2136), the
// opcode table slot, and every state change of Actor::Resurrect (Actor.cpp:5455–5508).
import assert from "node:assert/strict";
import test from "node:test";
import { EFFECT_FLAGS } from "../../../packages/engine/src/core/EffectQueue.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_ANI } from "../../../packages/engine/src/core/Scriptable/Movable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { FX_RESULT, IF } from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

/** The stat bag and seams Actor::Resurrect touches; nothing else is needed. */
function corpse({ dead = true, morale = true } = {}) {
	const stats = {
		[IE.IE_GENERAL]: 7,
		[IE.IE_STATE_ID]: 0,
		[IE.IE_AVATARREMOVAL]: 4,
		[IE.IE_HITPOINTS]: 1,
		[IE.IE_MAXHITPOINTS]: 88,
		[IE.IE_MORALE]: 2,
	};
	const calls = [];
	const actor = {
		Modified: { [IE.IE_STATE_ID]: dead ? IE.STATE_DEAD : 0 },
		BaseStats: stats,
		InternalFlags: IF.FROMGAME | IF.USEDSAVE,
		AppearanceFlags: 0,
		deadArea: "AR0602",
		svc: () => ({ hasFeature: () => true, game: null }),
		services: { game: null },
		getCurrentArea: () => null,
		getScriptName: () => "IMOEN",
		setBase: (id, value) => {
			calls.push(["setBase", id, value]);
			stats[id] = value;
		},
		setBaseBit: (id, bit, on) => {
			calls.push(["setBaseBit", id, bit, on]);
			stats[id] = on ? stats[id] | bit : stats[id] & ~bit;
		},
		setPosition: (point, forced) => calls.push(["setPosition", point, forced]),
		shouldModifyMorale: () => morale,
		stop: () => calls.push(["stop"]),
		setStance: (stance) => calls.push(["setStance", stance]),
		resetCommentTime: () => calls.push(["resetCommentTime"]),
	};
	return { actor, stats, calls };
}

const at = (x, y) => ({ x, y, isZero: () => x === 0 && y === 0 });

test("a living target is not resurrected at all", () => {
	const { actor, stats, calls } = corpse({ dead: false });
	Actor.prototype.resurrect.call(actor, at(100, 200));
	assert.deepEqual(calls, []);
	assert.equal(stats[IE.IE_STATE_ID], 0);
	assert.equal(actor.deadArea, "AR0602");
});

test("resurrection revives at 1 hp, clears the corpse state and sets the emerge stance", () => {
	const { actor, stats, calls } = corpse();
	const point = at(100, 200);
	Actor.prototype.resurrect.call(actor, point);
	assert.equal(stats[IE.IE_STATE_ID], 0); // STATE_DEAD cleared, then the stat zeroed
	assert.equal(stats[IE.IE_GENERAL], IE.GEN_HUMANOID);
	assert.equal(stats[IE.IE_AVATARREMOVAL], 0);
	assert.equal(stats[IE.IE_HITPOINTS], 1); // raise dead, not resurrect: max HP stays 88
	assert.equal(stats[IE.IE_MAXHITPOINTS], 88);
	assert.equal(stats[IE.IE_MORALE], 10);
	assert.equal(actor.deadArea, "");
	// IF_FROMGAME survives, IF_USEDSAVE does not, ACTIVE|VISIBLE are set.
	assert.equal(actor.InternalFlags, IF.FROMGAME | IF.ACTIVE | IF.VISIBLE);
	assert.deepEqual(calls, [
		["setBaseBit", IE.IE_STATE_ID, IE.STATE_DEAD, false],
		["setBase", IE.IE_STATE_ID, 0],
		["setBase", IE.IE_AVATARREMOVAL, 0],
		["setPosition", point, true],
		["setBase", IE.IE_MORALE, 10],
		["setBase", IE.IE_HITPOINTS, 1],
		["stop"],
		["setStance", IE_ANI.EMERGE],
		["resetCommentTime"],
	]);
});

test("morale is only raised when ShouldModifyMorale allows it, and a zero point is not applied", () => {
	const { actor, stats, calls } = corpse({ morale: false });
	Actor.prototype.resurrect.call(actor, at(0, 0));
	assert.equal(stats[IE.IE_MORALE], 2);
	assert.equal(stats[IE.IE_HITPOINTS], 1);
	assert.ok(!calls.some(([name]) => name === "setPosition"));
});

test("a raise charges no ability score, no XP and no level drain", () => {
	// Actor.cpp:5455–5508 writes IE_STATE_ID / IE_GENERAL / IE_AVATARREMOVAL /
	// IE_HITPOINTS / IE_MORALE and the death variable — nothing else. The PnP
	// constitution cost has no implementation, and no raise path touches XP.
	// A direct BaseStats write would not show up in the recorded seam calls, so
	// this asserts the VALUES, not the call list.
	const { actor, stats } = corpse();
	stats[IE.IE_CON] = 16;
	stats[IE.IE_STR] = 18;
	stats[IE.IE_DEX] = 17;
	stats[IE.IE_XP] = 89000;
	stats[IE.IE_LEVELDRAIN] = 2;
	Actor.prototype.resurrect.call(actor, at(100, 200));
	assert.equal(stats[IE.IE_CON], 16);
	assert.equal(stats[IE.IE_STR], 18);
	assert.equal(stats[IE.IE_DEX], 17);
	assert.equal(stats[IE.IE_XP], 89000);
	// The effect queue is deliberately left alone (the comment at :5506–5508),
	// so a live drain survives the raise.
	assert.equal(stats[IE.IE_LEVELDRAIN], 2);
});

test("the Cure:Death descriptor carries the TAMING flag and an unbound opcode", () => {
	const table = buildFxOpcodes();
	const desc = table.find((d) => d.name === "Cure:Death");
	assert.ok(desc);
	assert.equal(desc.flags & EFFECT_FLAGS.TAMING, EFFECT_FLAGS.TAMING);
	// buildFxOpcodes() is upstream source order, not opcode order: Globals::Init binds the
	// numbers from effects.ids (EffectQueue.cpp:65–123), so 32 → Cure:Death is pinned
	// against the shipped table in resurrection.bg2ee.test.js.
	assert.equal(desc.opcode, -1);
});

test("see-invisible (op 193) only sets IE_SEEINVISIBLE and stays applied", () => {
	// FXOpcodes.cpp:5717–5722 — the whole body is STAT_SET(IE_SEEINVISIBLE, P2),
	// returning FX_APPLIED; there is no illusion-immunity limb to port. The opcode
	// number is -1 until effects.ids binds it (EffectQueue.cpp:65–123), like Cure:Death.
	const desc = buildFxOpcodes().find((d) => d.name === "InvisibleDetection");
	assert.equal(desc.opcode, -1);
	const calls = [];
	const target = { setStat: (stat, value, mod) => calls.push([stat, value, mod]) };
	assert.equal(desc.fn(null, target, { Parameter2: 3 }), FX_RESULT.APPLIED);
	assert.equal(desc.fn(null, target, { Parameter2: 1 }), FX_RESULT.APPLIED);
	// STAT_SET, not STAT_ADD: two casts are two literal sets, never a stack
	assert.deepEqual(calls, [
		[IE.IE_SEEINVISIBLE, 3, 0],
		[IE.IE_SEEINVISIBLE, 1, 0],
	]);
});

test("Cure:Death acts on a dead target in the same area and never sticks", () => {
	const cureDead = buildFxOpcodes().find((d) => d.name === "Cure:Death");
	const area = { name: "AR0602" };
	const revived = [];
	const target = (dead) => ({
		stateGet: (stat) => (dead && stat === IE.STATE_DEAD ? IE.STATE_DEAD : 0),
		resurrect: (point) => revived.push(point),
		getCurrentArea: () => area,
		services: {},
	});
	const owner = { getCurrentArea: () => area };
	const point = at(3741, 2801);
	const fx = { Pos: point, Parameter2: 0 };
	assert.equal(cureDead.fn(owner, target(false), fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(revived, []); // a living target is left alone
	assert.equal(cureDead.fn(owner, target(true), fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(revived, [point]); // the effect never sticks, even when it fires
});
