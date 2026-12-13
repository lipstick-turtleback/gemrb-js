// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/presentation/avatar-selection.md: the avatars.2da TYPE →
// suffix-law dispatch (CharAnimations.cpp:1244–1367) and the literal
// suffix/cycle tables for the LR, VHR2, LR3, TWENTYTWO and VHR families.

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimCode,
	CharAnimations,
	Stance,
} from "../../../packages/engine/src/core/CharAnimations.js";

const P = CharAnimations.prototype;

/** Records which add*Suffix the dispatch calls, so the switch can be read off it. */
function recorder(type, animID = 0) {
	const calls = [];
	const ctx = { calls, getAnimType: () => type, getAnimationID: () => animID };
	for (const name of Object.getOwnPropertyNames(P)) {
		if (!/^add[A-Za-z0-9]*$/.test(name)) continue;
		ctx[name] = (dest, stance, cycle, orient) => {
			calls.push(name);
			return { dest: `${dest}<${name}>`, cycle: 100 + stance };
		};
	}
	return ctx;
}

test("every TYPE in the GetAnimResRef switch dispatches to the oracle's law (CharAnimations.cpp:1248–1366)", () => {
	// TYPE (CharAnimations.h:54–76) → the method upstream calls, taken from the switch.
	// `null` marks a type upstream handles inline, without a helper.
	const dispatch = new Map([
		[AnimCode.CODE_MIRROR, "addVHRSuffix"], // 0,  :1262
		[AnimCode.ONE_FILE, null], // 1,  :1280–1282 inline cycle
		[AnimCode.FOUR_FILES, "addLRSuffix"], // 2,  :1322
		[AnimCode.TWO_FILES, "addTwoFileSuffix"], // 3,  :1318
		[AnimCode.CODE_MIRROR_2, "addVHR2Suffix"], // 4,  :1342
		[AnimCode.SIX_FILES_2, "addLR3Suffix"], // 5,  :1334
		[AnimCode.TWENTYTWO, "addMHRSuffix"], // 6,  :1289
		[AnimCode.BIRD, null], // 7,  :1265–1268 inline cycle
		[AnimCode.SIX_FILES, "addSixSuffix"], // 8,  :1285
		[AnimCode.TWO_FILES_3, "addMMRSuffix"], // 9,  :1297 (offhand = false)
		[AnimCode.TWO_FILES_2, "addLR2Suffix"], // 10, :1293
		[AnimCode.FOUR_FRAMES, "addFFSuffix"], // 11, :1250
		[AnimCode.NINE_FRAMES, "addNFSuffix"], // 12, :1258
		[AnimCode.FRAGMENT, null], // 13, :1270–1278 inline cycle
		[AnimCode.FOUR_FILES_2, "addLRSuffix2"], // 14, :1326
		[AnimCode.CODE_MIRROR_3, "addVHR3Suffix"], // 15, :1346
		[AnimCode.TWO_FILES_3B, "addMMR2Suffix"], // 16, :1301
		[AnimCode.TWO_PIECE, "addTwoPieceSuffix"], // 17, :1338
		[AnimCode.FOUR_FILES_3, "addHLSuffix"], // 18, :1330
		[AnimCode.TWO_FILES_4, null], // 19, :1309–1311 inline "g1", cycle 0
		[AnimCode.FOUR_FRAMES_2, "addFF2Suffix"], // 20, :1254
		[AnimCode.TWO_FILES_5, "addTwoFiles5Suffix"], // 21, :1314
		[AnimCode.TWO_FILES_3C, "addMMRSuffix"], // 22, :1305 (offhand = true)
	]);
	for (const [type, expected] of dispatch) {
		const ctx = recorder(type);
		const out = P.getAnimResRef.call(ctx, Stance.WALK, 0, "MDKN", 0, 0, {});
		if (expected === null) {
			assert.equal(ctx.calls.length, 0, `type ${type} is handled inline`);
		} else {
			assert.deepEqual(ctx.calls, [expected], `type ${type} → ${expected}`);
			assert.equal(out.cycle, 100 + Stance.WALK, "the helper's cycle is what comes back");
		}
	}
	// The two inline "g1" types: 19 appends a literal lowercase g1 with cycle 0 (:1309–1311).
	const nineteen = P.getAnimResRef.call(
		recorder(AnimCode.TWO_FILES_4),
		Stance.WALK,
		0,
		"MMEL",
		0,
		0,
		{},
	);
	assert.equal(nineteen.dest, "MMELg1");
	assert.equal(nineteen.cycle, 0);
	// Type 7 (BIRD) is `Cycle = 9 + SixteenToNine[Orient]` (:1267).
	const bird = P.getAnimResRef.call(recorder(AnimCode.BIRD), Stance.WALK, 0, "ABIR", 0, 0, {});
	assert.equal(bird.cycle, 9);
	// Type 13 (FRAGMENT) reads the anim ID: (id − 0x200) / 0x10 for the 0x02xx family.
	const frag = P.getAnimResRef.call(
		recorder(AnimCode.FRAGMENT, 0x0230),
		Stance.WALK,
		0,
		"X",
		0,
		0,
		{},
	);
	assert.equal(frag.cycle, 3);
});

test("an unknown avatars.2da TYPE throws, as upstream's default: error() does (CharAnimations.cpp:1364–1365)", () => {
	const ctx = recorder(99);
	assert.throws(
		() => P.getAnimResRef.call(ctx, Stance.WALK, 0, "X", 0, 0, {}),
		/Unknown animation type/,
	);
});

test("LR (type 2): cycle = orient/2 + base, with `e` files past orient 9 (CharAnimations.cpp:2369–2436)", () => {
	const lr = (stance, orient) => P.addLRSuffix.call({}, "MDKN", stance, 0, orient, {});
	const table = [
		[Stance.WALK, "MDKNg1", 0],
		[Stance.AWAKE, "MDKNg1", 8],
		[Stance.READY, "MDKNg1", 16],
		[Stance.DIE, "MDKNg1", 32],
		[Stance.SLEEP, "MDKNg1", 40],
		[Stance.TWITCH, "MDKNg1", 40],
		[Stance.ATTACK, "MDKNg2", 0],
		[Stance.CAST, "MDKNg2", 8],
	];
	for (const [stance, dest, cycle] of table) {
		const r = lr(stance, 0);
		assert.equal(r.dest, dest, `stance ${stance} suffix`);
		assert.equal(r.cycle, cycle, `stance ${stance} cycle`);
	}
	// Orient 10 halves to 5 and adds the mirrored `e` file (:2431–2434).
	assert.deepEqual([lr(Stance.WALK, 10).dest, lr(Stance.WALK, 10).cycle], ["MDKNg1e", 5]);
	assert.deepEqual([lr(Stance.READY, 10).dest, lr(Stance.READY, 10).cycle], ["MDKNg1e", 21]);
});

test("VHR2 (type 4): nine orientations per file, base cycles from the G1x table (CharAnimations.cpp:1490–1566)", () => {
	const vhr2 = (stance) => P.addVHR2Suffix.call({}, "MGLC", stance, 0, 0, {});
	const table = [
		[Stance.WALK, "MGLCg11", 0],
		[Stance.READY, "MGLCg1", 9],
		[Stance.AWAKE, "MGLCg12", 18],
		[Stance.DIE, "MGLCg14", 36],
		[Stance.SLEEP, "MGLCg15", 45],
		[Stance.TWITCH, "MGLCg15", 45],
	];
	for (const [stance, dest, cycle] of table) {
		const r = vhr2(stance);
		assert.equal(r.dest, dest, `stance ${stance} suffix`);
		assert.equal(r.cycle, cycle, `stance ${stance} cycle`);
	}
});

test("LR3 (type 5) and TWENTYTWO (type 6) take their own base cycles (CharAnimations.cpp:2447–2503, 2015–2128)", () => {
	const lr3 = (stance) => P.addLR3Suffix.call({}, "MOGR", stance, 0, 0, {});
	assert.deepEqual([lr3(Stance.WALK).dest, lr3(Stance.WALK).cycle], ["MOGRg1", 16]);
	assert.deepEqual([lr3(Stance.READY).dest, lr3(Stance.READY).cycle], ["MOGRg1", 8]);
	assert.deepEqual([lr3(Stance.CAST).dest, lr3(Stance.CAST).cycle], ["MOGRg3", 0]);
	assert.deepEqual([lr3(Stance.TWITCH).dest, lr3(Stance.TWITCH).cycle], ["MOGRg3", 24]);

	const mhr = (stance) => P.addMHRSuffix.call({}, "MDGU1", stance, 0, 0, {});
	assert.deepEqual([mhr(Stance.WALK).dest, mhr(Stance.WALK).cycle], ["MDGU1g1", 0]);
	assert.deepEqual([mhr(Stance.READY).dest, mhr(Stance.READY).cycle], ["MDGU1g1", 8]);
	assert.deepEqual([mhr(Stance.SLEEP).dest, mhr(Stance.SLEEP).cycle], ["MDGU1g1", 64]);
	// HIDE has no sprite: upstream leaves the ref alone (transparency only, :2082–2084).
	const hide = mhr(Stance.HIDE);
	assert.equal(hide.dest, "MDGU1");
});

test("CODE_MIRROR (type 0): the humanoid VHR law folds the half circle into one file (CharAnimations.cpp:1779–1885)", () => {
	const vhr = (stance) => P.addVHRSuffix.call({}, "CHMB1", stance, 0, 0, {});
	assert.deepEqual([vhr(Stance.WALK).dest, vhr(Stance.WALK).cycle], ["CHMB1g11", 0]);
	assert.deepEqual([vhr(Stance.READY).dest, vhr(Stance.READY).cycle], ["CHMB1g1", 9]);
	assert.deepEqual([vhr(Stance.DAMAGE).dest, vhr(Stance.DAMAGE).cycle], ["CHMB1g14", 36]);
	assert.deepEqual([vhr(Stance.DIE).dest, vhr(Stance.DIE).cycle], ["CHMB1g15", 45]);
});
