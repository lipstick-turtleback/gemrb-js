// Synthetic pin for CharAnimations::AddLRSuffix (CharAnimations.cpp:2369+): the LR
// stance → suffix/cycle mapping (g2 attack/cast/shoot blocks, g1 walk/ready/etc),
// with the east-half "e" mirror suffix for orient > 9.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AnimCode, CharAnimations, Stance } from "../src/core/CharAnimations.js";
import { Actor } from "../src/index.js";

const lr = (stance, orient) =>
	CharAnimations.prototype.addLRSuffix.call({}, "CHMB1", stance, 0, orient, {});

test("AddLRSuffix: attack block g2, cycle orient/2", () => {
	const r = lr(Stance.ATTACK, 4);
	assert.equal(r.dest, "CHMB1g2");
	assert.equal(r.cycle, 2);
});

test("AddLRSuffix: cast/conjure g2, cycle 8+orient/2", () => {
	const r = lr(Stance.CAST, 2);
	assert.equal(r.dest, "CHMB1g2");
	assert.equal(r.cycle, 9);
});

test("AddLRSuffix: shoot/jab g2, cycle 16+orient/2", () => {
	assert.equal(lr(Stance.SHOOT, 6).cycle, 19);
});

test("AddLRSuffix: walk g1 cycle orient/2; ready g1 16+orient/2", () => {
	assert.equal(lr(Stance.WALK, 4).dest, "CHMB1g1");
	assert.equal(lr(Stance.WALK, 4).cycle, 2);
	assert.equal(lr(Stance.READY, 0).cycle, 16);
});

test("AddLRSuffix: orient > 9 appends the east mirror 'e'", () => {
	const r = lr(Stance.READY, 12);
	assert.equal(r.dest, "CHMB1g1e");
	assert.equal(r.cycle, 22);
	assert.equal(r.equipData.Suffix, "g1e");
});

const two = (stance, orient) =>
	CharAnimations.prototype.addTwoFileSuffix.call({}, "CDMB1", stance, 0, orient);

test("AddTwoFileSuffix: g1 + stance cycle blocks + east mirror", () => {
	assert.equal(two(Stance.WALK, 4).dest, "CDMB1g1");
	assert.equal(two(Stance.WALK, 4).cycle, 2);
	assert.equal(two(Stance.HEAD_TURN, 0).cycle, 16);
	assert.equal(two(Stance.DAMAGE, 2).cycle, 25);
	assert.equal(two(Stance.ATTACK, 0).cycle, 8, "default block");
	assert.equal(two(Stance.READY, 12).dest, "CDMB1g1e");
});

const vhr = (stance, orient, wt = 0) =>
	CharAnimations.prototype.addVHRSuffix.call({ WeaponType: wt }, "MHMB1", stance, 0, orient, {});

test("AddVHRSuffix: weapon-type attack prefixes + SixteenToNine cycle", () => {
	assert.equal(vhr(Stance.ATTACK, 0, 0).dest, "MHMB1a1");
	assert.equal(vhr(Stance.ATTACK_BACKSLASH, 0, 1).dest, "MHMB1a4");
	assert.equal(vhr(Stance.ATTACK_JAB, 0, 2).dest, "MHMB1a9");
	assert.equal(vhr(Stance.ATTACK, 10, 0).cycle, 6, "SixteenToNine[10]");
});

test("AddVHRSuffix: awake g17 cycle+63", () => {
	const r = vhr(Stance.AWAKE, 0);
	assert.equal(r.dest, "MHMB1g17");
	assert.equal(r.cycle, 63);
});

const resref = (type, stance, orient, animId = 0) =>
	CharAnimations.prototype.getAnimResRef.call(
		{ getAnimType: () => type, getAnimationID: () => animId, services: { rand: () => 3 } },
		stance,
		orient,
		"BASE",
		0,
		0,
		{},
	);

test("GetAnimResRef: ONE_FILE cycle = one_file[stance]*16 + orient", () => {
	// one_file[ATTACK=0] = 2
	assert.equal(resref(AnimCode.ONE_FILE, Stance.ATTACK, 5).cycle, 2 * 16 + 5);
});

test("GetAnimResRef: BIRD cycle = 9 + SixteenToNine", () => {
	assert.equal(resref(AnimCode.BIRD, Stance.ATTACK, 10).cycle, 9 + 6);
});

test("GetAnimResRef: FRAGMENT anim-id decode / SixteenToFive fallback", () => {
	assert.equal(resref(AnimCode.FRAGMENT, Stance.ATTACK, 0, 0x0210).cycle, 1);
	assert.equal(resref(AnimCode.FRAGMENT, Stance.ATTACK, 0, 0x0100).cycle, 3, "rand stub");
	assert.equal(resref(AnimCode.FRAGMENT, Stance.ATTACK, 4, 0).cycle, 2, "SixteenToFive[4]");
});

const six = (stance, orient) =>
	CharAnimations.prototype.addSixSuffix.call({}, "MGOL1", stance, 0, orient);
test("AddSixSuffix: walk g1 c=orient; attack g3; backslash g3 c=16+orient", () => {
	assert.equal(six(Stance.WALK, 5).dest, "MGOL1g1");
	assert.equal(six(Stance.WALK, 5).cycle, 5);
	assert.equal(six(Stance.ATTACK, 3).cycle, 3);
	assert.equal(six(Stance.ATTACK_BACKSLASH, 3).cycle, 19);
});

const ff = (stance, orient) =>
	CharAnimations.prototype.addFFSuffix.call({}, "MFIE1", stance, 0, orient, 0);
test("AddFFSuffix: SixteenToNine cycle; walk g1; backslash g3 +16", () => {
	assert.equal(ff(Stance.WALK, 10).dest, "MFIE1g11", "g1 + part digit 1");
	assert.equal(ff(Stance.WALK, 10).cycle, 6);
	assert.equal(ff(Stance.ATTACK_BACKSLASH, 0).cycle, 16);
});

const mhr = (stance, orient, wt = 0) =>
	CharAnimations.prototype.addMHRSuffix.call({ WeaponType: wt }, "MMOR1", stance, 0, orient, {});
test("AddMHRSuffix: orient/2 cycle + weapon prefixes", () => {
	assert.equal(mhr(Stance.ATTACK, 4, 0).cycle, 2);
	assert.equal(mhr(Stance.ATTACK, 4, 0).dest, "MMOR1a1");
	assert.equal(mhr(Stance.ATTACK_BACKSLASH, 6, 1).dest, "MMOR1a4");
});

const hl = (stance, orient) =>
	CharAnimations.prototype.addHLSuffix.call({}, "MHLD1", stance, 0, orient);
test("AddHLSuffix: walk 8-orient cycle; head-turn offset by 8", () => {
	assert.equal(hl(Stance.WALK, 4).cycle, 2);
	assert.equal(hl(Stance.HEAD_TURN, 4).cycle, 10, "even offset 8 + h2");
});

test("AddLR2Suffix: ready/walk cycle orient/2", () => {
	const r = CharAnimations.prototype.addLR2Suffix.call({}, "CLAB1", Stance.READY, 0, 6);
	assert.equal(r.cycle, 3);
});
test("AddVHR2Suffix: attack g21 cycle+9 over SixteenToNine", () => {
	const r = CharAnimations.prototype.addVHR2Suffix.call({}, "MVHR1", Stance.ATTACK, 0, 0);
	assert.equal(r.dest, "MVHR1g21");
	assert.equal(r.cycle, 9);
});
test("AddMMRSuffix: mirror uses SixteenToFive, else orient/2; attack a1", () => {
	const mir = CharAnimations.prototype.addMMRSuffix.call({}, "CMMR1", Stance.ATTACK, 0, 4, true);
	assert.equal(mir.cycle, 2, "SixteenToFive[4]");
	const non = CharAnimations.prototype.addMMRSuffix.call({}, "CMMR1", Stance.ATTACK, 0, 6, false);
	assert.equal(non.cycle, 3);
	assert.equal(non.dest, "CMMR1a1");
});
test("AddTwoPieceSuffix: part1 appends d; die g1 cycle 8+orient/2", () => {
	const r = CharAnimations.prototype.addTwoPieceSuffix.call({}, "MAKH1", Stance.DIE, 0, 4, 1);
	assert.equal(r.dest, "MAKH1dg1");
	assert.equal(r.cycle, 10);
});

test("AddLR3Suffix: attack g2 cycle orient/2", () => {
	const r = CharAnimations.prototype.addLR3Suffix.call({}, "MOGR1", Stance.ATTACK, 0, 6);
	assert.equal(r.dest, "MOGR1g2");
	assert.equal(r.cycle, 3);
});
test("AddFF2Suffix: head-turn g101 over SixteenToNine", () => {
	const r = CharAnimations.prototype.addFF2Suffix.call({}, "MDEM1", Stance.HEAD_TURN, 0, 10, 0);
	assert.equal(r.dest, "MDEM1g111", "placeholder 0 -> part digit 1");
	assert.equal(r.cycle, 6);
});
test("AddVHR3Suffix: attack g21 cycle+9", () => {
	const r = CharAnimations.prototype.addVHR3Suffix.call({}, "MVHR3", Stance.ATTACK, 0, 0);
	assert.equal(r.cycle, 9);
});
test("AddTwoFiles5Suffix: walk g1 over SixteenToNine", () => {
	const r = CharAnimations.prototype.addTwoFiles5Suffix.call({}, "MMEL1", Stance.WALK, 0, 10);
	assert.equal(r.dest, "MMEL1g1");
	assert.equal(r.cycle, 6);
});

test("GetLREquipmentRef: ResRefBase + equipRef + suffix, cycle from equip", () => {
	const r = CharAnimations.prototype.getLREquipmentRef.call(
		{ ResRefBase: "CHMB1" },
		"",
		0,
		"ss",
		false,
		{ Cycle: 5, Suffix: "g2" },
	);
	assert.equal(r.dest, "CHMB1ssg2");
	assert.equal(r.cycle, 5);
});
test("GetMHREquipmentRef: wp/wq + size, offhand o", () => {
	const ctx = { getSize: () => "2" };
	assert.equal(
		CharAnimations.prototype.getMHREquipmentRef.call(ctx, "", 0, "ss", false, {
			Cycle: 1,
			Suffix: "g2",
		}).dest,
		"wp2ssg2",
	);
	assert.equal(
		CharAnimations.prototype.getMHREquipmentRef.call(ctx, "", 0, "ss", true, {
			Cycle: 1,
			Suffix: "g2",
		}).dest,
		"wq2ssog2",
	);
});
test("GetVHREquipmentRef: wq + size + equipRef, offhand o before suffix", () => {
	const ctx = { getSize: () => "2" };
	assert.equal(
		CharAnimations.prototype.getVHREquipmentRef.call(ctx, "", 0, "ss", true, {
			Cycle: 1,
			Suffix: "g2",
		}).dest,
		"wq2ssog2",
	);
	assert.equal(
		CharAnimations.prototype.getVHREquipmentRef.call(ctx, "", 0, "ss", false, {
			Cycle: 1,
			Suffix: "g2",
		}).dest,
		"wq2ssg2",
	);
});
test("GetEquipmentResRef: FOUR_FILES dispatches to LR", () => {
	const ctx = {
		getAnimType: () => AnimCode.FOUR_FILES,
		ResRefBase: "CHMB1",
		getLREquipmentRef: CharAnimations.prototype.getLREquipmentRef,
	};
	const r = CharAnimations.prototype.getEquipmentResRef.call(ctx, "ss", false, "", 0, {
		Cycle: 7,
		Suffix: "g1",
	});
	assert.equal(r.dest, "CHMB1ssg1");
	assert.equal(r.cycle, 7);
});

test("GetAvatarsCount / GetAvatarStruct read the avatar table", () => {
	const ctx = { AvatarTable: [{ AnimID: 1 }, { AnimID: 2 }], services: {} };
	assert.equal(CharAnimations.prototype.getAvatarsCount.call(ctx), 2);
	assert.deepEqual(CharAnimations.prototype.getAvatarStruct.call(ctx, 1), { AnimID: 2 });
	assert.equal(CharAnimations.prototype.getAvatarStruct.call(ctx, 99), null);
});
test("GetShadowAnimation: only TWENTYTWO with parts has a shadow", () => {
	const noParts = { getTotalPartCount: () => 0, getAnimType: () => AnimCode.TWENTYTWO };
	assert.equal(CharAnimations.prototype.getShadowAnimation.call(noParts, Stance.WALK, 0), null);
	const wrongType = { getTotalPartCount: () => 2, getAnimType: () => AnimCode.ONE_FILE };
	assert.equal(CharAnimations.prototype.getShadowAnimation.call(wrongType, Stance.WALK, 0), null);
});

test("GetPartPalette: part->MAIN/WEAPON/OFFHAND/HELMET; FF2/twoPiece-part1 null", () => {
	const mk = (type) => ({
		getActorPartCount: () => 1,
		getAnimType: () => type,
		stanceID: 0,
		PartPalettes: ["main", null, null, null, null, "weapon", "offhand", "helmet"],
		ModPartPalettes: [null, null, null, null, null, null, null, null],
	});
	const ctx = mk(AnimCode.ONE_FILE);
	assert.equal(CharAnimations.prototype.getPartPalette.call(ctx, 0), "main");
	assert.equal(CharAnimations.prototype.getPartPalette.call(ctx, 1), "weapon");
	assert.equal(CharAnimations.prototype.getPartPalette.call(ctx, 2), "offhand");
	assert.equal(CharAnimations.prototype.getPartPalette.call(ctx, 3), "helmet");
	assert.equal(CharAnimations.prototype.getPartPalette.call(mk(AnimCode.FOUR_FRAMES_2), 0), null);
	assert.equal(CharAnimations.prototype.getPartPalette.call(mk(AnimCode.TWO_PIECE), 1), null);
});
test("GetShadowPalette returns the stored shadow palette", () => {
	assert.equal(CharAnimations.prototype.getShadowPalette.call({ shadowPalette: "SP" }), "SP");
	assert.equal(CharAnimations.prototype.getShadowPalette.call({}), null);
});

test("LockPalette: locks when MAIN palette present; PST never locks", () => {
	// JS naming: method lockPalette() + bool field paletteLocked (C++ lets the
	// CharAnimations.h bool lockPalette coexist with the LockPalette method).
	const mk = (type) => ({
		paletteLocked: false,
		getAnimType: () => type,
		stanceID: 0,
		setColors() {},
		getAnimation() {},
		PartPalettes: [{}, null, null, null, null, null, null, null],
	});
	const c = mk(AnimCode.ONE_FILE);
	CharAnimations.prototype.lockPalette.call(c, []);
	assert.equal(c.paletteLocked, true);
	const pst = mk(90); // >= PST ANIMATION_1
	CharAnimations.prototype.lockPalette.call(pst, []);
	assert.equal(pst.paletteLocked, false);
});
test("MaybeUpdateMainPalette: stance change swaps differing MAIN palette with a copy (cpp:289)", () => {
	// MakeHolder<Palette>(*palette) copy-constructs upstream — the BAM's own palette
	// must not be mutated by setupColors (fixed r1332: was the live reference)
	const PAL = {
		colors: [1, 2, 3],
		copy() {
			return { colors: [...this.colors], copied: true };
		},
		equals(p) {
			return p === this;
		},
	};
	const ctx = {
		previousStanceID: 0,
		stanceID: 1,
		getAnimType: () => AnimCode.ONE_FILE,
		PartPalettes: [null],
		PaletteResRef: ["x"],
		setupColors() {},
	};
	const anim = { getFrame: () => ({ getPalette: () => PAL }) };
	CharAnimations.prototype.maybeUpdateMainPalette.call(ctx, anim);
	assert.notEqual(ctx.PartPalettes[0], PAL, "stored palette is a copy, not the frame's live one");
	assert.equal(ctx.PartPalettes[0].copied, true);
	assert.deepEqual(ctx.PartPalettes[0].colors, [1, 2, 3]);
	assert.equal(ctx.PaletteResRef[0], "");
});

test("LockPalette (method) is not shadowed by the paletteLocked bool field; Actor.setLockedPalette is callable", () => {
	const ca = new CharAnimations({});
	assert.equal(typeof ca.lockPalette, "function");
	assert.equal(ca.paletteLocked, false);
	const actor = {
		getAnims: () => ({ lockPalette: (g) => g.length }),
		setLockedPalette: Actor.prototype.setLockedPalette,
	};
	assert.doesNotThrow(() => actor.setLockedPalette([]));
});

test("GetShadowAnimation: ReduceToHalf stores the orientation pair, not orientation/2 (cpp:1235–1238, fixed r1332)", () => {
	// orientation 10 → reduceToHalf = 10 & ~1 = 10 → slots 10 AND 11 (Math.floor(10/2)=5 was wrong)
	const anim = { flags: 0, setFrame() {}, addAnimArea() {}, gameAnimation: false };
	const af = { getCycle: () => anim };
	const ctx = {
		getTotalPartCount: () => 1,
		getAnimType: () => AnimCode.TWENTYTWO,
		maybeOverrideStance: (s) => s,
		AvatarTable: [{ ShadowAnimation: "SHADOW" }],
		AvatarsRowNum: 0,
		addMHRSuffix: (dest) => ({ dest, cycle: 0 }),
		services: { getFactoryResource: () => af },
		shadowAnimations: null,
		shadowPalette: null,
	};
	const r = CharAnimations.prototype.getShadowAnimation.call(ctx, Stance.ATTACK, 10);
	assert.ok(r, "returns the pair");
	assert.equal(ctx.shadowAnimations[Stance.ATTACK][10], r, "slot 10");
	assert.equal(ctx.shadowAnimations[Stance.ATTACK][11], r, "slot 11 (the pair)");
	assert.equal(ctx.shadowAnimations[Stance.ATTACK][5], undefined, "NOT slot 5 (the old /2 bug)");
	// probe with the odd twin hits the cache
	const r2 = CharAnimations.prototype.getShadowAnimation.call(ctx, Stance.ATTACK, 11);
	assert.equal(r2, r);
	// Once flag is Animation::Flags::Once = 8 (was | 1 = Active, fixed r1332)
	assert.equal(anim.flags & 8, 8, "AnimationFlags.Once set");
	assert.equal(anim.flags & 1, 0, "Active not set");
});

test("suffix default arms throw like upstream error() (r1332)", () => {
	// The log owner is upstream's "CharAnimation" at every fatal stance site
	// (CharAnimations.cpp:1882; wave-18 W18-S5-09 corrected the plural rename).
	assert.throws(
		() => CharAnimations.prototype.addVHRSuffix.call({}, "X", 999, 0, 0, {}),
		/CharAnimation: VHR Animation: unhandled stance/,
	);
	assert.throws(
		() => CharAnimations.prototype.addFF2Suffix.call({}, "X", 999, 0, 0, {}),
		/Four frames 2 Animation: unhandled stance/,
	);
});
