// r2047 — the two claims the `IWDOpcodes` cite-debt read rests on, pinned so the
// round's "nothing behavioural changed" stays checkable:
//   1. `ChillTouchPanic` (`IWDOpcodes.cpp:496–515`), the census's only SHALLOW
//      row, is a one-line-per-branch compression of upstream — its two
//      Parameter2 arms, its two TimingMode arms, the ENHANCED_EFFECTS portrait
//      icon and the FX_PERMANENT result are all present.
//   2. The eight IWD2 skill modifiers are eight *distinct* registered handlers
//      (`IWDOpcodes.cpp:1943–2006`), each passing its own `IE_*` skill stat to
//      `NewStat` — the property the removed `skillHandler` factory's single
//      (wrong) `:1149–1247` cite used to hide.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { buildIwdOpcodes, FX_DURATION, FX_RESULT, GFFlags, IE, PI } from "../src/index.js";

/** Minimal Scriptable: records the state calls the handler can make. */
const mkTarget = () => {
	const calls = [];
	return {
		calls,
		baseStateSet: (s) => calls.push(["baseStateSet", s]),
		stateSet: (s) => calls.push(["stateSet", s]),
		addPortraitIcon: (i) => calls.push(["addPortraitIcon", i]),
	};
};

// `buildIwdOpcodes(ctx)` bakes the ctx into every handler, so a handler that
// reads a feature must be built with it (the 4th `fn` argument is ignored).
const desc = (name, ctx = {}) => buildIwdOpcodes(ctx).find((d) => d.name === name);

test("ChillTouchPanic — Parameter2 picks helpless/stun vs panic (:501–505)", () => {
	const t1 = mkTarget();
	assert.equal(desc("ChillTouchPanic").fn(null, t1, { Parameter2: 1 }), FX_RESULT.PERMANENT);
	assert.deepEqual(t1.calls, [["stateSet", IE.STATE_HELPLESS | IE.STATE_STUNNED]]);
	const t0 = mkTarget();
	assert.equal(desc("ChillTouchPanic").fn(null, t0, { Parameter2: 0 }), FX_RESULT.PERMANENT);
	assert.deepEqual(t0.calls, [["stateSet", IE.STATE_PANIC]]);
});

test("ChillTouchPanic — INSTANT_PERMANENT sets the base state, other modes the state (:506–510)", () => {
	const tInst = mkTarget();
	desc("ChillTouchPanic").fn(null, tInst, {
		Parameter2: 1,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	assert.deepEqual(tInst.calls, [["baseStateSet", IE.STATE_HELPLESS | IE.STATE_STUNNED]]);
	const tTimed = mkTarget();
	desc("ChillTouchPanic").fn(null, tTimed, {
		Parameter2: 0,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	assert.deepEqual(tTimed.calls, [["stateSet", IE.STATE_PANIC]]);
});

test("ChillTouchPanic — ENHANCED_EFFECTS adds the panic portrait icon (:511–513)", () => {
	const plain = mkTarget();
	desc("ChillTouchPanic").fn(null, plain, { Parameter2: 0 });
	assert.equal(
		plain.calls.some(([what]) => what === "addPortraitIcon"),
		false,
		"no icon without the feature",
	);
	const enhanced = mkTarget();
	desc("ChillTouchPanic", {
		hasFeature: (f) => f === GFFlags.ENHANCED_EFFECTS,
	}).fn(null, enhanced, { Parameter2: 0 });
	assert.deepEqual(enhanced.calls.at(-1), ["addPortraitIcon", PI.PANIC]);
});

test("the eight skill modifiers are distinct handlers, each with its own IE_* stat (:1943–2006)", () => {
	const cases = [
		["UseMagicDeviceModifier", IE.IE_MAGICDEVICE],
		["AnimalEmpathyModifier", IE.IE_ANIMALS],
		["BluffModifier", IE.IE_BLUFF],
		["ConcentrationModifier", IE.IE_CONCENTRATION],
		["DiplomacyModifier", IE.IE_DIPLOMACY],
		["IntimidateModifier", IE.IE_INTIMIDATE],
		["SearchModifier", IE.IE_SEARCH],
		["SpellcraftModifier", IE.IE_SPELLCRAFT],
	];
	const fns = new Set();
	for (const [name, stat] of cases) {
		const fn = desc(name).fn;
		assert.equal(typeof fn, "function", `${name} is registered`);
		fns.add(fn);
		const seen = [];
		const t = { newStat: (s, mod, type) => seen.push([s, mod, type]) };
		assert.equal(fn(null, t, { Parameter1: 2, Parameter2: 1 }), FX_RESULT.APPLIED);
		assert.deepEqual(seen, [[stat, 2, 1]], `${name} targets its own skill stat`);
	}
	assert.equal(fns.size, cases.length, "one function per upstream handler, not a shared factory");
});
