// SPDX-License-Identifier: GPL-2.0-or-later
// r1834 (plan §7.1 step 2): StatTriggerLinks' event triggers. Their law is the *dispatch*: which
// MatchTrigger/MatchTriggerWithObject id is asked, whether the object parameter and int0 are handed
// over, and the extra gate (SecretDoorDetected's door type + open state). Oracles:
// TargetUnreachable (Triggers.cpp:2977–2980), TriggerClick as a triggernames row (GameScript.cpp:464),
// FailedToOpen (:147), TrapTriggered (:3307–3310), TurnedBy (:4267–4270), SpellCast family
// (:4216–4234), SecretDoorDetected (:4840–4850).

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { TRIGGER } from "../src/core/Scriptable/Scriptable.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** A sender that records the event queries instead of answering them from a queue. */
function mkSender({ fired = false } = {}) {
	const calls = [];
	return {
		calls,
		matchTrigger: (id, ...rest) => {
			calls.push(["match", id, ...rest]);
			return fired;
		},
		matchTriggerWithObject: (id, object, int0) => {
			calls.push(["matchObject", id, object, int0]);
			return fired;
		},
	};
}

const trig = (o = {}) => ({ int0Parameter: 0, objectParameter: null, ...o });

test("TargetUnreachable asks MatchTrigger(targetunreachable) (Triggers.cpp:2977–2980)", () => {
	const fired = mkSender({ fired: true });
	assert.equal(handlers.targetunreachable(fired, trig()), 1);
	assert.deepEqual(fired.calls, [["match", TRIGGER.targetunreachable]]);
	const quiet = mkSender();
	assert.equal(handlers.targetunreachable(quiet, trig()), 0);
});

test("TriggerClick and FailedToOpen are the Clicked/OpenFailed object events (GameScript.cpp:464, 147)", () => {
	const click = mkSender({ fired: true });
	const object = { objectFields: [1] };
	assert.equal(handlers.triggerclick(click, trig({ objectParameter: object })), 1);
	assert.deepEqual(click.calls, [["matchObject", TRIGGER.clicked, object, 0]]);

	const failed = mkSender({ fired: true });
	assert.equal(handlers.failedtoopen(failed, trig({ objectParameter: object })), 1);
	assert.deepEqual(failed.calls, [["matchObject", TRIGGER.failedtoopen, object, 0]]);
});

test("TrapTriggered and TurnedBy are plain object events, int0 not forwarded (Triggers.cpp:3307–3310, 4267–4270)", () => {
	const trap = mkSender({ fired: true });
	handlers.traptriggered(trap, trig({ int0Parameter: 7 }));
	assert.deepEqual(trap.calls, [["matchObject", TRIGGER.traptriggered, null, 0]], "int0 stays 0");
	const turned = mkSender({ fired: true });
	handlers.turnedby(turned, trig({ int0Parameter: 7 }));
	assert.deepEqual(turned.calls, [["matchObject", TRIGGER.turnedby, null, 0]]);
});

test("the SpellCast family forwards int0 as the casting-mode filter (Triggers.cpp:4216–4234)", () => {
	for (const [name, id] of [
		["spellcast", TRIGGER.spellcast],
		["spellcastpriest", TRIGGER.spellcastpriest],
		["spellcastinnate", TRIGGER.spellcastinnate],
		["spellcastonme", TRIGGER.spellcastonme],
	]) {
		const sender = mkSender({ fired: true });
		const object = { objectFields: [2] };
		assert.equal(
			handlers[name](sender, trig({ int0Parameter: 3, objectParameter: object })),
			1,
			name,
		);
		assert.deepEqual(sender.calls, [["matchObject", id, object, 3]], name);
	}
});

test("SecretDoorDetected requires a door, the event, and a matching open state (Triggers.cpp:4840–4850)", () => {
	const door = (open) => ({
		Type: ScriptableType.ST_DOOR,
		getGlobalID: () => 42,
		isOpen: () => open,
	});
	const sender = mkSender({ fired: true });
	assert.equal(
		handlers.secretdoordetected(sender, trig({ int0Parameter: 1 }), {
			matching: { getScriptableFromObject: () => door(true) },
		}),
		1,
	);
	assert.deepEqual(
		sender.calls,
		[["match", TRIGGER.secreddoordetected, 42]],
		"upstream's own misspelling",
	);

	// A closed door with int0 = 1 fails the state compare, an open one with int0 = 0 too.
	assert.equal(
		handlers.secretdoordetected(sender, trig({ int0Parameter: 1 }), {
			matching: { getScriptableFromObject: () => door(false) },
		}),
		0,
	);
	assert.equal(
		handlers.secretdoordetected(sender, trig({ int0Parameter: 0 }), {
			matching: { getScriptableFromObject: () => door(true) },
		}),
		0,
	);
	// A non-door target never reaches the event query.
	const before = sender.calls.length;
	assert.equal(
		handlers.secretdoordetected(sender, trig({ int0Parameter: 1 }), {
			matching: { getScriptableFromObject: () => ({ Type: ScriptableType.ST_CONTAINER }) },
		}),
		0,
	);
	assert.equal(sender.calls.length, before, "no event query for a non-door");
});
