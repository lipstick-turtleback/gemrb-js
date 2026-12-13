// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §2 "The static timing tables": the two laws the six
// arrays cannot express, plus the trigger row whose upstream comment is a guess.
//  - Effect::Persistent (Effect.cpp:150–178) is false for modes 2, 5, 8 and 11 and for an ABSOLUTE
//    effect whose Duration is gameTime + 1 — "unsaved" is about the savegame, not a saving throw.
//    The Variable:StoreLocalVariable override returns true before the switch is reached.
//  - PrepareDuration (Effect.cpp:181–184) multiplies in ieDword, so the product wraps before the
//    addition, and a zero duration is prepared as one tick.
//  - fx_triggered[4] is 1, not the "9 (i guess)" that Effect.h:37 carries: a reader who trusts the
//    comment over the table inverts every delay-permanent duration.
// The six tables themselves (relative/prepared/triggered/removable/equipped/live, their
// out-of-range answers and the 0x1000 byte truncation) are already literal vectors in
// effects.records.test.js; this file does not restate them.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	FX_VARIABLE_STORE_LOCAL,
	IE,
	MAX_TIMING_MODE,
	triggeredEffect,
} from "../../../packages/engine/src/index.js";

/** The page's §2 list, as literals: [mode, name, saved to a savegame?]. */
const MODES = [
	[0, "INSTANT_LIMITED", true],
	[1, "INSTANT_PERMANENT", true],
	[2, "INSTANT_WHILE_EQUIPPED", false],
	[3, "DELAY_LIMITED", true],
	[4, "DELAY_PERMANENT", true],
	[5, "DELAY_UNSAVED", false],
	[6, "DELAY_LIMITED_PENDING", true],
	[7, "AFTER_EXPIRES", true],
	[8, "PERMANENT_UNSAVED", false],
	[9, "INSTANT_PERMANENT_AFTER_BONUSES", true],
	[10, "INSTANT_LIMITED_TICKS", true],
	[11, "JUST_EXPIRED", false],
];

/** An effect in one timing mode, with the override resolving to an opcode no record uses. */
function mode(timingMode, opcode = 0) {
	const fx = new Effect();
	fx.Opcode = opcode;
	fx.TimingMode = timingMode;
	return fx;
}

const NONE = () => -1;

test("the §2 list's persisted column: four modes are never written to a savegame", () => {
	assert.equal(MODES.length, MAX_TIMING_MODE, "the list covers every mode");
	for (const [timingMode, name, persisted] of MODES) {
		assert.equal(mode(timingMode).persistent(1000, NONE), persisted, `${name} (${timingMode})`);
	}
});

test("an ABSOLUTE effect of gameTime+1 is the re-applied instant, and the sum wraps (Effect.cpp:176)", () => {
	const absolute = (duration) => {
		const fx = new Effect();
		fx.TimingMode = FX_DURATION.ABSOLUTE;
		fx.Duration = duration;
		return fx.persistent(1000, NONE);
	};
	assert.equal(absolute(1001), false, "Duration == gameTime + 1");
	assert.equal(absolute(1002), true, "one tick later is an ordinary absolute effect");
	assert.equal(absolute(1000), true);
	// gameTime 0xFFFFFFFF + 1 is 0 as ieDword, so a Duration of 0 is the same instant.
	const wrapped = new Effect();
	wrapped.TimingMode = FX_DURATION.ABSOLUTE;
	wrapped.Duration = 0;
	assert.equal(wrapped.persistent(0xffffffff, NONE), false);
	assert.equal(
		wrapped.persistent(0, NONE),
		true,
		"at gameTime 0 a zero duration is not that instant",
	);
});

test("Variable:StoreLocalVariable persists in every mode; the override is not a mode test", () => {
	const resolve = (name) => (name === "Variable:StoreLocalVariable" ? FX_VARIABLE_STORE_LOCAL : -1);
	for (const [timingMode, name] of MODES) {
		const fx = mode(timingMode, FX_VARIABLE_STORE_LOCAL);
		assert.equal(fx.persistent(1000, resolve), true, `${name} keeps the variable effect`);
	}
	// The same mode with any other opcode is decided by the switch, not by the name test.
	const held = mode(11, 0x1234);
	assert.equal(held.persistent(1000, resolve), false, "mode 11 is still not persisted");
});

test("PrepareDuration multiplies in ieDword: the product wraps before GameTime is added", () => {
	const fx = new Effect();
	fx.Duration = 0x20000000;
	fx.prepareDuration(0);
	// 0x20000000 × 15 = 0x1_E0000000 → 0xE0000000 once the 32-bit product wraps.
	assert.equal(fx.Duration, 0xe0000000);

	const short = new Effect();
	short.Duration = 36;
	short.prepareDuration(100);
	assert.equal(short.Duration, 640, "36 s × 15 ticks per second + GameTime");

	const zero = new Effect();
	zero.prepareDuration(100);
	assert.equal(zero.Duration, 101, "a zero duration is prepared as one tick, so it applies once");
});

test("a delay-permanent record fires as mode 1, where Effect.h:37 guesses 9", () => {
	assert.equal(triggeredEffect(4), FX_DURATION.INSTANT_PERMANENT);
	assert.notEqual(
		triggeredEffect(4),
		FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
		"the comment's 9 would make a delay-permanent effect special-permanent instead",
	);
	// The neighbours the same comment family could confuse: 3 and 6 fire as 0, 5 as 8.
	assert.deepEqual(
		[3, 5, 6, 7, 10].map((m) => triggeredEffect(m)),
		[
			FX_DURATION.INSTANT_LIMITED,
			FX_DURATION.PERMANENT_UNSAVED,
			FX_DURATION.INSTANT_LIMITED,
			FX_DURATION.JUST_EXPIRED,
			FX_DURATION.JUST_EXPIRED,
		],
	);
});

test("the three sweeps tombstone exactly the modes their rows mark", () => {
	// One effect per *live* mode (0–10; 11 is the tombstone the sweeps write) with every Duration
	// already in the past, so each sweep's decision is the only thing that can change a record.
	const queue = () => {
		const q = new EffectQueue({ roll: () => 0, resolveEffect: () => -1, getGameTime: () => 1000 });
		for (let m = 0; m < FX_DURATION.JUST_EXPIRED; m++) {
			const fx = mode(m);
			fx.Duration = 0;
			q.effects.push(fx);
		}
		return q;
	};
	const survivors = (q) =>
		q.effects.filter((fx) => fx.TimingMode !== FX_DURATION.JUST_EXPIRED).map((fx) => fx.TimingMode);

	const nonPermanent = queue();
	nonPermanent.removeAllNonPermanentEffects();
	// fx_removable is false for 2, 5, 8, 9 — everything else is tombstoned.
	assert.deepEqual(survivors(nonPermanent), [2, 5, 8, 9]);

	const unequipped = queue();
	unequipped.removeEquippingEffects(0xffffffff);
	// fx_equipped is true for 2, 5, 8 only.
	assert.deepEqual(survivors(unequipped), [0, 1, 3, 4, 6, 7, 9, 10]);

	const expired = queue();
	expired.removeExpiredEffects(0);
	// DelayType !== Permanent expires: 0, 3, 4, 5, 6, 7 and 10 carry a Duration test; 1, 2, 8 and 9
	// are Permanent and survive any Duration.
	assert.deepEqual(survivors(expired), [1, 2, 8, 9]);

	// The pass gets the *full* mode word, so an ABSOLUTE effect is Invalid — not Permanent — and
	// falls into the duration test (EffectQueue.cpp:1636); this is why it may not mask & 0xff.
	const absolute = new EffectQueue({
		roll: () => 0,
		resolveEffect: () => -1,
		getGameTime: () => 1000,
	});
	const prepared = mode(FX_DURATION.ABSOLUTE);
	prepared.Duration = 0;
	absolute.effects.push(prepared);
	absolute.removeExpiredEffects(0);
	assert.equal(prepared.TimingMode, FX_DURATION.JUST_EXPIRED, "a due ABSOLUTE effect expires");
});

test("an equipped-mode effect never rolls magic resistance (fx_equipped's second reader)", () => {
	const queue = new EffectQueue({
		hasFeature: () => false,
		iwd2fx: false,
		resolveEffect: () => -1,
	});
	const target = {
		getGlobalID: () => 7,
		getStat: (stat) => (stat === IE.IE_RESISTMAGIC ? 90 : 0),
		getName: () => "target",
	};
	const resistCheck = (timingMode) => {
		const fx = mode(timingMode);
		fx.RandomValue = 0; // below the 90% resistance, so the roll alone would resist
		fx.CasterID = 1;
		return queue.checkMagicResistance(target, fx, null);
	};
	for (const equipped of [2, 5, 8]) {
		assert.equal(resistCheck(equipped), -1, `mode ${equipped} skips the resistance check`);
	}
	// The same 0 roll is resisted in a mode fx_equipped does not mark.
	assert.equal(resistCheck(0), FX_RESULT.NOT_APPLIED);
});
