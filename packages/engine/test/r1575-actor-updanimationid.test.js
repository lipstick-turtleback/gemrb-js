// r1575 — verify UpdateAnimationID (Actor.cpp:11514–11543) in Actor.js against upstream:
// newAnimID = avBase; no-change when avBase == 0 or curAnimID outside [avBase, avBase+0x1000]
// → 1; !InParty → 1; each avPrefix row adds avtable[GetBase/GetSafeStat(av.stat)][0]
// (missing table → −3); BaseStats[IE_ANIMATION_ID] updated when changed; !derived →
// SetAnimationID(newAnimID) + SetStance(avStance) when avStance != −1; returns 0.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE } from "../src/index.js";

function mkActor({ avBase = 0x6000, avPrefix = [], avStance = -1, inParty = 1 } = {}) {
	const calls = { setAnim: [], stance: [] };
	const a = new Actor({});
	a.avBase = avBase;
	a.avPrefix = avPrefix;
	a.avStance = avStance;
	a.InParty = inParty;
	a.BaseStats[IE.IE_ANIMATION_ID] = 0x6000;
	a.Modified[IE.IE_ANIMATION_ID] = 0x6000;
	a.getSafeStat = (s) => a.Modified[s];
	a.setAnimationID = (id) => calls.setAnim.push(id);
	a.setStance = (s) => calls.stance.push(s);
	return { a, calls };
}

test("r1575: no-change guards → 1 (:11518–11520)", () => {
	assert.equal(mkActor({ avBase: 0 }).a.updateAnimationID(false), 1, "avBase 0 → 1");
	// non-derived reads curAnimID = avBase, so the range check only bites for derived=true
	const low = mkActor({ avBase: 0x6000 });
	low.a.Modified[IE.IE_ANIMATION_ID] = 0x5fff; // GetSafeStat below avBase
	assert.equal(low.a.updateAnimationID(true), 1, "derived && curAnimID < avBase → 1 (:11518)");
	const high = mkActor({ avBase: 0x6000 });
	high.a.Modified[IE.IE_ANIMATION_ID] = 0x6000 + 0x1000 + 1;
	assert.equal(high.a.updateAnimationID(true), 1, "derived && curAnimID > avBase + 0x1000 → 1");
	const edge = mkActor({ avBase: 0x6000 });
	edge.a.Modified[IE.IE_ANIMATION_ID] = 0x6000 + 0x1000; // boundary inclusive
	assert.equal(edge.a.updateAnimationID(true), 0, "boundary avBase + 0x1000 is allowed");
	assert.equal(
		mkActor({ inParty: 0 }).a.updateAnimationID(false),
		1,
		"!InParty → 1 (only PCs change)",
	);
});

test("r1575: avPrefix additive modifiers, missing table → −3, set + stance when !derived (:11522–11541)", () => {
	const raceTable = { queryFieldUnsigned: (stat) => stat * 0x10 };
	const genderTable = { queryFieldUnsigned: (stat) => stat };
	const { a, calls } = mkActor({
		avBase: 0x6000,
		avPrefix: [
			{ stat: IE.IE_RACE, avtable: raceTable },
			{ stat: IE.IE_SEX, avtable: genderTable },
		],
		avStance: 18,
	});
	a.BaseStats[IE.IE_RACE] = 1; // → +0x10
	a.BaseStats[IE.IE_SEX] = 2; // → +2
	a.Modified[IE.IE_RACE] = 1;
	a.Modified[IE.IE_SEX] = 2;
	assert.equal(a.updateAnimationID(false), 0);
	assert.equal(a.BaseStats[IE.IE_ANIMATION_ID], 0x6012, "avBase + race + sex");
	assert.deepEqual(calls.setAnim, [0x6012], "SetAnimationID(newAnimID) (:11537)");
	assert.deepEqual(calls.stance, [18], "avStance 18 (IE_ANI_PST_START) → SetStance (:11539–11540)");

	const missing = mkActor({ avPrefix: [{ stat: IE.IE_RACE, avtable: null }] });
	assert.equal(missing.a.updateAnimationID(false), -3, "missing avtable → −3 (:11526–11528)");
});

test("r1575: derived=true reads GetSafeStat and skips SetAnimationID/SetStance (:11518, :11531, :11536–11541)", () => {
	const raceTable = { queryFieldUnsigned: (stat) => stat * 0x10 };
	const { a, calls } = mkActor({
		avBase: 0x6000,
		avPrefix: [{ stat: IE.IE_RACE, avtable: raceTable }],
		avStance: 18,
	});
	a.BaseStats[IE.IE_RACE] = 1;
	a.Modified[IE.IE_RACE] = 5; // derived reads the modified stat
	assert.equal(a.updateAnimationID(true), 0);
	assert.equal(
		a.BaseStats[IE.IE_ANIMATION_ID],
		0x6050,
		"derived: GetSafeStat(IE_RACE) = 5 → +0x50",
	);
	assert.equal(calls.setAnim.length, 0, "derived → no SetAnimationID");
	assert.equal(calls.stance.length, 0, "derived → no SetStance");

	// unchanged id → no SetBase, but still returns 0 and (non-derived) re-sets animation
	const same = mkActor({ avBase: 0x6000, avPrefix: [], avStance: -1 });
	same.a.BaseStats[IE.IE_ANIMATION_ID] = 0x6000;
	assert.equal(same.a.updateAnimationID(false), 0);
	assert.deepEqual(same.calls.setAnim, [0x6000], "SetAnimationID still called when !derived");
	assert.equal(same.calls.stance.length, 0, "avStance −1 → no stance change (:11539)");
});
