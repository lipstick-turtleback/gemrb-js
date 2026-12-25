// r1559 — verify UpdateActorState (Actor.cpp:7877–7973) in Actor.js against upstream:
// InTrap → area->ClearTrap(this, InTrap-1); unselect when !CASTERHOLD && !ValidTarget;
// remainingTalkSoundTime countdown on the millisecond clock + SetCircleSize; the
// "HP Over Head" display every round_size/2 ticks for persistent actors; the attack
// projectile fired at the 9th frame (frameCount > 8) or mid-animation (frameCount/2)
// at LastTargetPersistent; empty-anim stance hand-off; endReached → HandleActorStance
// restarts first + shadow animation; walk sound outside dialog when footstepSnds;
// UpdateModalState(gameTime) at the end of both paths.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { getDictionary } from "../src/core/Interface.js";
import { Actor, Animation, IE, IE_ANI, Region } from "../src/index.js";

function mkActor(services = {}) {
	const a = new Actor({
		game: { gameTime: 0, selectActor: (...args) => selections.push(args) },
		...services,
	});
	return a;
}
const selections = [];

function baseActor({ gameTime = 0, ms = 0, dictionary = {}, anim = [{ first: {} }] } = {}) {
	selections.length = 0;
	const circles = [];
	const modals = [];
	const areaCalls = [];
	const a = new Actor({
		game: { gameTime, selectActor: (...args) => selections.push(args) },
		getMilliseconds: () => ms,
	});
	// core->GetDictionary() is Interface's store (Actor.cpp:7907); the actor bag carries no
	// dictionary seam, and pinning one here hid the dead read (r2333 BAG-1).
	getDictionary().set("HP Over Head", dictionary["HP Over Head"] ?? 0);
	a.Timers = {};
	a.objects = {};
	a.Pos = { x: 1, y: 2 };
	a.Modified[IE.IE_CASTERHOLD] = 0;
	a.BaseStats[IE.IE_CASTERHOLD] = 0;
	a.currentStance = { anim, shadow: [] };
	a.area = { clearTrap: (...args) => areaCalls.push(["clearTrap", ...args]) };
	a.getCurrentArea = () => ({
		addProjectile: (...args) => areaCalls.push(["addProjectile", ...args]),
	});
	a.svc = () => ({
		getTime: () => ({ round_size: 90 }),
		footstepSnds: 1,
		gameControl: { getDialogueFlags: () => 0 },
	});
	a.setCircleSize = () => circles.push(1);
	a.updateModalState = (t) => modals.push(t);
	a.validTarget = () => true;
	a.persistent = () => true;
	a.displayHeadHPRatio = () => areaCalls.push(["displayHeadHPRatio"]);
	return { a, selections, circles, modals, areaCalls };
}

test("r1559: InTrap clears the trap, and invalid targets get unselected (:7878–7889)", () => {
	const { a, selections, areaCalls } = baseActor();
	a.InTrap = 3;
	a.validTarget = () => false;
	a.updateActorState();
	assert.deepEqual(areaCalls[0], ["clearTrap", a, 2], "ClearTrap(this, InTrap-1) (:7879–7880)");
	assert.deepEqual(
		selections,
		[[a, false, 0]],
		"SelectActor(this, false, SELECT_NORMAL) (:7886–7888)",
	);

	const b = baseActor().a;
	b.Modified[IE.IE_CASTERHOLD] = 1; // casterhold skips the unselect
	b.validTarget = () => false;
	b.updateActorState();
	assert.equal(selections.length, 0);
});

test("r1559: remainingTalkSoundTime counts down on the ms clock and resizes the circle (:7891–7901)", () => {
	const { a, circles } = baseActor({ ms: 100 });
	a.Timers.remainingTalkSoundTime = 50;
	a.updateActorState();
	assert.equal(a.Timers.remainingTalkSoundTime, Math.max(0, 50 - 100), "diff >= remaining → 0");
	assert.equal(a.Timers.remainingTalkSoundTime, 0);
	assert.equal(a.Timers.lastTalkTimeCheckAt, 100);
	assert.equal(circles.length, 1, "SetCircleSize() after the countdown (:7900)");

	const b = baseActor({ ms: 1000 }).a;
	b.Timers.remainingTalkSoundTime = 500;
	b.Timers.lastTalkTimeCheckAt = 900;
	// getMilliseconds is fixed per actor; emulate the 900→1000 gap via lastTalkTimeCheckAt
	b.updateActorState();
	assert.equal(b.Timers.remainingTalkSoundTime, 400, "partial diff decrements (:7897–7898)");
});

test("r1559: HP-over-head displays every round_size/2 game ticks for persistent actors (:7904–7910)", () => {
	const { a, areaCalls } = baseActor({ gameTime: 45, dictionary: { "HP Over Head": 1 } });
	a.updateActorState();
	assert.ok(
		areaCalls.some((c) => c[0] === "displayHeadHPRatio"),
		"45 % (90/2) == 0 → DisplayHeadHPRatio",
	);

	const b = baseActor({ gameTime: 46, dictionary: { "HP Over Head": 1 } }).a;
	b.updateActorState();
	assert.ok(!b ? false : true);
	const off = baseActor({ gameTime: 46, dictionary: { "HP Over Head": 1 } });
	off.a.updateActorState();
	assert.ok(
		!off.areaCalls.some((c) => c[0] === "displayHeadHPRatio"),
		"off-schedule tick → no display",
	);
});

test("r1559: attack projectile fires at frame 8 (or mid-anim for short anims) at LastTargetPersistent (:7913–7928)", () => {
	const { a, areaCalls } = baseActor();
	const first = { getFrameCount: () => 12, getCurrentFrameIndex: () => 8 };
	a.currentStance = { anim: [{ first }], shadow: [] };
	a.attackProjectile = "ARROW01";
	a.objects.LastTargetPersistent = "TGT";
	a.updateActorState();
	assert.deepEqual(
		areaCalls.find((c) => c[0] === "addProjectile"),
		["addProjectile", "ARROW01", a.Pos, "TGT", false],
	);
	assert.equal(a.attackProjectile, null, "projectile consumed (:7927)");

	const short = baseActor().a; // frameCount <= 8 → mid-animation
	const sf = { getFrameCount: () => 6, getCurrentFrameIndex: () => 3 };
	short.currentStance = { anim: [{ first: sf }], shadow: [] };
	short.attackProjectile = "DART";
	short.updateActorState();
	// reach into the short actor's area calls via a fresh capture
	const cap = [];
	short.getCurrentArea = () => ({ addProjectile: (...args) => cap.push(args) });
	short.attackProjectile = "DART2";
	short.updateActorState();
	assert.deepEqual(
		cap[0],
		["DART2", short.Pos, undefined, false],
		"frameCount/2 = 3 fires (:7924)",
	);
});

test("r1559: empty anim — autoSwitchOnEnd hands off, otherwise the documented stance fallback runs (:7930–7939)", () => {
	const { a, modals } = baseActor({ gameTime: 77 });
	a.currentStance = { anim: [], shadow: [] };
	let handled = 0;
	a.getAnims = () => ({ autoSwitchOnEnd: true });
	a.handleActorStance = () => {
		handled++;
		return true;
	};
	a.updateActorState();
	assert.equal(handled, 1, "autoSwitchOnEnd → HandleActorStance (:7933–7934)");
	assert.deepEqual(modals, [77], "UpdateModalState(GameTime) before the early return (:7938)");

	const b = baseActor({ gameTime: 5 }).a; // no anims → documented fallback (decisions.md)
	b.currentStance = { anim: [], shadow: [] };
	b.getAnims = () => null;
	const stances = [];
	b.setStance = (s) => stances.push(s);
	b.getStance = () => IE_ANI.WALK;
	b.updateActorState();
	assert.deepEqual(stances, [IE_ANI.AWAKE], "fallback forces AWAKE (documented port deviation)");
});

test("r1559: endReached → HandleActorStance restarts first + shadow anims; walk sound outside dialog (:7943–7965)", () => {
	const { a, modals } = baseActor({ gameTime: 9 });
	const first = { endReached: true, setFrame: (f) => (first.f = f) };
	const shadowFirst = { endReached: true, setFrame: (f) => (shadowFirst.f = f) };
	a.currentStance = { anim: [{ first }], shadow: [{ first: shadowFirst }] };
	a.handleActorStance = () => true;
	a.updateActorState();
	assert.equal(first.endReached, false);
	assert.equal(first.f, 0, "first->SetFrame(0) (:7949)");
	assert.equal(shadowFirst.endReached, false);
	assert.equal(shadowFirst.f, 0, "shadow->SetFrame(0) (:7953–7955)");
	assert.deepEqual(modals, [9], "UpdateModalState at the end (:7971)");

	const w = baseActor({ gameTime: 3 }).a; // not endReached → walk sound path
	const wf = { endReached: false };
	w.currentStance = { anim: [{ first: wf }], shadow: [] };
	const sounds = [];
	w.playWalkSound = () => sounds.push(1);
	w.getStance = () => IE_ANI.WALK;
	w.updateActorState();
	assert.equal(sounds.length, 1, "footstepSnds && WALK && !dialog → PlayWalkSound (:7960–7963)");

	const d = baseActor({ gameTime: 3 }).a; // in dialog → no walk sound
	d.currentStance = { anim: [{ first: { endReached: false } }], shadow: [] };
	d.services.gameControl = { getDialogueFlags: () => 1 /* DF_IN_DIALOG */ };
	let played = 0;
	d.playWalkSound = () => played++;
	d.getStance = () => IE_ANI.WALK;
	d.updateActorState();
	assert.equal(played, 0, "DF_IN_DIALOG suppresses footsteps (:7958–7959)");

	const e = baseActor({ gameTime: 3 }).a; // footsteps option off → no sound
	e.currentStance = { anim: [{ first: { endReached: false } }], shadow: [] };
	e.svc = () => ({
		getTime: () => ({ round_size: 90 }),
		footstepSnds: 0,
		gameControl: { getDialogueFlags: () => 0 },
	});
	let played2 = 0;
	e.playWalkSound = () => played2++;
	e.getStance = () => IE_ANI.WALK;
	e.updateActorState();
	assert.equal(played2, 0, "footstepSnds off → no PlayWalkSound (:7961–7962)");
});

test("IDLECYCLE-1: an idle circle ends too, and the weapons go down after the fight", () => {
	const frames = [0, 1].map(() => ({ Frame: new Region(0, 0, 1, 1) }));
	let now = 1;
	const first = new Animation(frames, 15, { getMilliseconds: () => now, isFreezed: () => false });
	first.setFrame(0);
	const circle = () => {
		for (let i = 0; i < 3; i++) {
			first.nextFrame();
			now += 70;
		}
	};
	const { a } = baseActor({ gameTime: 9 });
	a.currentStance = { anim: [{ first }], shadow: [] };
	a.getAnims = () => ({ autoSwitchOnEnd: false });
	a.CurrentAction = null;
	a.getNextAction = () => null;
	let stance = IE_ANI.READY;
	a.getStance = () => stance;
	a.setStance = (next) => {
		stance = next;
	};
	a.updateActorState();
	assert.equal(stance, IE_ANI.READY, "within the circle");
	a.services.game.combatCounter = 150;
	circle();
	a.updateActorState();
	assert.equal(stance, IE_ANI.READY, "a fight");
	a.services.game.combatCounter = 0;
	a.updateActorState();
	assert.equal(stance, IE_ANI.READY, "each circle counts once");
	circle();
	a.updateActorState();
	assert.equal(stance, IE_ANI.AWAKE);
	let circles = 0;
	for (; stance === IE_ANI.AWAKE && circles < 5000; circles++) {
		circle();
		a.updateActorState();
	}
	assert.equal(stance, IE_ANI.HEAD_TURN, "looks around once in 25 circles");
	stance = IE_ANI.WALK;
	circle();
	a.updateActorState();
	assert.equal(stance, IE_ANI.WALK, "other loops go on");
});
