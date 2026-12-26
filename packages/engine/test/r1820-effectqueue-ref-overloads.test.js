// SPDX-License-Identifier: GPL-2.0-or-later
// r1820 — the EffectRef& convenience overloads of EffectQueue, audited 1:1 this
// round. Upstream pairs every opcode-taking body with an EffectRef& twin that
// resolves the reference and returns the neutral value when it cannot
// (EffectQueue.cpp:326–335, 356–363, 381–388, 1742–1749, 1784–1791, 1911–1940,
// 1954–1961, 1979–1986). The port merges each pair into one body that resolves a
// number, a name or a ref, so the guard `opcode < 0 → neutral` is the law that
// keeps a typo'd/unknown reference from matching the `-2` sentinel's effects.
// Every case below is one of those twins; the positive control shows the same
// call acting when the reference does resolve (a test that only checked the
// neutral value would also pass on a body that never does anything).

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { EffectQueue } from "../src/core/EffectQueue.js";

// The real resolver answers -1 (unresolved) first and -2 after ResolveEffectRefImp
// marks the reference failed; both are `< 0`, so the port must treat them alike.
const UNRESOLVED = -2;
const mkQueue = () =>
	new EffectQueue({
		resolveEffect: (ref) => (ref === "CHAOSSHIELD" ? 100 : UNRESOLVED),
		opcodeFlags: () => 0,
	});

const fx = (Opcode, Parameter1 = 0, Parameter2 = 0, TimingMode = FX_DURATION.INSTANT_LIMITED) => ({
	Opcode,
	Parameter1,
	Parameter2,
	TimingMode,
	Resource: "",
	SourceRef: "",
	Target: 1,
	clone() {
		return { ...this };
	},
});

test("r1820 ref queries: an unresolvable EffectRef is the neutral value, not a scan for -2", () => {
	const q = mkQueue();
	const sentinel = fx(UNRESOLVED, 1, 7);
	const real = fx(100, 1, 7);
	q.effects = [sentinel, real];

	assert.equal(q.hasEffect("MISSING"), null, "HasEffect (EffectQueue.cpp:1742–1749) → nullptr");
	assert.equal(q.hasEffectWithParam("MISSING", 7), null, "HasEffectWithParam (:1784–1791)");
	assert.equal(q.hasEffect("CHAOSSHIELD"), real, "positive control: the ref resolves");

	// The numeric form is the plain scan and does see the sentinel opcode.
	assert.equal(q.hasOpcode(UNRESOLVED), sentinel, "HasOpcode takes an ieDword, no resolution");
});

test("r1820 ref totals: an unresolvable EffectRef returns 0 (CountEffects/Bonus*/MaxParam1)", () => {
	const q = mkQueue();
	q.effects = [fx(UNRESOLVED, 1, 7), fx(100, 1, 7), fx(100, 3, 7)];

	assert.equal(q.countEffects("MISSING"), 0, "CountEffects (:326–335) → 0");
	assert.equal(q.bonusForParam2("MISSING", 7), 0, "BonusForParam2 (:1954–1961) → 0");
	assert.equal(q.maxParam1("MISSING", true), 0, "MaxParam1 (:1979–1986) → 0");
	const actor = { getStat: () => 1, getActiveClass: () => 1, getClassMask: () => 1 };
	assert.equal(
		q.bonusAgainstCreature("MISSING", actor),
		0,
		"BonusAgainstCreature (:1933–1940) → 0",
	);

	assert.equal(q.countEffects("CHAOSSHIELD"), 2, "positive control");
	assert.equal(q.bonusForParam2("CHAOSSHIELD", 7), 4, "positive control: 1 + 3");
	assert.equal(q.maxParam1("CHAOSSHIELD", true), 3, "positive control");
});

test("r1820 ref factories: an unresolvable EffectRef creates nothing", () => {
	const q = mkQueue();
	assert.equal(q.createEffect("MISSING", 1, 2, 0), null, "CreateEffect (:356–363) → nullptr");
	assert.equal(
		q.createEffectCopy(fx(100), "MISSING", 1, 2),
		null,
		"CreateEffectCopy (:381–388) → nullptr",
	);
	const made = q.createEffect("CHAOSSHIELD", 1, 2, 0);
	assert.equal(made.Opcode, 100, "positive control: the static opcode form builds it");
	assert.equal(made.Parameter1, 1);
	const copy = q.createEffectCopy(fx(100, 5), "CHAOSSHIELD", 1, 2);
	assert.equal(copy.Parameter2, 2, "positive control: the copy takes the new parameters");
});

test("r1820 ref removals: an unresolvable EffectRef expires nothing", () => {
	const q = mkQueue();
	const sentinel = fx(UNRESOLVED, 1, 7);
	const resource = fx(100, 0, 0);
	resource.Resource = "R1";
	q.effects = [sentinel, fx(100, 1, 7), resource];

	q.removeAllEffects("MISSING");
	q.removeAllEffectsWithParam("MISSING", 7);
	q.removeAllEffectsWithResource("MISSING", "R1");
	assert.deepEqual(
		q.effects.map((e) => e.TimingMode),
		[FX_DURATION.INSTANT_LIMITED, FX_DURATION.INSTANT_LIMITED, FX_DURATION.INSTANT_LIMITED],
		"nothing was marked JUST_EXPIRED",
	);

	q.removeAllEffects("CHAOSSHIELD");
	assert.equal(
		q.effects[1].TimingMode,
		FX_DURATION.JUST_EXPIRED,
		"positive control: FX_DURATION_JUST_EXPIRED (EffectQueue.cpp:1327)",
	);
	assert.equal(q.effects[2].TimingMode, FX_DURATION.JUST_EXPIRED);
});
