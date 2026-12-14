// SPDX-License-Identifier: GPL-2.0-or-later
// The per-type selection table of docs/engine/mechanics/presentation/animation-stances.md
// §"Animation type: the per-race law lives in avatars.2da". animation-stances.test.js pins
// the ONE_FILE block table; this sibling pins the rest of `GetAnimResRef`'s switch
// (CharAnimations.cpp:1248–1366) — which suffix and which cycle each animation type hands
// back for a stance and facing, read off the oracle's Add*Suffix bodies, not off the port.
//
// Oracle spans per row: FOUR_FRAMES 1640–1700, FOUR_FILES 2369–2436 (incl. the `e` letter
// for Orient > 9, :2431–2434), CODE_MIRROR_2
// 1490–1565, CODE_MIRROR 1779–1885, NINE_FRAMES 1766–1777 (+ CycleOffset :458),
// BIRD 1267, FRAGMENT 1270–1278, TWO_FILES_4 1308–1311, PST_STAND 1355–1358,
// PST_GHOST 1359–1363. Orientation folds are Orientation.h:55–56
// (SixteenToNine = 0..8..1, SixteenToFive = 0,0,1,1,2,2,3,3,4,4,3,3,2,2,1,1).

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimCode,
	CharAnimations,
	WeaponType,
} from "../../../packages/engine/src/core/CharAnimations.js";
import { Orient } from "../../../packages/engine/src/core/Orientation.js";

/**
 * Call getAnimResRef on a stand-in carrying only what the switch reads. `resRef` is the
 * base name being extended, so `dest` comes back as the full suffix string.
 */
function pick(
	type,
	stance,
	orient,
	{ animationId = 0, part = 0, weapon = 0, rand = () => 0 } = {},
) {
	// The suffix helpers live on the prototype, so the stand-in has it in its chain.
	const fake = Object.assign(Object.create(CharAnimations.prototype), {
		getAnimType: () => type,
		getAnimationID: () => animationId,
		WeaponType: weapon,
		RangedType: 0,
		ResRefBase: ["m", "o", "g", "m", "g"],
		AvatarTable: [{ Prefixes: ["pa", "pb", "pc", "pd"] }],
		AvatarsRowNum: 0,
		services: { rand },
	});
	const r = fake.getAnimResRef(stance, orient, "", 0, part, {});
	return { tail: r.dest, cycle: r.cycle };
}

test("FOUR_FRAMES and FOUR_FILES: the suffix is a stance code, the cycle folds the facing", () => {
	// AddFFSuffix (:1643) starts at SixteenToNine[orient] and adds 16/32/48/64 per stance
	// group; the part digit is appended last (`part + 49`).
	const ff = (stance, orient, part = 0) => pick(AnimCode.FOUR_FRAMES, stance, orient, { part });
	assert.deepEqual(ff(10, Orient.S), { tail: "g11", cycle: 0 }, "WALK: g1 + part 1, no offset");
	assert.deepEqual(ff(7, Orient.S), { tail: "g21", cycle: 16 }, "READY: g2 + part, +16");
	assert.deepEqual(ff(0, Orient.E), { tail: "g31", cycle: 4 }, "ATTACK: g3, East = 4");
	assert.deepEqual(ff(12, Orient.S), { tail: "g31", cycle: 16 }, "BACKSLASH adds 16");
	assert.deepEqual(ff(13, Orient.S), { tail: "g31", cycle: 32 }, "JAB adds 32");
	assert.deepEqual(ff(5, Orient.N), { tail: "g21", cycle: 56 }, "DIE: +48, North = 8");

	// AddLRSuffix (:2372–2427): suffix g2/g1 per stance, cycle = block base + orient/2.
	const lr = (stance, orient) => pick(AnimCode.FOUR_FILES, stance, orient);
	assert.deepEqual(lr(7, Orient.S), { tail: "g1", cycle: 16 }, "READY: g1, 16 + 0");
	// `Orient > 9` appends the east letter (:2431–2434), so the E row carries it and the
	// W row does not.
	assert.deepEqual(lr(0, Orient.E), { tail: "g2e", cycle: 6 }, "ATTACK: g2e, 0 + 12/2");
	assert.deepEqual(lr(2, Orient.W), { tail: "g2", cycle: 10 }, "CAST: g2, 8 + 4/2");
	assert.deepEqual(lr(16, Orient.S), { tail: "g1", cycle: 40 }, "SLEEP: 40 + 0");
	assert.deepEqual(lr(5, Orient.SSE), { tail: "g1e", cycle: 39 }, "DIE: g1e, 32 + 15/2");
});

test("CODE_MIRROR and CODE_MIRROR_2: an orientation map plus a per-stance file code (and offset)", () => {
	// AddVHR2Suffix (:1493): cycle = SixteenToNine[orient], suffix per stance group.
	const vhr2 = (stance, orient) => pick(AnimCode.CODE_MIRROR_2, stance, orient);
	assert.deepEqual(vhr2(7, Orient.S), { tail: "g1", cycle: 9 }, "READY: g1 + 9");
	assert.deepEqual(vhr2(10, Orient.E), { tail: "g11", cycle: 4 }, "WALK: g11, no offset");
	assert.deepEqual(vhr2(0, Orient.N), { tail: "g21", cycle: 17 }, "ATTACK: g21, 8 + 9");
	assert.deepEqual(vhr2(15, Orient.S), { tail: "g22", cycle: 0 }, "HIDE shares JAB's g22");
	assert.deepEqual(vhr2(5, Orient.S), { tail: "g14", cycle: 36 }, "DIE: g14, +36");
	assert.deepEqual(vhr2(13, Orient.SSE), { tail: "g22", cycle: 19 }, "JAB: 1 + 18");
	assert.deepEqual(vhr2(2, Orient.S), { tail: "g25", cycle: 45 }, "CAST: g25, +45");

	// AddVHRSuffix (:1779–1885): SixteenToNine[orient] + a stance offset.
	const vhr = (stance, orient, weapon = 0) =>
		pick(AnimCode.CODE_MIRROR, stance, orient, { weapon });
	assert.deepEqual(vhr(1, Orient.S), { tail: "g17", cycle: 63 }, "AWAKE: g17 + 63");
	assert.deepEqual(vhr(2, Orient.S), { tail: "ca", cycle: 0 }, "CAST: ca, no offset");
	assert.deepEqual(vhr(3, Orient.S), { tail: "ca", cycle: 9 }, "CONJURE: ca + 9");
	assert.deepEqual(vhr(4, Orient.S), { tail: "g14", cycle: 36 }, "DAMAGE: g14 + 36");
	assert.deepEqual(vhr(5, Orient.S), { tail: "g15", cycle: 45 }, "DIE: g15 + 45");
	assert.deepEqual(vhr(17, Orient.S), { tail: "g19", cycle: 81 }, "GET_UP: g19 + 81");
	assert.deepEqual(vhr(9, Orient.E), { tail: "g16", cycle: 58 }, "TWITCH: g16 + 54 + 4");
	assert.deepEqual(vhr(10, Orient.E), { tail: "g11", cycle: 4 }, "WALK: g11, no offset");
	// READY branches on the weapon (CharAnimations.h:91–94: 1H 0, 2H 1, 2W 2): only the
	// two-handed value takes g13/+27, and 2W explicitly does not.
	assert.deepEqual(vhr(7, Orient.S, WeaponType.WEAPON_1H), { tail: "g1", cycle: 9 }, "READY 1H");
	assert.deepEqual(vhr(7, Orient.S, WeaponType.WEAPON_2H), { tail: "g13", cycle: 27 }, "READY 2H");
	assert.deepEqual(vhr(7, Orient.S, WeaponType.WEAPON_2W), { tail: "g1", cycle: 9 }, "READY 2W");
});

test("NINE_FRAMES, BIRD and FRAGMENT: the orientation tables and the three fragment branches", () => {
	// AddNFSuffix (:1769–1776): cycle = SixteenToNine[orient] + CycleOffset[stance],
	// CycleOffset = {0,0,0,0,0,9,0,0,0,18,0,0,9,18,0,0,0,0,0} (:458).
	const nf = (stance, orient) => pick(AnimCode.NINE_FRAMES, stance, orient).cycle;
	assert.equal(nf(5, Orient.S), 9, "DIE carries the +9 offset");
	assert.equal(nf(9, Orient.E), 22, "TWITCH: 4 + 18");
	assert.equal(nf(13, Orient.S), 18, "JAB: 0 + 18");
	assert.equal(nf(10, Orient.S), 0, "WALK: no offset");

	// BIRD (:1267): cycles 9..17 are the nine-orientation bird, cycle = 9 + SixteenToNine.
	assert.equal(pick(AnimCode.BIRD, 10, Orient.S).cycle, 9, "South is cycle 9");
	assert.equal(pick(AnimCode.BIRD, 10, Orient.E).cycle, 13, "East is 9 + 4");

	// FRAGMENT (:1270–1278) has three branches, in this order.
	const frag = (animationId, rand = () => 0) =>
		pick(AnimCode.FRAGMENT, 10, Orient.N, { animationId, rand });
	assert.equal(frag(0x0210).cycle, 1, "0x2xx family: (id − 0x200) / 0x10");
	assert.equal(frag(0x0250).cycle, 5, "0x250 → 5");
	assert.equal(frag(0x0100, () => 7).cycle, 7, "0x100 rolls 0..8 through the RNG seam");
	assert.equal(frag(0x0400).cycle, 4, "anything else: SixteenToFive[North] = 4");
	assert.equal(frag(0x0400).cycle, 4, "…and North folds to 4, not 8");
});

test("TWO_FILES_4, PST_STAND and PST_GHOST: cycle 0, the folded stand and the prefix ghost", () => {
	// (:1308–1311) a two-file body whose only file is `<base>g1`, cycle 0.
	assert.deepEqual(pick(AnimCode.TWO_FILES_4, 7, Orient.E), { tail: "g1", cycle: 0 });

	// (:1355–1358) PST stand: `<base0>STD<base1..4>`, cycle = SixteenToFive[orient].
	assert.deepEqual(pick(58, 7, Orient.S), { tail: "mSTDogmg", cycle: 0 });
	assert.deepEqual(pick(58, 7, Orient.E), { tail: "mSTDogmg", cycle: 2 });

	// (:1359–1363) PST ghost: cycle 0, the name is the avatar row's part prefix.
	assert.deepEqual(pick(57, 7, Orient.E, { part: 2 }), { tail: "pc", cycle: 0 });
});
