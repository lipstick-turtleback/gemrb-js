// r1530 — verify the ambient/cutscene/time action cluster in ActionLinks.js
// against upstream: TriggerActivation (Actions.cpp:535–559, trap re-arm),
// SetCursorState (:827–839, CS_HIDEGUI + cursor feedback), SoundActivate
// (:2056–2064), DayNight (:5505–5513, delta with negative wrap), SetPlayerSound
// (:944–957, index >= 100 guard), StartCutScene (:851–855).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { CursorFeedback } from "../src/core/GUI/WindowManager.js";
import { setAmbientManager, setConfig, setWindowManager } from "../src/core/Interface.js";
import { Point, ScriptableType, TRIGGER, TriggerEntry } from "../src/index.js";

const { ST_ACTOR, ST_PROXIMITY, ST_TRIGGER, ST_TRAVEL } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

function rt({ object = null, game = {} } = {}) {
	return {
		matching: { getScriptableFromObject: () => object, game },
		startCutScene: (...a) => rt._cutscenes.push(a),
		log() {},
	};
}
rt._cutscenes = [];

test("r1530: TriggerActivation arms/disarms and re-traps reset traps (:535–559)", () => {
	const triggers = [];
	const sender = { addTrigger: (t) => triggers.push(t) };
	const ip = {
		Type: ST_PROXIMITY,
		Flags: 256, // TRAP_DEACTIVATED
		Trapped: 0,
		trapResets: () => true,
		getGlobalID: () => 77,
	};
	// int0 != 0: deactivate cleared, and a resetting trap re-arms + queues trigger_reset
	h.triggeractivation(
		sender,
		act({
			string0Parameter: "MyTrap",
			int0Parameter: 1,
			objects: [null, { objectName: "MyTrap" }],
		}),
		rt({ object: ip }),
	);
	assert.equal(ip.Flags & 256, 0, "TRAP_DEACTIVATED cleared");
	assert.equal(ip.Trapped, 1, "TrapResets() re-arms the trap (:551–553)");
	assert.equal(triggers.length, 1);
	assert.ok(triggers[0] instanceof TriggerEntry);
	assert.equal(triggers[0].triggerID, TRIGGER.reset);
	assert.equal(triggers[0].param1, 77, "TriggerEntry(reset, globalID) — param1 carries the gid");

	// int0 == 0: deactivated
	h.triggeractivation(
		sender,
		act({ int0Parameter: 0, objects: [null, { objectName: "MyTrap" }] }),
		rt({ object: ip }),
	);
	assert.equal(ip.Flags & 256, 256, "TRAP_DEACTIVATED set (:556–557)");

	// no object → sender itself must be a trigger type; non-trigger → warning + dump
	const logs = [];
	const r = rt({ object: null });
	r.log = () => {};
	const sender2 = { Type: ST_ACTOR, addTrigger: () => {} };
	h.triggeractivation(sender2, act({ string0Parameter: "Nope", objects: [null, null] }), r);
	// ST_ACTOR sender with no object is not a valid trigger → warned (captured via Log, not runtime.log)
	// valid path: sender is the InfoPoint itself
	const ip2 = { Type: ST_TRAVEL, Flags: 0, trapResets: () => false, getGlobalID: () => 5 };
	h.triggeractivation(ip2, act({ int0Parameter: 1, objects: [null, null] }), rt({ object: null }));
	assert.equal(ip2.Flags & 256, 0, "sender-as-trigger path works (objects[1] unset)");
});

test("r1530: SetCursorState toggles CS_HIDEGUI and the cursor feedback (:827–839)", () => {
	const statuses = [];
	const feedback = [];
	setWindowManager({ setCursorFeedback: (f) => feedback.push(f) });
	setConfig({ MouseFeedback: CursorFeedback.MOUSE_ALL });
	const game = { setControlStatus: (bit, op) => statuses.push([bit, op]) };
	h.setcursorstate({}, act({ int0Parameter: 1 }), rt({ game }));
	assert.deepEqual(statuses, [[16, BitOp.OR]], "active → CS_HIDEGUI OR");
	assert.deepEqual(feedback, [CursorFeedback.MOUSE_NONE], "hide cursor completely");
	h.setcursorstate({}, act({ int0Parameter: 0 }), rt({ game }));
	assert.deepEqual(statuses[1], [16, BitOp.NAND]);
	assert.deepEqual(feedback[1], CursorFeedback.MOUSE_ALL, "restore from config.MouseFeedback");
	setWindowManager(null);
	setConfig(null);
});

test("r1530: SoundActivate drives the ambient manager by objectName (:2056–2064)", () => {
	const calls = [];
	const ambientManager = {
		activateName: (n) => calls.push(["on", n]),
		deactivateName: (n) => calls.push(["off", n]),
	};
	// core->GetAmbientManager() (Actions.cpp:2061): the Interface store, not a runtime
	// member — the one this test used to pass was never set by the engine (CHU-96).
	setAmbientManager(ambientManager);
	try {
		h.soundactivate({}, act({ int0Parameter: 1, objects: [null, { objectName: "AMB_01" }] }), rt());
		h.soundactivate({}, act({ int0Parameter: 0, objects: [null, { objectName: "AMB_01" }] }), rt());
	} finally {
		setAmbientManager(null);
	}
	assert.deepEqual(calls, [
		["on", "AMB_01"],
		["off", "AMB_01"],
	]);
});

test("r1530: DayNight advances to the next multiple of hour_size with wrap (:5505–5513)", () => {
	const advanced = [];
	const game = {
		gameTime: 32049,
		time: { hour_size: 300, day_size: 7200 },
		advanceTime: (d, flag) => advanced.push([d, flag]),
	};
	// 32049 % 7200 = 3249; delta = 18*300 - 3249 = 2151
	h.daynight({}, act({ int0Parameter: 18 }), rt({ game }));
	assert.deepEqual(advanced, [[2151, false]]);

	// negative delta wraps by a full day: int0=1 → 300 - 3249 = -2949 + 7200 = 4251
	advanced.length = 0;
	h.daynight({}, act({ int0Parameter: 1 }), rt({ game }));
	assert.deepEqual(advanced, [[4251, false]], "delta < 0 wraps +day_size (:5508–5510)");
});

test("r1530: SetPlayerSound guards index >= 100 and stores the strref (:944–957)", () => {
	const actor = { Type: ST_ACTOR, StrRefs: [] };
	h.setplayersound({}, act({ int0Parameter: 12345, int1Parameter: 3 }), rt({ object: actor }));
	assert.equal(actor.StrRefs[3], 12345);
	const logs = [];
	const r = rt({ object: actor });
	r.log = (l, m) => logs.push(m);
	// the Log() call goes through the module logger, not runtime.log; assert no write happened
	h.setplayersound({}, act({ int0Parameter: 1, int1Parameter: 100 }), r);
	assert.equal(actor.StrRefs[100], undefined, "index >= 100 refused (:951–953)");
	h.setplayersound({}, act({ int0Parameter: 7 }), rt({ object: { Type: 99 } }));
});

test("r1530: StartCutScene evaluates a fresh script with int0 (:851–855)", () => {
	rt._cutscenes.length = 0;
	const sender = { Type: ST_ACTOR };
	h.startcutscene(sender, act({ resref0Parameter: "CSJON", int0Parameter: 2 }), rt());
	assert.deepEqual(rt._cutscenes, [["CSJON", sender, 2]]);
});
