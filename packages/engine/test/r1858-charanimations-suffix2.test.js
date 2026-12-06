// CharAnimations::AddLRSuffix2 (CharAnimations.cpp:2246–2309) and AddMMR2Suffix
// (:2512–2583) — the two suffix builders the symbol scan found without a suite naming
// them (r1858, §7.2 item 4). Both are reachable only through GetAnims' AnimCode switch:
// FOUR_FILES_2 (BG2 four-file LR) and TWO_FILES_3B (IWD-style MM) respectively, so no
// painted frame in the BG2 run exercises them and a divergence would have stayed quiet.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CharAnimations, Stance } from "../src/core/CharAnimations.js";

const lr2 = (stance, orient, cycle = 0, equipData = {}) =>
	CharAnimations.prototype.addLRSuffix2.call({}, "CHMB1", stance, cycle, orient, equipData);

const mmr2 = (stance, orient, cycle = 0) =>
	CharAnimations.prototype.addMMR2Suffix.call({}, "CHMB1", stance, cycle, orient);

// ── AddLRSuffix2 (:2246) ────────────────────────────────────────────────────

test("AddLRSuffix2: the four attack stances share the g2 block with cycle orient/2", () => {
	for (const stance of [
		Stance.ATTACK,
		Stance.ATTACK_BACKSLASH,
		Stance.ATTACK_SLASH,
		Stance.ATTACK_JAB,
	]) {
		const r = lr2(stance, 6);
		assert.equal(r.dest, "CHMB1g2", `stance ${stance}`);
		assert.equal(r.cycle, 3, `stance ${stance}`);
		assert.equal(r.equipData.Suffix, "g2");
	}
});

test("AddLRSuffix2: cast/conjure/shoot are g2 at 8 + orient/2", () => {
	for (const stance of [Stance.CAST, Stance.CONJURE, Stance.SHOOT]) {
		const r = lr2(stance, 4);
		assert.equal(r.dest, "CHMB1g2");
		assert.equal(r.cycle, 10, `stance ${stance} — :2267`);
	}
});

test("AddLRSuffix2: the g1 blocks keep upstream's own cycle offsets", () => {
	const cases = [
		[Stance.WALK, 0], // :2275
		[Stance.READY, 8], // :2280
		[Stance.HEAD_TURN, 16], // :2286 "could be wrong"
		[Stance.AWAKE, 16],
		[Stance.DAMAGE, 24], // :2293
		[Stance.GET_UP, 32], // :2298
		[Stance.EMERGE, 32],
		[Stance.PST_START, 32],
		[Stance.DIE, 32],
		[Stance.SLEEP, 40], // :2304
		[Stance.HIDE, 40],
		[Stance.TWITCH, 40],
	];
	for (const [stance, base] of cases) {
		const r = lr2(stance, 4);
		assert.equal(r.dest, "CHMB1g1", `stance ${stance}`);
		assert.equal(r.cycle, base + 2, `stance ${stance} — base ${base}`);
	}
});

test("AddLRSuffix2: orient > 9 appends the east 'e' to dest AND to EquipData.Suffix", () => {
	const r = lr2(Stance.READY, 12); // h = 6
	assert.equal(r.dest, "CHMB1g1e");
	assert.equal(r.cycle, 14, "8 + 12/2");
	assert.equal(r.equipData.Suffix, "g1e", "suffix mirror, not just the resref");
});

test("AddLRSuffix2: EquipData.Cycle is written from the resolved cycle, and RUN aliases HIDE", () => {
	const ed = {};
	const r = lr2(Stance.WALK, 12, 99, ed);
	assert.equal(r.cycle, 6, "the incoming cycle is replaced, not offset");
	assert.equal(ed.Cycle, 6, "EquipData.Cycle mirrors the returned cycle (:2308)");
	const run = lr2(Stance.RUN, 0);
	assert.equal(run.dest, "CHMB1g1", "RUN is HIDE's value 15");
	assert.equal(run.cycle, 40, "the SLEEP/HIDE/TWITCH block");
});

test("AddLRSuffix2: an unhandled stance hits upstream's error() (:2306)", () => {
	assert.throws(
		() => lr2(99, 0),
		/CharAnimations: LRSuffix2 Animation: unhandled stance: CHMB1 99/,
	);
});

// ── AddMMR2Suffix (:2512) ───────────────────────────────────────────────────

test("AddMMR2Suffix: attack/cast/conjure → a1, shoot → a4, all at orient/2", () => {
	for (const stance of [
		Stance.ATTACK,
		Stance.ATTACK_SLASH,
		Stance.ATTACK_BACKSLASH,
		Stance.ATTACK_JAB,
		Stance.CONJURE,
		Stance.CAST,
	]) {
		const r = mmr2(stance, 6);
		assert.equal(r.dest, "CHMB1a1", `stance ${stance}`);
		assert.equal(r.cycle, 3);
	}
	for (const stance of [Stance.SHOOT, Stance.DAMAGE, Stance.DIE]) {
		assert.equal(mmr2(stance, 6).cycle, 3, `stance ${stance} keeps orient/2`);
	}
	assert.equal(mmr2(Stance.SHOOT, 6).dest, "CHMB1a4");
});

test("AddMMR2Suffix: each stance gets its own two-letter block", () => {
	const cases = [
		[Stance.AWAKE, "sd"], // :2545
		[Stance.READY, "sd"],
		[Stance.HEAD_TURN, "sc"], // :2550
		[Stance.DAMAGE, "gh"], // :2555
		[Stance.DIE, "de"], // :2560
		[Stance.GET_UP, "gu"], // :2565
		[Stance.EMERGE, "gu"],
		[Stance.PST_START, "gu"],
		[Stance.SLEEP, "sl"], // :2574
		[Stance.TWITCH, "tw"], // :2579
		[Stance.WALK, "wk"], // :2584
	];
	for (const [stance, suffix] of cases) {
		const r = mmr2(stance, 4);
		assert.equal(r.dest, `CHMB1${suffix}`, `stance ${stance}`);
		assert.equal(r.cycle, 2);
	}
});

test("AddMMR2Suffix: HIDE appends nothing and leaves the caller's cycle alone (:2570)", () => {
	const r = mmr2(Stance.HIDE, 6, 42);
	assert.equal(r.dest, "CHMB1", "no suffix — upstream's 'maybe only a transparency effect'");
	assert.equal(r.cycle, 42, "Cycle is not assigned in that arm");
});

test("AddMMR2Suffix: orient > 9 appends 'e' but does NOT move the cycle (:2581)", () => {
	const r = mmr2(Stance.SHOOT, 12);
	assert.equal(r.dest, "CHMB1a4e");
	assert.equal(r.cycle, 6, "12/2 — no 8-offset, unlike AddLRSuffix2");
	const hide = mmr2(Stance.HIDE, 12, 7);
	assert.equal(hide.dest, "CHMB1e", "the east tail still lands on a suffix-less stance");
	assert.equal(hide.cycle, 7);
});

test("AddMMR2Suffix: returns only {dest, cycle} — no EquipData (:2512)", () => {
	assert.deepEqual(Object.keys(mmr2(Stance.WALK, 0)).sort(), ["cycle", "dest"]);
});

test("AddMMR2Suffix: an unhandled stance hits upstream's error() (:2580)", () => {
	assert.throws(() => mmr2(99, 0), /CharAnimations: MMR Animation: unhandled stance: CHMB1 99/);
});
