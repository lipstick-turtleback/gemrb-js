// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/scripting/events.md.
//
// The page's claim is that a *record* (TriggerEntry), the *readers* that inspect it
// and *LastTrigger* are three separate things. All of it is engine state, so the
// real objects are driven directly: Scriptable's trigger list (Scriptable.cpp:629–693),
// ScriptRuntime's negated evaluation (GameScript.cpp:2067–2093) and Map's two
// broadcast regions (Map.cpp:1899–1920).
//
// Not pinned here: which events a retail .bcs actually has pending (the page leaves
// that open) and SendTrigger's target resolution (covered by event-triggers.test.js).

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { ScriptRuntime } from "../../../packages/engine/src/core/GameScript/GameScript.js";
import {
	MAX_TRIGGERS,
	TF_NEGATE,
	TF_SAVED,
} from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import {
	Scriptable,
	TRIGGER,
	TriggerEntry,
} from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { GA } from "../../../packages/engine/src/includes/ie_stats.js";

/** Capture the engine's own log lines for the refusal paths the page promises. */
function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? { message: m } : m);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

/** A door with no area: the ctor queues OnCreation (Scriptable.cpp:60–62). */
const door = (services = {}) => new Scriptable(ScriptableType.ST_DOOR, services);

test("AddTrigger appends a copy per recipient, keeps duplicates in arrival order, and clears only the list", () => {
	const saved = { scriptRuntime: { isSavedTrigger: () => true } };
	const s = door(saved);
	// Base construction is 0x36, 0, 0 (Scriptable.cpp:60–62) — the page's first producer.
	assert.deepEqual(
		s.triggers.map((t) => [t.triggerID, t.param1, t.param2, t.flags]),
		[[TRIGGER.oncreation, 0, 0, 0]],
	);
	const hit = new TriggerEntry(0x20, 10004, 7);
	s.addTrigger(hit);
	hit.param2 = 9; // the producer's later writes must not reach the record
	s.addTrigger(new TriggerEntry(0x20, 10004, 7)); // duplicates are preserved
	assert.deepEqual(
		s.triggers.map((t) => [t.triggerID, t.param1, t.param2]),
		[
			[0x36, 0, 0],
			[0x20, 10004, 7],
			[0x20, 10004, 7],
		],
	);
	// LastTrigger follows the delivery, not the read (Scriptable.cpp:642–657).
	assert.equal(s.objects.LastTrigger, 10004);
	// ClearTriggers empties the list only: the force bit and LastTrigger survive.
	s.InternalFlags |= 0x4000;
	s.clearTriggers();
	assert.deepEqual(s.triggers, []);
	assert.equal(s.objects.LastTrigger, 10004);
	assert.equal(s.InternalFlags & 0x4000, 0x4000);
	// A trigger without saved metadata delivers but writes nothing.
	const plain = door();
	plain.objects.LastTrigger = 42;
	plain.addTrigger(new TriggerEntry(0x20, 10004, 7));
	assert.equal(plain.objects.LastTrigger, 42, "TF_SAVED is the gate");
});

test("the three readers: MatchTrigger on param1, MatchTriggerWithObject on param2 + actor, GetMatchingTrigger on flags", () => {
	const asked = [];
	const s = door({
		scriptRuntime: {
			isSavedTrigger: () => false,
			matching: {
				matchActor: (sender, id, obj) => {
					asked.push([id, obj?.name ?? null]);
					return id === 10004;
				},
			},
		},
	});
	s.clearTriggers();
	s.addTrigger(new TriggerEntry(0x24, 42));
	s.addTrigger(new TriggerEntry(0x20, 10004, 7));
	const target = { name: "pc" };
	// param 0 is a wildcard; a nonzero param must equal param1 (Scriptable.cpp:659–670).
	assert.equal(s.matchTrigger(0x24, 0), true);
	assert.equal(s.matchTrigger(0x24, 42), true);
	assert.equal(s.matchTrigger(0x24, 41), false);
	assert.equal(s.matchTrigger(0x21, 0), false);
	// The object reader filters param2 first, then delegates to MatchActor(sender, param1).
	assert.equal(s.matchTriggerWithObject(0x20, target, 7), true);
	assert.deepEqual(asked, [[10004, "pc"]]);
	assert.equal(s.matchTriggerWithObject(0x20, target, 9), false);
	// GetMatchingTrigger returns the record (not a boolean) and honours the `excluded` mask.
	const first = s.getMatchingTrigger(0x20, 0);
	assert.equal(first.param2, 7);
	assert.equal(s.getMatchingTrigger(0x20, 1), first, "flags are zero, so nothing is excluded");
	first.flags = 1;
	assert.equal(s.getMatchingTrigger(0x20, 1), null, "TEF_PROCESSED_EFFECTS skips it");
	assert.equal(s.getMatchingTrigger(0x24, 0).param1, 42, "and the other kind is unaffected");
});

test("SetLastTrigger refuses an id at the MAX_TRIGGERS bound, logs, and keeps the previous value", () => {
	const s = door({ scriptRuntime: { isSavedTrigger: () => true } });
	s.objects.LastTrigger = 7;
	// GameScript.h:337 — 300. Upstream asserts; the port logs (rule 12) and refuses.
	const { lines } = capture(() => s.setLastTrigger(MAX_TRIGGERS, 9));
	assert.equal(s.objects.LastTrigger, 7);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && l.message?.includes("out of range")),
		`got: ${JSON.stringify(lines)}`,
	);
	s.setLastTrigger(MAX_TRIGGERS - 1, 9);
	assert.equal(s.objects.LastTrigger, 9);
	// AddTrigger appends BEFORE the refusal, so the record survives and LastTrigger does not move.
	const before = s.triggers.length;
	s.addTrigger(new TriggerEntry(MAX_TRIGGERS + 2, 5));
	assert.equal(s.triggers.length, before + 1);
	assert.equal(s.objects.LastTrigger, 9);
	// TF_SAVED is 2 in the handler table, independent of the event's own flags (GameScript.h:254).
	assert.equal(TF_SAVED, 2);
});

test("a negated predicate evaluates the handler once and inverts its boolean — the page's four rows", () => {
	// ScriptRuntime is the object that owns the trigger table (GameScript.js:443–470).
	const triggers = [];
	triggers[TRIGGER.oncreation] = (sender) => (sender.pending.includes(0x36) ? 1 : 0);
	triggers[0x20] = (sender) => (sender.pending.includes(0x20) ? 1 : 0);
	const runtime = new ScriptRuntime({ triggers });
	const sender = (pending) => ({ pending, getScriptName: () => "door" });
	const rows = [
		[[0x36], 1, 0],
		[[0x36, 0x20], 1, 0],
		[[], 0, 1],
		[[0x20], 0, 1],
	].map(([pending, positive, negated]) => {
		const s = sender(pending);
		const on = runtime.evaluateTrigger({ triggerID: TRIGGER.oncreation, flags: 0 }, s);
		const not = runtime.evaluateTrigger({ triggerID: TRIGGER.oncreation, flags: TF_NEGATE }, s);
		return [on, not, positive, negated];
	});
	assert.deepEqual(rows, [
		[1, 0, 1, 0],
		[1, 0, 1, 0],
		[0, 1, 0, 1],
		[0, 1, 0, 1],
	]);
	// An unhandled opcode returns from the early branch (GameScript.cpp:2078–2083) BEFORE the
	// negation at :2087, so TF_NEGATE cannot turn an unlinkable code into a success.
	assert.equal(runtime.evaluateTrigger({ triggerID: 0x1234, flags: TF_NEGATE }, sender([])), 0);
});

test("SendTriggerToAll delivers to actors, then scriptables, then the area — sender included", () => {
	const s = door();
	s.Pos = new Point(0, 0);
	const seen = [];
	const kept = [];
	const mk = (name) => ({
		name,
		addTrigger: (e) => {
			seen.push([name, e.triggerID, e.param1]);
			kept.push([name, e]);
		},
	});
	const actors = [mk("a1"), mk("a2")];
	const others = [mk("door"), mk("chest")];
	s.area = {
		getAllActorsInRadius: (p, flags, radius) => {
			seen.push(["flags", flags, radius, p.x, p.y]);
			return actors;
		},
		getScriptablesInRect: (_p, radius) => {
			seen.push(["rect", radius]);
			return others;
		},
		addTrigger: (e) => seen.push(["area", e.triggerID, e.param1]),
	};
	s.sendTriggerToAll(new TriggerEntry(0x24, 42), 0);
	assert.deepEqual(seen, [
		// GA_NO_DEAD | GA_NO_UNSCHEDULED = 32 | 16384, radius 15 ft (Scriptable.cpp:914–928).
		["flags", 32 | 16384, 15, 0, 0],
		["a1", 0x24, 42],
		["a2", 0x24, 42],
		["rect", 15],
		["door", 0x24, 42],
		["chest", 0x24, 42],
		["area", 0x24, 42],
	]);
	// Each recipient got its own copy: editing one actor's record leaves the others alone.
	kept[0][1].param1 = 99;
	assert.deepEqual(
		kept.map(([name, e]) => [name, e.param1]),
		[
			["a1", 99],
			["a2", 42],
			["door", 42],
			["chest", 42],
		],
	);
});
