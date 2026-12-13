// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the Die limbs of attack-resolution.md against Actor.cpp:5613–5752: the
// once-only guard, the cure strip, the death flags and stance, kill credit and
// morale, the party events, the reputation limbs and the EXTRACOUNT decrement.
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "../../../packages/engine/src/core/Geometry.js";
import { Actor, MOD_TYPE } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_ANI } from "../../../packages/engine/src/core/Scriptable/Movable.js";
import { IF, TRIGGER } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const pos = (x, y) => new Point(x, y);

/** The Die seams: only what Actor::Die reads, all recording. */
function dying({ classId = 0, alignment = 0, sex = 0, inParty = 0 } = {}) {
	const calls = [];
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.InternalFlags = IF.IDLE | IF.USEDSAVE;
	actor.InParty = inParty;
	actor.lastDamageType = 0;
	actor.area = null;
	actor.third = false;
	actor.Pos = pos(0, 0);
	actor.Modified[IE.IE_CLASS] = classId;
	actor.Modified[IE.IE_ALIGNMENT] = alignment;
	actor.Modified[IE.IE_SEX] = sex;
	actor.fxqueue = {
		createEffect: (ref, p1, p2) => ({ ref: ref.name, p1, p2 }),
	};
	actor.services = {
		applyEffect: (fx) => calls.push(["fx", fx.ref, fx.p1, fx.p2]),
		displaymsg: { displayConstantStringName: () => calls.push(["deathmsg"]) },
		gameData: { getVBData: () => 0, getReputationMod: (i) => [10, 0, 0, 20, 0, 0, 0, 30][i] ?? 0 },
		game: {
			reputation: 100,
			locals: {},
			selectActor: () => calls.push(["deselect"]),
			setReputation: (r) => calls.push(["rep", r]),
			partyMemberDied: () => calls.push(["pmdied"]),
		},
	};
	actor.svc = () => ({
		pstflags: false,
		inCutSceneMode: () => false,
		autopause: () => calls.push(["autopause"]),
	});
	actor.verbalConstant = () => false;
	actor.getScriptName = () => "TESTER";
	actor.getGlobalID = () => 7;
	actor.getStance = () => 0;
	actor.setStance = (s) => calls.push(["stance", s]);
	actor.addTrigger = (t) => calls.push(["trigger", t.triggerID, t.param1]);
	actor.sendDiedTrigger = () => calls.push(["diedtrigger"]);
	actor.shouldModifyMorale = () => true;
	actor.newBase = (id, v, type) => calls.push(["morale", id, v, type]);
	actor.processKillXP = () => (actor.gaveXP = true);
	actor.releaseCurrentAction = () => calls.push(["release"]);
	actor.clearPath = () => calls.push(["clearpath"]);
	actor.setModal = () => calls.push(["modal"]);
	actor.immediateEvent = () => calls.push(["immediate"]);
	actor.updateOrCreateVariable = (scope, key, value) => calls.push(["var", key, value]);
	actor.isDualClassed = () => false;
	actor.getName = () => "TESTER";
	return { actor, calls };
}

const killer = () => {
	const calls = [];
	const k = {
		Type: 0, // ST_ACTOR
		InParty: 0,
		objects: {},
		calls,
		getStat: () => 0,
		getGlobalID: () => 42,
		shouldModifyMorale: () => true,
		newBase: (...args) => calls.push(["morale", ...args]),
		addTrigger: (t) => calls.push(["trigger", t.triggerID, t.param1]),
	};
	return k;
};

test("Die: the once-only guard runs first, then the flags, stance and kill credit", () => {
	const { actor, calls } = dying();
	actor.InternalFlags |= IF.REALLYDIED;
	actor.die(killer(), true);
	assert.deepEqual(calls, []); // already dead: nothing at all happens

	const override = dying();
	override.actor.services.die = (self, k, give) => {
		self.services.overridden = give;
		return "override";
	};
	assert.equal(override.actor.die(null, false), "override");
	assert.equal(override.actor.InternalFlags & IF.REALLYDIED, 0); // the override returns before the flags

	const second = dying();
	const k = killer();
	second.actor.die(k, true);
	assert.equal(second.actor.InternalFlags & IF.REALLYDIED, IF.REALLYDIED);
	assert.equal(second.actor.InternalFlags & IF.JUSTDIED, IF.JUSTDIED);
	assert.equal(second.actor.InternalFlags & IF.IDLE, 0);
	assert.equal(second.actor.BaseStats[IE.IE_GENERAL], IE.GEN_DEAD);
	// Die strips poison, hold, casterhold, stun and portrait icon 37 on the way
	// in (Actor.cpp:5632–5652), after deselecting and the death message.
	assert.deepEqual(second.calls.slice(0, 2), [["deselect"], ["deathmsg"]]);
	assert.deepEqual(
		second.calls.filter(([name]) => name === "fx"),
		[
			["fx", "Cure:Poison", 0, 0],
			["fx", "Cure:Hold", 0, 0],
			["fx", "Cure:CasterHold", 0, 100],
			["fx", "Cure:Stun", 0, 0],
			["fx", "Icon:Remove", 0, 37],
		],
	);
	assert.ok(second.calls.some(([name, id]) => name === "trigger" && id === TRIGGER.die));
	assert.ok(second.calls.some(([name]) => name === "diedtrigger"));
	assert.ok(second.calls.some(([name, arg]) => name === "stance" && arg === IE_ANI.DIE));
	assert.equal(k.objects.LastKilled, 7);
	assert.deepEqual(k.calls, [
		["trigger", TRIGGER.killed, 7],
		["morale", IE.IE_MORALE, 3, MOD_TYPE.ADDITIVE],
	]);
	assert.deepEqual(second.calls.slice(-2), [["modal"], ["immediate"]]);
});

test("Die: the XP hand-off drives reputation, PM_KILLED and the EXTRACOUNT counters", () => {
	const { actor, calls } = dying({ classId: 155, alignment: 3, inParty: 1, sex: 8 });
	actor.area = {
		locals: new Map([["EXTRACOUNT", 2]]),
		getLocal: (key, def) => actor.area.locals.get(key) ?? def,
		clearSearchMapFor: () => calls.push(["searchmap"]),
	};
	actor.sendTriggerToAll = () => calls.push(["sendall"]);
	const k = killer();
	k.InParty = 1;
	actor.die(k, true);
	// Innocent (class 155) adds repmod[0] = 10, the evil alignment limb adds
	// repmod[7] = 30, so the stored 100 becomes 140.
	assert.deepEqual(
		calls.filter(([name]) => name === "rep"),
		[["rep", 140]],
	);
	assert.deepEqual(
		calls.find(([name]) => name === "var"),
		["var", "PM_KILLED", 1],
	);
	assert.equal(actor.area.locals.get("EXTRACOUNT"), 1);
	assert.ok(calls.some(([name]) => name === "pmdied"));
	// A giveXP=false kill keeps the reputation untouched but still records the death.
	const quiet = dying({ classId: 155, alignment: 3 });
	const quietCalls = quiet.calls;
	quiet.actor.processKillXP = (act, give) => (quiet.actor.gaveXP = give);
	quiet.actor.die(killer(), false);
	assert.deepEqual(
		quietCalls.filter(([name]) => name === "rep"),
		[],
	);
});
