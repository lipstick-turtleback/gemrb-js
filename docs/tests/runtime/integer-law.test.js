// SPDX-License-Identifier: GPL-2.0-or-later
// The integer law of docs/engine/mechanics/runtime/integer-law.md, taken from the
// page's own table and driven through the real modules — the engine half lives in
// `packages/engine/test/r2086-integer-law.test.js`, this chapter pins the three
// mechanisms as a reader meets them, plus the gate that keeps them:
//  - bits at rest: a stat array holds the ieDword pattern (Actor.h:448–452), so
//    `-4` is stored `0xFFFFFFFC` and an unsigned consumer is C++'s;
//  - type at the edge: `signedStat` is the `(int)` cast, applied where C++'s
//    parameter is signed (DataStream.cpp:76–108 for the reader side);
//  - the labels: a display read narrows above INT32_MAX (GUIScript.cpp:6132);
//  - check-ie-numbers: a new raw stat write or hand-rolled point pair fails.
import assert from "node:assert/strict";
import test from "node:test";
import { signedStat, statArray, toStat } from "../../../packages/engine/src/core/ie_types.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { getPlayerStat } from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";
import { violations } from "../../../scripts/check-ie-numbers.mjs";

test("bits at rest: a stat write is the two's-complement pattern, not a float", () => {
	const stats = statArray(8, [-4, -10, 3]);
	assert.deepEqual(Array.from(stats).slice(0, 3), [0xfffffffc, 0xfffffff6, 3]);
	// a write through the actor keeps the same law, and a read is a raw ieDword
	const actor = new Actor({});
	actor.setBase(IE.IE_MAXHITPOINTS, 60);
	actor.setBaseHP(-10);
	assert.equal(actor.getBase(IE.IE_HITPOINTS), 0xfffffff6);
	// …which is why upstream's unsigned tests need no fold at the read site
	assert.equal(actor.getBase(IE.IE_HITPOINTS) > 0, true);
	assert.equal(actor.getBase(IE.IE_HITPOINTS) <= 0, false);
});

test("type at the edge: the cast belongs to the C++-signed parameter", () => {
	// `int mod` receives the payload, so the cast is here and nowhere else
	assert.equal(signedStat(0xfffffffc), -4);
	assert.equal(signedStat(4), 4);
	assert.equal(signedStat(toStat(-1234)), -1234);
	// the payload is the same value the ITM writes; only the cast decides
	const penalty = 0xfffffffc;
	assert.equal(4 + penalty, 4294967296); // no cast: the ±4.29e9 defect (ATTR-1)
	assert.equal(4 + signedStat(penalty), 0); // cast: C++'s arithmetic
});

test("the labels: a display read narrows above INT32_MAX, and 0 is not 'downed'", () => {
	const actor = new Actor({});
	actor.Modified[IE.IE_HITPOINTS] = -10;
	actor.BaseStats[IE.IE_HITPOINTS] = -10;
	actor.hasVisibleHP = () => true;
	assert.equal(getPlayerStat(actor, IE.IE_HITPOINTS), -10);
	// the boundary is strict `>`, so INT32_MAX itself stays positive
	const stub = (value) => ({
		getStat: () => value,
		getBase: () => value,
		hasVisibleHP: () => true,
	});
	assert.equal(getPlayerStat(stub(0x7fffffff), IE.IE_STR), 0x7fffffff);
	assert.equal(getPlayerStat(stub(0x80000000), IE.IE_STR), 0x80000000);
	assert.equal(getPlayerStat(stub(0x80000001), IE.IE_STR), -2147483647);
});

test("the gate: an over-ratchet file fails, a reshaped one passes", () => {
	// The gate's own law, on the shapes it reads (a raw write, a hand-rolled pair),
	// so the two ratchets cannot be raised by a passing run: a file needs an entry
	// in the ratchet, and the entry only ever falls.
	const writes = new Map([["packages/engine/src/plugins/NewImporter.js", 1]]);
	const ratchet = new Map(); // the file is new, so it is allowed nothing
	const [statError] = violations(
		{ statWrites: writes, pointPairs: new Map() },
		{
			STAT_WRITE_RATCHET: ratchet,
		},
	);
	assert.match(statError, /NewImporter\.js: 1 raw stat write/);
	assert.match(statError, /move it into a setter/);

	// the fix the message names: no write, no violation
	assert.deepEqual(
		violations(
			{ statWrites: new Map(), pointPairs: new Map() },
			{
				STAT_WRITE_RATCHET: ratchet,
			},
		),
		[],
	);

	// …and the same for the point/size shape (SIGN-1…4)
	const pairs = new Map([["packages/engine/src/plugins/AREImporter/AREFormat.js", 25]]);
	const [pairError] = violations(
		{ statWrites: new Map(), pointPairs: pairs },
		{
			POINT_PAIR_RATCHET: new Map([["packages/engine/src/plugins/AREImporter/AREFormat.js", 24]]),
		},
	);
	assert.match(pairError, /25 hand-rolled point\/size read/);
	assert.match(pairError, /use readPoint\/readSize\/readRegion/);
});
