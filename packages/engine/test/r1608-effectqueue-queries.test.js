// SPDX-License-Identifier: GPL-2.0-or-later
// r1608 — EffectQueue query laws, audited 1:1 this round and pinned (ported but
// untested):
//   - MaxParam1 (EffectQueue.cpp:1963–1977): over live effects with a matching
//     opcode, returns the max signed Parameter1 (positive=true) or min
//     (positive=false); dead timing modes are skipped (MATCH_LIVE_FX).
//   - HasOpcodeWithResource (EffectQueue.cpp:2069–2079): first live effect with
//     the opcode AND Resource match, else null.
//   - ModifyAllEffectSources (EffectQueue.cpp:349–354): sets Source on every
//     effect, live or not.

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { EffectQueue } from "../src/core/EffectQueue.js";

const mkQueue = () =>
	new EffectQueue({
		resolveEffect: (name) => ({ CHAOSSHIELD: 100, OTHER: 200 })[name] ?? -1,
	});

const fx = (Opcode, Parameter1, TimingMode = 0, Resource = "", Source = null) => ({
	Opcode,
	Parameter1,
	TimingMode,
	Resource,
	Source,
});

test("r1608 MaxParam1: live-only, max for positive, min for negative, signed param (EffectQueue.cpp:1936–1952)", () => {
	const q = mkQueue();
	q.effects = [
		fx(100, 5), // live
		fx(100, 0xfffffffb), // live, signed = -5
		fx(100, 9, 3), // timing mode 3 → not live → skipped
		fx(200, 42), // wrong opcode
	];
	assert.equal(q.maxParam1(100, true), 5, "positive: max of {5, -5}");
	assert.equal(q.maxParam1(100, false), -5, "negative: min of {5, -5}");
	assert.equal(q.maxParam1(200, true), 42);
	assert.equal(q.maxParam1(999, true), 0, "no matching opcode → 0");
	// name ref resolves through the service
	assert.equal(q.maxParam1("CHAOSSHIELD", true), 5);
	assert.equal(q.maxParam1("MISSING", true), 0, "unresolved ref → opcode < 0 → 0");
});

test("r1608 HasOpcodeWithResource: first live opcode+resource match, else null (EffectQueue.cpp:2296–2307)", () => {
	const q = mkQueue();
	const a = fx(100, 1, 0, "RES1");
	const dead = fx(100, 2, 3, "RES1"); // not live → skipped
	const b = fx(100, 3, 0, "RES2");
	q.effects = [dead, a, b];
	assert.equal(q.hasOpcodeWithResource(100, "RES1"), a, "dead one skipped, live one found");
	assert.equal(q.hasOpcodeWithResource(100, "RES2"), b);
	assert.equal(q.hasOpcodeWithResource(100, "NOPE"), null);
	assert.equal(q.hasOpcodeWithResource(200, "RES1"), null, "opcode mismatch");
});

test("r1608 ModifyAllEffectSources sets Source on every effect incl. dead ones (EffectQueue.cpp:2324–2329)", () => {
	const q = mkQueue();
	const p = new Point(7, 9);
	const live = fx(100, 1, 0, "R", null);
	const dead = fx(100, 2, 3, "R", new Point(1, 1));
	q.effects = [live, dead];
	q.modifyAllEffectSources(p);
	assert.deepEqual(
		[live.Source.x, live.Source.y],
		[7, 9],
		"Source copied by value (C++ `fx.Source = source`)",
	);
	assert.deepEqual([dead.Source.x, dead.Source.y], [7, 9], "no liveness filter here");
});
