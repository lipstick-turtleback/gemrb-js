// SPDX-License-Identifier: GPL-2.0-or-later
// The thieving law of mechanics/characters/thieving.md, pinned on the real
// Highlightable/Container/Door classes: the lockpick, bash, trap-detect and disarm
// comparisons, the trigger/sound/Xp order each one produces, and the per-class
// CanDetectTrap overrides.
import assert from "node:assert/strict";
import test from "node:test";
import { setAudioPlayback } from "../../../packages/engine/src/core/Interface.js";
import { Door } from "../../../packages/engine/src/core/Scriptable/Door.js";
import {
	Container,
	DOOR_DETECTABLE,
	HCStrings,
	Highlightable,
	InfoPoint,
	ScriptableType,
	TRAP,
	TRIGGER,
} from "../../../packages/engine/src/index.js";

// defsounds.h:26–28, as Highlightable's own copies (Highlightable.cpp:261–291)
const DS_FOUNDSECRET = 10;
const DS_PICKLOCK = 11;
const DS_PICKFAIL = 12;
const DS_DISARMED = 13;

/**
 * A Highlightable plus an actor, with every seam recorded into one ordered log:
 * the chapter states the *order* of the message / sound / trigger / XP steps, so
 * the assertions read the order rather than the presence.
 */
function scene({
	stat = 50,
	strength = 0,
	roll = (_d, size) => size,
	skills = {},
	container = false,
} = {}) {
	const log = [];
	const actor = {
		getStat: () => stat,
		getGlobalID: () => 7,
		getXPLevel: () => 1,
		InParty: 0,
		faceTarget: () => {},
		// LuckyRoll(1, 10, bonus, 0) for a bash: the die plus the strength column
		luckyRoll: (dice, size, add = 0) => size + add,
		getAbilityBonus: () => 0,
		inventory: { hasItem: () => false },
		...skills.actor,
	};
	setAudioPlayback({ playDefaultSound: (id) => log.push(`sound:${id}`) });
	// TrapResets() is pure virtual in Highlightable.h:20, so only the concrete classes
	// can run TriggerTrap; a container answers `Flags & CONT_RESET`.
	const h = container ? new Container() : new Highlightable();
	h.services = {
		roll,
		hasFeature: () => false,
		game: { getActorByGlobalID: () => actor, shareXP: (xp) => log.push(`xp:${xp}`) },
		gameData: { getItem: (ref) => ({ resRef: ref }), freeItem: () => {} },
		checkItemType: () => false,
		getStrengthBonus: () => strength,
		resetTargetMode: () => log.push("resetTargetMode"),
		displaymsg: {
			displayMsgAtLocation: (idx) => log.push(`msg:${idx}`),
			displayStringNameRef: (ref) => log.push(`text:${ref}`),
			displayRollStringName: () => {},
		},
		// XP row 0 = PICK_LOCK, row 1 = DISARM_TRAP (Scriptable.h:98–101)
		getXPBonus: (type) => 250 * (type + 1),
		...skills.services,
	};
	h.Scripts = ["trap"];
	const addTrigger = h.addTrigger.bind(h);
	h.addTrigger = (entry) => {
		log.push(`trigger:${entry.triggerID}`);
		addTrigger(entry);
	};
	const immediateEvent = h.immediateEvent.bind(h);
	h.immediateEvent = () => {
		log.push("immediateEvent");
		immediateEvent();
	};
	return { h, actor, log };
}

/**
 * Drop the immediate event `AddTrigger` fires by itself: the scriptable runs the
 * slot-0 script as soon as a trigger lands (Scriptable.cpp), so every
 * `trigger:` entry is followed by one. What remains is the handler's *own*
 * `ImmediateEvent()` call, which is the step the chapter orders.
 */
const steps = (log) =>
	log.filter((l, i) => !(l === "immediateEvent" && String(log[i - 1]).startsWith("trigger:")));

test("lockpicking succeeds on an equal skill and never at difficulty 100", () => {
	// `stat < difficulty` fails, so 50 against 50 opens the lock
	const even = scene({ stat: 50 });
	assert.equal(even.h.tryPickLock(even.actor, 50, 0, HCStrings.ContNotpickable), true);
	assert.deepEqual(steps(even.log), [
		"resetTargetMode",
		`msg:${HCStrings.LockpickDone}`,
		`sound:${DS_PICKLOCK}`,
		`trigger:${TRIGGER.unlocked}`,
		"immediateEvent",
		"xp:250",
	]);
	// one under misses, and the failure order is message → trigger → failure sound
	const under = scene({ stat: 49 });
	assert.equal(under.h.tryPickLock(under.actor, 50, 0, HCStrings.ContNotpickable), false);
	assert.deepEqual(steps(under.log), [
		`msg:${HCStrings.LockpickFailed}`,
		`trigger:${TRIGGER.picklockfailed}`,
		`sound:${DS_PICKFAIL}`,
	]);
	// difficulty 100 is unpickable whatever the skill, and the authored string wins
	const sealed = scene({ stat: 200 });
	assert.equal(sealed.h.tryPickLock(sealed.actor, 100, 4242, HCStrings.ContNotpickable), false);
	assert.deepEqual(steps(sealed.log), ["text:4242"]);
	const plain = scene({ stat: 200 });
	plain.h.tryPickLock(plain.actor, 100, 0, HCStrings.ContNotpickable);
	assert.deepEqual(steps(plain.log), [`msg:${HCStrings.ContNotpickable}`]);
});

test("bashing needs 1d10 + the bend-bars bonus to reach the lock's own difficulty", () => {
	// STR 18/100 is +45 in column 2, so a 10 is 55: 55 opens, 56 does not
	const win = scene({ strength: 45 });
	assert.equal(win.h.tryBashLock(win.actor, 55, HCStrings.ContBashFail), true);
	assert.deepEqual(steps(win.log), [
		`trigger:${TRIGGER.unlocked}`,
		"immediateEvent",
		"resetTargetMode",
	]);
	const lose = scene({ strength: 45 });
	assert.equal(lose.h.tryBashLock(lose.actor, 56, HCStrings.ContBashFail), false);
	assert.deepEqual(steps(lose.log), [`msg:${HCStrings.ContBashFail}`]);
	// difficulty 100 refuses even when the roll is far above it
	const cheat = scene({ strength: 500 });
	assert.equal(cheat.h.tryBashLock(cheat.actor, 100, HCStrings.ContBashFail), false);
	assert.deepEqual(steps(cheat.log), [`msg:${HCStrings.ContBashFail}`]);
});

test("trap detection caps the skill at 100, keeps the 256 sentinel, and needs a strict beat", () => {
	const run = (skill, difficulty) => {
		const s = scene();
		s.h.Trapped = 1;
		s.h.TrapDetectionDiff = difficulty;
		s.h.detectTrap(skill, 7);
		return s;
	};
	// skill 100 → half 50 → the 1d50 roll may land on 50, so the check is exactly 100
	assert.equal(run(100, 100).h.TrapDetected, 0, "100 > 100 is false, so a max roll fails");
	assert.equal(run(100, 99).h.TrapDetected, 1);
	// a skill above 100 is capped to it, not treated as the sentinel
	assert.equal(run(200, 99).h.TrapDetected, 1);
	assert.equal(run(200, 100).h.TrapDetected, 0);
	// the found-trap order: sound + autopause inside SetTrapDetected, then the
	// trigger, then the message
	const found = run(100, 99);
	assert.deepEqual(steps(found.log), [
		`sound:${DS_FOUNDSECRET}`,
		`trigger:${TRIGGER.detected}`,
		`msg:${HCStrings.TrapFound}`,
	]);
	// 256 is the no-skill sentinel: half 128 → the check is in [129,256], which beats
	// every 8-bit difficulty (the Ctrl+D cheat)
	assert.equal(run(256, 255).h.TrapDetected, 1);
});

test("a failed disarm springs the trap; a successful one clears it and pays XP", () => {
	const disarm = (trapDC, roll) => {
		const s = scene({ stat: 60, roll: () => roll, container: true });
		s.h.Trapped = 1;
		s.h.TrapDetected = 1;
		s.h.TrapDetectionDiff = 10;
		s.h.TrapRemovalDiff = trapDC;
		return s;
	};
	// skill 60 → half 30, the roll is 1d30, and the check is skill + roll
	const ok = disarm(30, 30); // 30 + 30 = 60 > 30
	ok.h.tryDisarm(ok.actor);
	assert.deepEqual(steps(ok.log), [
		`trigger:${TRIGGER.disarmed}`,
		`msg:${HCStrings.DisarmDone}`,
		"xp:500",
		"resetTargetMode",
		`sound:${DS_DISARMED}`,
		"immediateEvent",
	]);
	assert.equal(ok.h.Trapped, 0, "a disarmed trap stops being trapped");
	// 30 + 1 = 31 must beat the DC strictly, so DC 31 springs the trap instead
	const tight = disarm(31, 1);
	tight.h.tryDisarm(tight.actor);
	assert.deepEqual(steps(tight.log).slice(0, 2), [
		`trigger:${TRIGGER.disarmfailed}`,
		`msg:${HCStrings.DisarmFail}`,
	]);
	// TriggerTrap appends entered + traptriggered, then the trap is spent
	assert.ok(tight.log.includes(`trigger:${TRIGGER.entered}`));
	assert.ok(tight.log.includes(`trigger:${TRIGGER.traptriggered}`));
	assert.equal(tight.h.Trapped, 0);
	// a disarm needs both flags: an undetected trap is not touched at all
	const blind = disarm(30, 30);
	blind.h.TrapDetected = 0;
	blind.h.tryDisarm(blind.actor);
	assert.deepEqual(steps(blind.log), []);
});

test("CanDetectTrap is per class: plain highlightables always, containers need a difficulty", () => {
	assert.equal(new Highlightable().canDetectTrap(), true);
	const c = new Container();
	c.Trapped = 1;
	c.TrapDetectionDiff = 0;
	assert.equal(c.canDetectTrap(), false, "a zero-difficulty container is invisible to DetectTrap");
	c.TrapDetectionDiff = 1;
	assert.equal(c.canDetectTrap(), true);
	c.Trapped = 0;
	assert.equal(c.canDetectTrap(), false);
	// a door ignores the difficulty word and looks only at the detectable flag
	const d = new Door();
	d.Trapped = 1;
	d.Flags = 0;
	assert.equal(d.canDetectTrap(), false);
	d.Flags = DOOR_DETECTABLE;
	assert.equal(d.canDetectTrap(), true);
	d.TrapDetectionDiff = 99;
	assert.equal(d.canDetectTrap(), true, "the door's difficulty word is not consulted");
});

test("InfoPoint traps: detection is the flag pair, visibility only for a proximity region", () => {
	const ip = new InfoPoint();
	ip.Type = ScriptableType.ST_PROXIMITY;
	ip.Flags = 0;
	assert.equal(ip.canDetectTrap(), false, "an unflagged region is not detectable");
	ip.Flags = TRAP.DETECTABLE;
	assert.equal(ip.canDetectTrap(), true);
	assert.equal(ip.possibleToSeeTrap(), true);
	// DEACTIVATED alone still wins over DETECTABLE (InfoPoint.cpp:96–101)
	ip.Flags = TRAP.DETECTABLE | TRAP.DEACTIVATED;
	assert.equal(ip.canDetectTrap(), false);
	assert.equal(ip.possibleToSeeTrap(), false);
	// a detectable non-proximity region is detectable but never "seen" as a trap
	ip.Flags = TRAP.DETECTABLE;
	ip.Type = ScriptableType.ST_TRIGGER;
	assert.equal(ip.canDetectTrap(), true);
	assert.equal(ip.possibleToSeeTrap(), false, "ST_TRIGGER is not a trap cursor");
});

test.after(() => setAudioPlayback(null));
