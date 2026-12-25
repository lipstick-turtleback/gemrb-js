// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the Die arms attack-resolution.md §"Damage, ranged attacks, and recovery" states
// around the order the die test leaves alone, against Actor.cpp:5613–5753:
//   :5624–5629 the Verbal::Die line + its Spatial/Monster sound,
//   :5673–5675 the PST namelessbitthedust trigger for PC(0),
//   :5677–5681 the killer recovered from objects.LastHitter,
//   :5686–5689 the killed trigger + morale gated on the killer being alive,
//   :5699–5715 reputation only when XP was granted, the killer is EA_CONTROLLABLE
//              and the game is not in a cutscene (rows 0/3/7 of reputati.2da),
//   :5717–5719 ReleaseCurrentAction + ClearPath(true) + SetModal(None),
//   :5752 ImmediateEvent last.
// The pure fixture seams are the ones Actor::Die reads; every observation is a recorded call.
import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "../../../packages/engine/src/core/Audio/AudioSettings.js";
import { Point } from "../../../packages/engine/src/core/Geometry.js";
import { Actor, MOD_TYPE } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IF, TRIGGER } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const pos = new Point(10, 20);

/** A dying actor whose every Actor::Die seam records into `calls`. */
function dying({ classId = 0, alignment = 0, inParty = 0, pst = false } = {}) {
	const calls = [];
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.InternalFlags = IF.IDLE;
	actor.InParty = inParty;
	actor.lastDamageType = 0;
	actor.third = false;
	actor.pst_flags = pst;
	actor.Pos = pos;
	actor.objects = { LastHitter: 0, LastKilled: 0 };
	actor.area = null;
	actor.Modified[IE.IE_CLASS] = classId;
	actor.Modified[IE.IE_ALIGNMENT] = alignment;
	actor.fxqueue = { createEffect: (ref, p1, p2) => ({ ref: ref.name, p1, p2 }) };
	actor.services = {
		applyEffect: (fx) => calls.push(["fx", fx.ref, fx.p1, fx.p2]),
		displaymsg: { displayConstantStringName: () => calls.push(["deathmsg"]) },
		gameData: {
			getVBData: () => 0,
			getReputationMod: (i) => [10, 0, 0, 20, 0, 0, 0, 30][i] ?? 0,
		},
		game: {
			reputation: 100,
			locals: {},
			selectActor: () => calls.push(["deselect"]),
			setReputation: (r) => calls.push(["rep", r]),
			partyMemberDied: () => calls.push(["pmdied"]),
			getPC: () => (pst ? actor : null),
		},
		playSound: (...args) => calls.push(["sound", ...args]),
	};
	actor.svc = () => ({
		pstflags: pst,
		inCutSceneMode: () => actor.cutscene === true,
		autopause: () => calls.push(["autopause"]),
	});
	actor.verbalConstant = () => actor.hasDieLine === true;
	actor.getSoundFromFile = (sound) => {
		sound.ref = "E_DIE";
		return true;
	};
	actor.getScriptName = () => "TESTER";
	actor.getGlobalID = () => 7;
	actor.getStance = () => 0;
	actor.setStance = () => calls.push(["stance"]);
	actor.addTrigger = (t) => calls.push(["trigger", t.triggerID, t.param1]);
	actor.sendDiedTrigger = () => calls.push(["diedtrigger"]);
	actor.sendTriggerToAll = () => calls.push(["sendall"]);
	actor.processKillXP = () => actor.gaveXP === true;
	actor.releaseCurrentAction = () => calls.push(["release"]);
	actor.clearPath = () => calls.push(["clearpath"]);
	actor.setModal = () => calls.push(["modal"]);
	actor.immediateEvent = () => calls.push(["immediate"]);
	actor.updateOrCreateVariable = (scope, key, value) => calls.push(["var", key, value]);
	return { actor, calls };
}

/** A killer record; `state` is its IE_STATE_ID, `ea` its IE_EA. */
function killer({ state = 0, ea = 15 } = {}) {
	const calls = [];
	return {
		Type: 0, // ST_ACTOR
		InParty: 0,
		objects: {},
		calls,
		getStat: (id) => (id === IE.IE_STATE_ID ? state : id === IE.IE_EA ? ea : 0),
		getGlobalID: () => 42,
		shouldModifyMorale: () => true,
		newBase: (...args) => calls.push(["morale", ...args]),
		addTrigger: (t) => calls.push(["trigger", t.triggerID, t.param1]),
	};
}

test("Die: without a spoken line the animation's death sound plays, Spatial on the Monster channel", () => {
	// Port deviation DEATHSOUND-1: Actor.cpp:5625 plays it only when there is a line.
	const worded = dying();
	worded.actor.hasDieLine = true;
	worded.actor.die(killer(), true);
	assert.deepEqual(
		worded.calls.filter(([name]) => name === "sound"),
		[],
	);

	const wordless = dying();
	wordless.actor.die(killer(), true);
	// Play(sound, AudioPreset::Spatial, SFXChannel::Monster, Pos) (Actor.cpp:5628)
	assert.deepEqual(
		wordless.calls.filter(([name]) => name === "sound"),
		[["sound", "E_DIE", pos, AudioPreset.SPATIAL, SFXChannel.MONSTER]],
	);
	// ... between the death message (:5623) and the first cure (:5632), exactly as ordered.
	const names = wordless.calls.map(([name]) => name);
	assert.deepEqual(names.slice(0, 4), ["deselect", "deathmsg", "sound", "fx"]);
});

test("Die: the killer is recovered from LastHitter, and a dead killer earns no credit", () => {
	// :5677–5680 — no killer argument: LastHitter is resolved through the area.
	const fallback = dying();
	const hitter = killer();
	fallback.actor.objects.LastHitter = 99;
	fallback.actor.area = { getActorByGlobalID: (id) => (id === 99 ? hitter : null) };
	fallback.actor.die(null, true);
	assert.equal(hitter.objects.LastKilled, 7);
	assert.deepEqual(hitter.calls, [
		["trigger", TRIGGER.killed, 7],
		["morale", IE.IE_MORALE, 3, MOD_TYPE.ADDITIVE],
	]);

	// :5686–5689 — the trigger and morale are skipped for a corpse that is already
	// dead, petrified or frozen, but LastKilled is still written (:5681).
	for (const state of [IE.STATE_DEAD, IE.STATE_PETRIFIED, IE.STATE_FROZEN]) {
		const k = killer({ state });
		const { actor } = dying();
		actor.die(k, true);
		assert.equal(k.objects.LastKilled, 7, `state ${state}: LastKilled still written`);
		assert.deepEqual(k.calls, [], `state ${state}: no killed trigger, no morale`);
	}
});

test("Die: reputation needs XP, a controllable killer and no cutscene", () => {
	// Innocent (155) + evil alignment + an evil repmod: 100 -> 140 when all gates pass.
	const open = dying({ classId: 155, alignment: 3 });
	open.actor.gaveXP = true;
	open.actor.die(killer(), true);
	assert.deepEqual(
		open.calls.filter(([name]) => name === "rep"),
		[["rep", 140]],
	);

	// `!InCutSceneMode()` (:5700).
	const cut = dying({ classId: 155, alignment: 3 });
	cut.actor.gaveXP = true;
	cut.actor.cutscene = true;
	cut.actor.die(killer(), true);
	assert.deepEqual(
		cut.calls.filter(([name]) => name === "rep"),
		[],
		"a cutscene death moves no reputation",
	);

	// `act->GetStat(IE_EA) <= EA_CONTROLLABLE` (:5700): EA 16 (an enemy) fails it.
	const hostile = dying({ classId: 155, alignment: 3 });
	hostile.actor.gaveXP = true;
	hostile.actor.die(killer({ ea: 16 }), true);
	assert.deepEqual(
		hostile.calls.filter(([name]) => name === "rep"),
		[],
		"the gate reads the KILLER's EA, not the corpse's",
	);

	// `gaveXP` false keeps the reputation but still runs the tail (:5699).
	const noXp = dying({ classId: 155, alignment: 3 });
	noXp.actor.die(killer(), false);
	assert.deepEqual(
		noXp.calls.filter(([name]) => name === "rep"),
		[],
	);
});

test("Die: ReleaseCurrentAction, ClearPath and SetModal run before PM_KILLED", () => {
	const { actor, calls } = dying({ inParty: 1 });
	const k = killer();
	k.InParty = 1;
	actor.die(k, true);
	const names = calls.map(([name]) => name);
	// :5717–5719 then :5721–5723.
	const release = names.indexOf("release");
	assert.equal(release, names.indexOf("clearpath") - 1);
	assert.equal(names.indexOf("modal"), release + 2);
	assert.ok(names.indexOf("var") > names.indexOf("modal"));
	// ImmediateEvent is the last thing Die does (:5752).
	assert.equal(names.at(-1), "immediate");
});

test("Die: the PST namelessbitthedust trigger fires only for PC(0)", () => {
	const pst = dying({ pst: true });
	pst.actor.die(killer(), true);
	assert.ok(
		pst.calls.some(([name, id]) => name === "trigger" && id === TRIGGER.namelessbitthedust),
	);
	// Same PST flags, but the actor is not PC(0): the trigger is skipped.
	const other = dying({ pst: true });
	other.actor.services.game.getPC = () => null;
	other.actor.die(killer(), true);
	assert.ok(
		!other.calls.some(([name, id]) => name === "trigger" && id === TRIGGER.namelessbitthedust),
	);
});
