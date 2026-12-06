// r1575 — verify UpdateAnimationID (Actor.cpp:11514–11543) in Actor.js against upstream:
// newAnimID = avBase; no-change when avBase == 0 or curAnimID outside [avBase, avBase+0x1000]
// → 1; !InParty → 1; each avPrefix row adds avtable[GetBase/GetSafeStat(av.stat)][0]
// (missing table → −3); BaseStats[IE_ANIMATION_ID] updated when changed; !derived →
// SetAnimationID(newAnimID) + SetStance(avStance) when avStance != −1; returns 0.
//
// r1749 (wave-14 S1-01): the statics are *module* state filled by the `avprefix.2da` pass
// (Actor.cpp:252–259, 2247–2270, `applyAvatarTables`). The pin used to set `a.avBase` /
// `a.avPrefix` / `a.avStance` as instance fields — fields no production code writes — so it
// passed while the real method was a permanent no-op. It now drives the real state.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { applyAvatarTables } from "../src/core/Scriptable/Actor.js";
import { Actor, IE } from "../src/index.js";

/** A stand-in `avprefix.2da`: row 0 is (avBase, stanceOrStar), rows 1..n are (resref, *). */
function mkAvprefixTable({ base = 0x6000, stance = -1, refs = [] } = {}) {
	return {
		getRowCount: () => refs.length + 1,
		queryFieldSigned: (row, col) =>
			row === 0 && col === 0 ? base : row === 0 && col === 1 ? stance : 0,
		queryField: (row, col) => {
			if (row === 0 && col === 0) return String(base);
			if (row === 0 && col === 1) return stance === -1 ? "*" : String(stance);
			return col === 0 ? refs[row - 1] : "*";
		},
	};
}

function mkActor({ inParty = 1 } = {}) {
	const calls = { setAnim: [], stance: [] };
	const a = new Actor({});
	a.InParty = inParty;
	a.BaseStats[IE.IE_ANIMATION_ID] = 0x6000;
	a.Modified[IE.IE_ANIMATION_ID] = 0x6000;
	a.getSafeStat = (s) => a.Modified[s];
	a.setAnimationID = (id) => calls.setAnim.push(id);
	a.setStance = (s) => calls.stance.push(s);
	return { a, calls };
}

test("r1575: no-change guards → 1 (:11518–11520)", () => {
	applyAvatarTables(null, null, null); // no avprefix.2da: avBase stays 0
	assert.equal(mkActor().a.updateAnimationID(false), 1, "avBase 0 → 1");

	applyAvatarTables(
		mkAvprefixTable({ base: 0x6000 }),
		() => null,
		(v) => v,
	);
	// non-derived reads curAnimID = avBase, so the range check only bites for derived=true
	const low = mkActor();
	low.a.Modified[IE.IE_ANIMATION_ID] = 0x5fff; // GetSafeStat below avBase
	assert.equal(low.a.updateAnimationID(true), 1, "derived && curAnimID < avBase → 1 (:11518)");

	const high = mkActor();
	high.a.Modified[IE.IE_ANIMATION_ID] = 0x6000 + 0x1000 + 1;
	assert.equal(high.a.updateAnimationID(true), 1, "derived && curAnimID > avBase + 0x1000 → 1");

	const edge = mkActor();
	edge.a.Modified[IE.IE_ANIMATION_ID] = 0x6000 + 0x1000; // boundary inclusive
	assert.equal(edge.a.updateAnimationID(true), 0, "boundary avBase + 0x1000 is allowed");

	assert.equal(
		mkActor({ inParty: 0 }).a.updateAnimationID(false),
		1,
		"!InParty → 1 (only PCs change)",
	);
});

test("r1575: avPrefix additive modifiers, missing table → −3, set + stance when !derived (:11522–11541)", () => {
	const raceTable = { queryField: () => "RACE", queryFieldUnsigned: (stat) => stat * 0x10 };
	const genderTable = { queryField: () => "SEX", queryFieldUnsigned: (stat) => stat };
	applyAvatarTables(
		mkAvprefixTable({ base: 0x6000, stance: 18, refs: ["RACETABL", "SEXTABL"] }),
		(ref) => (ref === "RACETABL" ? raceTable : genderTable),
		(name) => (name === "RACE" ? IE.IE_RACE : IE.IE_SEX),
	);
	const { a, calls } = mkActor();
	a.BaseStats[IE.IE_RACE] = 1; // → +0x10
	a.BaseStats[IE.IE_SEX] = 2; // → +2
	a.Modified[IE.IE_RACE] = 1;
	a.Modified[IE.IE_SEX] = 2;
	assert.equal(a.updateAnimationID(false), 0);
	assert.equal(a.BaseStats[IE.IE_ANIMATION_ID], 0x6012, "avBase + race + sex");
	assert.deepEqual(calls.setAnim, [0x6012], "SetAnimationID(newAnimID)");
	assert.deepEqual(calls.stance, [18], "SetStance(avStance) when avStance != −1");

	// a row whose avtable is missing → −3 (Actor.cpp:11526)
	applyAvatarTables(
		mkAvprefixTable({ base: 0x6000, refs: ["MISSING"] }),
		() => null,
		(v) => v,
	);
	const broken = mkActor();
	broken.a.Modified[IE.IE_ANIMATION_ID] = 0x6000;
	assert.equal(broken.a.updateAnimationID(true), -3);

	// avStance is −1 when the stance cell starts with '*', so no SetStance
	applyAvatarTables(
		mkAvprefixTable({ base: 0x6000, stance: -1 }),
		() => null,
		(v) => v,
	);
	const noStance = mkActor();
	noStance.a.Modified[IE.IE_ANIMATION_ID] = 0x6000;
	assert.equal(noStance.a.updateAnimationID(false), 0);
	assert.deepEqual(noStance.calls.stance, [], "avStance −1 → no SetStance");
});

// wave-15 W15-36: the r1749 rewrite dropped the only successful derived=true case, leaving the
// `derived ? GetSafeStat : GetBase` read (:11529) and the `!derived` guard (:11535) unpinned.
test("r1575: derived=true sums the SAFE stats and neither sets the animation nor the stance (:11529,11535)", () => {
	const raceTable = { queryField: () => "RACE", queryFieldUnsigned: (stat) => stat * 0x10 };
	const genderTable = { queryField: () => "SEX", queryFieldUnsigned: (stat) => stat };
	applyAvatarTables(
		mkAvprefixTable({ base: 0x6000, stance: 18, refs: ["RACETABL", "SEXTABL"] }),
		(ref) => (ref === "RACETABL" ? raceTable : genderTable),
		(name) => (name === "RACE" ? IE.IE_RACE : IE.IE_SEX),
	);
	const { a, calls } = mkActor();
	a.BaseStats[IE.IE_RACE] = 1;
	a.BaseStats[IE.IE_SEX] = 2;
	a.Modified[IE.IE_RACE] = 3; // GetSafeStat differs from GetBase
	a.Modified[IE.IE_SEX] = 5;
	assert.equal(a.updateAnimationID(true), 0);
	assert.equal(
		a.BaseStats[IE.IE_ANIMATION_ID],
		0x6035,
		"avBase + safe race (3·0x10) + safe sex (5)",
	);
	assert.deepEqual(calls.setAnim, [], "derived: no SetAnimationID");
	assert.deepEqual(calls.stance, [], "derived: no SetStance");
});
