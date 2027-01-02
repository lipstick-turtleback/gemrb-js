// Wave-1 faithful port pins: core/Effect.h + Effect.cpp (round 313).
// The record defaults, the invalidate-then-set position law, the copy/equals
// union branch + unknown2 skip, HasDuration's 0/3/4-only law, Persistent's
// save gates, and PrepareDuration's +1 zero-duration quirk.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Effect,
	FX_DURATION,
	FX_RESIST,
	FX_TARGET,
	MAX_TIMING_MODE,
	Point,
	SF,
} from "../src/index.js";

test("Effect defaults: all zero, Pos/Source (0,0) (Effect.h:73–150)", () => {
	const e = new Effect();
	assert.equal(e.Opcode, 0);
	assert.equal(e.Parameter1, 0);
	assert.equal(e.TimingMode, 0);
	assert.equal(e.IsVariable, 0);
	assert.ok(e.Pos.equals(new Point(0, 0)));
	assert.ok(e.Source.equals(new Point(0, 0)));
	assert.equal(e.Resource, "");
	assert.equal(e.JeremyIsAnIdiot, 0);
});

test("SetPosition only writes an INVALID point (Effect.cpp:13–24)", () => {
	const e = new Effect();
	e.setPosition(new Point(5, 6));
	assert.ok(e.Pos.equals(new Point(0, 0)), "default (0,0) is not invalid — unchanged");
	// the importers invalidate first (EFFImporter.cpp:112–113)
	e.Pos.invalidate();
	e.Source.invalidate();
	e.setPosition(new Point(5, 6));
	e.setSourcePosition(new Point(7, 8));
	assert.ok(e.Pos.equals(new Point(5, 6)));
	assert.ok(e.Source.equals(new Point(7, 8)));
	e.setPosition(new Point(99, 99));
	assert.ok(e.Pos.equals(new Point(5, 6)), "already set — not modified");
});

test("clone skips unknown2 and branches on IsVariable (Effect.cpp:26–88)", () => {
	const e = new Effect();
	e.Opcode = 12;
	e.Parameter1 = 7;
	e.unknown2 = 0xbeef;
	e.Resource = "SPWI113";
	e.Resource2 = "VVC1";
	e.VariableName = "LOCAL_VAR";
	const c = e.clone();
	assert.equal(c.Opcode, 12);
	assert.equal(c.unknown2, 0, "unknown2 skipped");
	assert.equal(c.Resource, "SPWI113", "IsVariable 0 → resources copied");
	assert.equal(c.Resource2, "VVC1");
	assert.equal(c.VariableName, "LOCAL_VAR", "the same bytes upstream (UNIONCOPY-1)");
	e.IsVariable = 1;
	const v = e.clone();
	assert.equal(v.VariableName, "LOCAL_VAR", "IsVariable 1 → variable copied");
	assert.equal(v.Resource, "SPWI113", "a contingency with a number keeps its spell (UNIONCOPY-1)");
	// points are deep-copied
	e.Pos = new Point(1, 2);
	const p = e.clone();
	p.Pos.x = 99;
	assert.equal(e.Pos.x, 1);
});

test("equals skips unknown2, compares points, branches on IsVariable (Effect.cpp:90–140)", () => {
	const a = new Effect();
	a.Opcode = 5;
	a.Resource = "X";
	const b = a.clone();
	assert.ok(a.equals(b));
	b.unknown2 = 123;
	assert.ok(a.equals(b), "unknown2 ignored");
	b.Parameter1 = 1;
	assert.ok(!a.equals(b));
	b.Parameter1 = 0;
	b.Pos = new Point(1, 1);
	assert.ok(!a.equals(b), "point comparison");
	// Effect.cpp:128–131 — the `else` binds to the INNER if: a differing variable name
	// is unequal, but a matching one still compares the four resource fields
	// (r1686 W10-FXA-19 — this case used to pin the port's early-return reading).
	const v1 = new Effect();
	v1.IsVariable = 1;
	v1.VariableName = "V";
	v1.Resource = "A";
	const v2 = v1.clone();
	v2.Resource = "B";
	assert.ok(!v1.equals(v2), "same variable name, different resource → unequal");
	v2.Resource = "A";
	assert.ok(v1.equals(v2), "same variable name and resource → equal");
	v2.VariableName = "W";
	assert.ok(!v1.equals(v2), "a differing variable name short-circuits");
	assert.ok(a.equals(a), "identity");
});

test("HasDuration: modes 0/3/4 only (Effect.cpp:142–155)", () => {
	const e = new Effect();
	for (const [mode, want] of [
		[FX_DURATION.INSTANT_LIMITED, true],
		[FX_DURATION.DELAY_LIMITED, true],
		[FX_DURATION.DELAY_PERMANENT, true],
		[FX_DURATION.INSTANT_PERMANENT, false],
		[FX_DURATION.INSTANT_WHILE_EQUIPPED, false],
		[FX_DURATION.INSTANT_LIMITED_TICKS, false], // ticks, not simplified
		[FX_DURATION.JUST_EXPIRED, false],
		[FX_DURATION.ABSOLUTE, false],
	]) {
		e.TimingMode = mode;
		assert.equal(e.hasDuration(), want, `mode ${mode}`);
	}
});

test("Persistent save gates (Effect.cpp:157–183)", () => {
	const e = new Effect();
	const gt = 1000;
	// Variable:StoreLocalVariable (0xbb) always persists
	e.Opcode = 0xbb;
	e.TimingMode = FX_DURATION.JUST_EXPIRED;
	assert.ok(e.persistent(gt), "local-variable effect must survive");
	e.Opcode = 0;
	for (const mode of [
		FX_DURATION.INSTANT_WHILE_EQUIPPED,
		FX_DURATION.DELAY_UNSAVED,
		FX_DURATION.PERMANENT_UNSAVED,
		FX_DURATION.JUST_EXPIRED,
	]) {
		e.TimingMode = mode;
		assert.equal(e.persistent(gt), false, `mode ${mode} not saved`);
	}
	e.TimingMode = FX_DURATION.INSTANT_LIMITED;
	assert.ok(e.persistent(gt));
	e.TimingMode = FX_DURATION.INSTANT_PERMANENT;
	assert.ok(e.persistent(gt));
	// continuously-reapplied instant: ABSOLUTE + Duration == gameTime+1
	e.TimingMode = FX_DURATION.ABSOLUTE;
	e.Duration = gt + 1;
	assert.equal(e.persistent(gt), false, "helm04-style reapply not saved");
	e.Duration = gt + 2;
	assert.ok(e.persistent(gt));
	// custom resolver (wave-3 EffectQueue stand-in)
	e.Opcode = 999;
	e.TimingMode = FX_DURATION.JUST_EXPIRED;
	assert.ok(e.persistent(gt, (name) => (name === "Variable:StoreLocalVariable" ? 999 : -1)));
});

test("PrepareDuration: +1 zero-duration quirk, seconds→ticks (Effect.cpp:180–184)", () => {
	const e = new Effect();
	e.Duration = 0;
	e.prepareDuration(100);
	assert.equal(e.Duration, 101, "0 duration → apply once at gameTime+1");
	e.Duration = 5;
	e.prepareDuration(100);
	assert.equal(e.Duration, 175, "5s × 15 + 100");
	e.Duration = 3;
	e.prepareDuration(0, 30);
	assert.equal(e.Duration, 90, "injected ticksPerSec");
});

test("Effect constant registries (Effect.h:22–66)", () => {
	assert.equal(FX_TARGET.SELF, 1);
	assert.equal(FX_TARGET.PRESET, 2);
	assert.equal(FX_TARGET.ORIGINAL, 9);
	assert.equal(FX_DURATION.INSTANT_WHILE_EQUIPPED, 2);
	assert.equal(FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES, 9);
	assert.equal(FX_DURATION.JUST_EXPIRED, 11);
	assert.equal(MAX_TIMING_MODE, 12);
	assert.equal(FX_DURATION.ABSOLUTE, 0x1000);
	assert.equal(FX_RESIST.CAN_RESIST_CAN_DISPEL, FX_RESIST.CAN_DISPEL);
	assert.equal(FX_RESIST.NO_RESIST_BYPASS_BOUNCE, 4);
	assert.equal(FX_RESIST.SET_BY_ITEM, 0x80000000);
	assert.equal(SF.LIMIT_EFFECT_STACKING, 0x800000);
	assert.equal(SF.BYPASS_MIRROR_IMAGE, 0x1000000);
});
