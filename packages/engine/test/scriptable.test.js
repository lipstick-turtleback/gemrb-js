// Wave-2 faithful port pins: core/Scriptable/Scriptable base state slice
// (round 321). Construction/flags/triggers/timers/action-queue/accessors,
// with a minimal Actor-like subclass for the stat-dependent methods.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CT,
	GFFlags,
	IE,
	IF,
	MAX_SCRIPTS,
	Point,
	resetGlobalActorCounter,
	SCR,
	Scriptable,
	ScriptableType,
	StoredObjects,
	TRIGGER,
	TriggerEntry,
	XP,
} from "../src/index.js";

// Minimal Actor-like subclass for the stat-dependent base methods.
class TestActor extends Scriptable {
	constructor(services, stats = {}) {
		super(ScriptableType.ST_ACTOR, services);
		this.stats = stats;
		this.moving = false;
	}
	getStat(id) {
		return this.stats[id] ?? 0;
	}
	getLongName() {
		return "Test Actor";
	}
	hasMovementInProgress() {
		return this.moving;
	}
	dump() {
		return "actor";
	}
}

test("construction: globalID, InternalFlags, oncreation trigger (Scriptable.cpp:39–62)", () => {
	resetGlobalActorCounter();
	const a = new Scriptable(ScriptableType.ST_ACTOR);
	assert.equal(a.getGlobalID(), 10001);
	const b = new Scriptable(ScriptableType.ST_ACTOR);
	assert.equal(b.getGlobalID(), 10002);
	assert.equal(
		a.InternalFlags,
		IF.VISIBLE | IF.USEDSAVE | IF.FORCEUPDATE,
		"actor flags + oncreation ImmediateEvent",
	);
	const door = new Scriptable(ScriptableType.ST_DOOR);
	assert.equal(
		door.InternalFlags,
		IF.ACTIVE | IF.VISIBLE | IF.NOINT | IF.FORCEUPDATE,
		"non-actor flags",
	);
	assert.ok(a.matchTrigger(TRIGGER.oncreation), "oncreation trigger added");
	// START_ACTIVE feature
	const active = new Scriptable(ScriptableType.ST_ACTOR, {
		hasFeature: (f) => f === GFFlags.START_ACTIVE,
	});
	assert.ok(active.InternalFlags & IF.ACTIVE);
});

test("locals + script name + dialog (Scriptable.cpp:73–100)", () => {
	const s = new Scriptable(ScriptableType.ST_GLOBAL);
	s.locals.create("Chapter", 3);
	assert.equal(s.getLocal("Chapter", 0), 3);
	assert.equal(s.getLocal("chapter", 0), 3, "case-insensitive");
	assert.equal(s.getLocal("Missing", 99), 99);
	s.setScriptName("My Script Name");
	assert.equal(s.getScriptName(), "MyScriptName", "MakeVariable strips spaces");
	s.setDialog("DLG1");
	assert.equal(s.getDialog(), "DLG1");
	s.setDialog("");
	assert.equal(s.getDialog(), "DLG1", "empty does not clear");
});

test("internal flags: hide/interrupt/activate (Scriptable.cpp:582–627)", () => {
	const s = new Scriptable(ScriptableType.ST_DOOR);
	s.hide();
	assert.ok(!(s.getInternalFlag() & IF.VISIBLE));
	s.unhide();
	assert.ok(s.getInternalFlag() & IF.VISIBLE);
	s.interrupt();
	assert.ok(!(s.getInternalFlag() & IF.NOINT));
	s.noInterrupt();
	assert.ok(s.getInternalFlag() & IF.NOINT);
	s.deactivate();
	assert.ok(!(s.getInternalFlag() & IF.ACTIVE));
	s.activate();
	assert.ok(s.getInternalFlag() & IF.ACTIVE);
	assert.ok(!(s.getInternalFlag() & IF.IDLE));
	s.immediateEvent();
	assert.ok(s.getInternalFlag() & IF.FORCEUPDATE);
});

test("triggers: add/match/getMatching/clear + LastTrigger (Scriptable.cpp:629–694)", () => {
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		triggerSaved: (id) => id === TRIGGER.attackedby,
	});
	s.clearTriggers();
	s.addTrigger(new TriggerEntry(TRIGGER.attackedby, 42));
	assert.ok(s.matchTrigger(TRIGGER.attackedby));
	assert.ok(s.matchTrigger(TRIGGER.attackedby, 42));
	assert.ok(!s.matchTrigger(TRIGGER.attackedby, 99));
	assert.equal(s.objects.LastTrigger, 42, "TF_SAVED trigger sets LastTrigger");
	const t = s.getMatchingTrigger(TRIGGER.attackedby);
	assert.equal(t.param1, 42);
	t.flags = 1;
	assert.equal(s.getMatchingTrigger(TRIGGER.attackedby, 1), null, "notflags excludes");
	s.addTrigger(new TriggerEntry(TRIGGER.help, 7));
	assert.equal(s.objects.LastTrigger, 42, "non-saved trigger does not overwrite");
	s.clearTriggers();
	assert.ok(!s.matchTrigger(TRIGGER.attackedby));
});

test("action queue + ClearActions skipFlags (Scriptable.cpp:371–505)", () => {
	const s = new Scriptable(ScriptableType.ST_GLOBAL);
	const a1 = { actionID: 1 };
	const a2 = { actionID: 2 };
	s.addAction(a1);
	s.addActionInFront(a2);
	assert.equal(s.getNextAction(), a2);
	assert.equal(s.popNextAction(), a2);
	assert.equal(s.popNextAction(), a1);
	assert.equal(s.popNextAction(), null);
	// clearActions resets targets
	s.addAction({ actionID: 3 });
	s.objects.LastTarget = 5;
	s.setWait(10);
	s.clearActions(0);
	assert.equal(s.actionQueue.length, 0);
	assert.equal(s.objects.LastTarget, 0);
	assert.equal(s.getWait(), 0);
	// skipFlags 3 preserves uninterruptible current action
	const s2 = new Scriptable(ScriptableType.ST_GLOBAL);
	s2.CurrentAction = { actionID: 9 };
	s2.CurrentActionInterruptible = false;
	s2.addAction({ actionID: 10 });
	s2.clearActions(3);
	assert.ok(s2.CurrentAction, "uninterruptible current preserved");
});

test("timers: start/active/expired one-shot (Scriptable.cpp:1654–1687)", () => {
	let now = 100;
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		getGameTime: () => now,
		defaultTicksPerSec: 15,
	});
	s.startTimer(1, 2); // 100 + 30 = 130
	assert.ok(s.timerActive(1));
	assert.ok(!s.timerExpired(1));
	now = 130;
	assert.ok(s.timerExpired(1), "expired at 130");
	assert.ok(!s.timerActive(1), "consumed after expiry check");
	assert.ok(!s.timerExpired(1), "second check false");
	assert.ok(!s.timerActive(99), "unknown timer");
});

test("stat-dependent methods via Actor subclass (Scriptable.cpp:155,1600–1652)", () => {
	const a = new TestActor({}, { [IE.IE_EA]: IE.EA_PC, [IE.IE_VISUALRANGE]: 30 });
	assert.ok(a.isPC());
	assert.equal(a.getVisualRange(), 30);
	assert.equal(a.getName(), "Test Actor");
	a.moving = true;
	assert.ok(a.inMove());
	// aura pollution
	a.AuraCooldown = 5;
	assert.ok(a.auraPolluted());
	a.stats[IE.IE_AURACLEANSING] = 1;
	assert.ok(!a.auraPolluted());
	assert.equal(a.AuraCooldown, 0, "improved alacrity cleanses");
	// non-actor visual range = VOODOO
	const door = new Scriptable(ScriptableType.ST_DOOR);
	assert.equal(door.getVisualRange(), 28);
	assert.equal(door.getName(), "Door");
	assert.ok(!door.isPC());
	// pst forces VOODOO even for actors
	const pst = new TestActor(
		{ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS },
		{ [IE.IE_VISUALRANGE]: 30 },
	);
	assert.equal(pst.getVisualRange(), 28);
});

test("SetPos + vocabularies (Scriptable.h)", () => {
	const s = new Scriptable(ScriptableType.ST_GLOBAL);
	s.setPos(new Point(35, 27));
	assert.equal(s.Pos.x, 35);
	assert.equal(s.SMPos.x, 2, "35/16");
	assert.equal(s.SMPos.y, 2, "27/12");
	assert.equal(SCR.DEFAULT, 7);
	assert.equal(MAX_SCRIPTS, 8);
	assert.equal(CT.WHOLE, 3);
	assert.equal(XP.LEARNSPELL, 2);
	assert.equal(IF.STOPATTACK, IF.JUSTDIED | IF.REALLYDIED | IF.CLEANUP | IF.IDLE);
	assert.equal(TRIGGER.clicked, 0x70);
	const so = new StoredObjects();
	assert.equal(so.LastSpellOnMe, 0xffffffff);
});

// Regression pin (2026-12-07, reported crash): Scriptable.h:356–357 declares AddAction twice — AddAction(std::string)
// (Scriptable.cpp:371–375) compiles the text, AddAction(Holder<Action>) (:377–411) queues the
// record. JS has one name, so a text argument used to land in the queue verbatim and the next
// ProcessActions threw on `action.objects[0]` (GameScript.js:551) — the travel-region click
// crash (GameControl.cpp:2450), which repeated every tick once the bad entry was popped.
test("AddAction(string) resolves the text overload (Scriptable.cpp:371–375)", () => {
	const compiled = [];
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		generateAction: (text) => {
			compiled.push(text);
			return { actionID: 1, objects: [null, null, null], flags: 0 };
		},
	});
	s.addAction("NIDSpecial2()");
	assert.deepEqual(compiled, ["NIDSpecial2()"], "the command string is compiled, not queued");
	const queued = s.getNextAction();
	assert.equal(typeof queued, "object", "the queue never holds the raw command string");
	assert.ok(Array.isArray(queued.objects), "ExecuteAction reads action.objects[0]");
});

test("a string action does not poison the queue: processActions survives it", () => {
	const seen = [];
	const runtime = {
		actionFlags: [],
		log: () => {},
		inDialog: () => false,
		isFading: () => false,
		isSavedTrigger: () => false, // the constructor's oncreation trigger
		// the exact read GameScript.cpp:2234 makes before dispatch (GameScript.js:551)
		executeAction: (_sender, action) => seen.push(action.objects[0]),
	};
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		scriptRuntime: runtime,
		generateAction: () => ({ actionID: 1, objects: [null, null, null], flags: 0 }),
	});
	s.addAction("LeaveParty()"); // GameControl.cpp:990's limb
	assert.doesNotThrow(() => s.processActions(runtime));
	assert.deepEqual(seen, [null], "the compiled record reached ExecuteAction");
});
