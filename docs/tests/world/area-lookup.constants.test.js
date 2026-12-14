// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-lookup.md §"Lookup scopes" — the constructor constants and the
// tick-phase gate the page states as numbers, none of which the search-order chapter test covers:
//   Scriptable.h:72,79,80   IF_USEDSAVE 0x400, IF_ACTIVE 0x10000, IF_VISIBLE 0x40000;
//   Scriptable.h:66         IF_NOINT 32 (0x20).
//   Scriptable.cpp:28,45    `globalActorCounter` starts at 10000 and each construction stores
//                           `++globalActorCounter`, so the first ID is 10001 and zero can never
//                           match (the page's "a zero ID can never match").
//   Scriptable.cpp:191      `if (Ticks % 16 != globalID % 16 && (Type != ST_AREA || Ticks > 1))`
//                           — the phase gate, with the area's initial update exempted.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import {
	IF,
	resetGlobalActorCounter,
	Scriptable,
} from "../../../packages/engine/src/core/Scriptable/Scriptable.js";

test("the constructor flag words match Scriptable.h", () => {
	assert.deepEqual(
		[IF.NOINT, IF.USEDSAVE, IF.ACTIVE, IF.VISIBLE],
		[0x20, 0x400, 0x10000, 0x40000],
		"Scriptable.h:66,72,79,80",
	);
});

test("the shared counter hands out 10001 first, and never hands out zero", () => {
	resetGlobalActorCounter();
	const a = new Scriptable();
	assert.equal(a.globalID, 10001, "10000 + 1");
	const b = new Scriptable();
	assert.equal(b.globalID, 10002, "plus one per construction");
	// A zero ID is what the lookup rejects; nothing in the sequence can be zero (a miss returns
	// null), which is why the page's "a zero ID can never match" is a property of the counter.
	assert.notEqual(a.globalID, 0);
	assert.notEqual(b.globalID, 0);
	resetGlobalActorCounter();
});

test("the tick-phase gate holds an out-of-phase scriptable and lets the area's first tick through", () => {
	const make = (ticks, type) => {
		const s = new Scriptable(); // a real instance: tickScripting touches private fields later
		s.Ticks = ticks;
		s.globalID = 10001; // 10001 % 16 === 1
		s.Type = type;
		s.ScriptTicks = 0;
		return s;
	};
	// The gate is the only early return before `ScriptTicks++` (Scriptable.cpp:191), so the
	// counter is the observable: held means 0, past-the-gate means 1 (the body may then throw on
	// seams this fixture does not supply, which happens after the increment).
	const run = (s) => {
		try {
			s.tickScripting();
		} catch {
			/* past the gate */
		}
		return s.ScriptTicks;
	};
	assert.equal(run(make(2, ScriptableType.ST_TRIGGER)), 0, "2 % 16 !== 1 % 16 — held");
	assert.equal(run(make(1, ScriptableType.ST_TRIGGER)), 1, "1 % 16 === 1 % 16 — ticked");
	// 9 and 1 collide under a modulus of 8, so this vector is what makes the law "16" and not
	// "some power of two" (a `% 8` port ticks here; upstream holds).
	assert.equal(run(make(9, ScriptableType.ST_TRIGGER)), 0, "9 % 16 !== 1 % 16 — held");
	// ST_AREA is exempt while Ticks <= 1 (`(Type != ST_AREA || Ticks > 1)`): its initial update
	// runs out of phase and everything after it obeys the gate again.
	assert.equal(run(make(1, ScriptableType.ST_AREA)), 1, "the area's initial update is exempt");
	assert.equal(run(make(2, ScriptableType.ST_AREA)), 0, "after Ticks > 1 the phase holds it");
});
