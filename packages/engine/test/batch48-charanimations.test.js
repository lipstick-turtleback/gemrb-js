// Batch 48 CharAnimations.h constants + data shapes (round 424, stage 2):
// AV column indices, MAX_ANIMS, animation file-layout codes, PST codes,
// armor/weapon/ranged types, PaletteType, AvatarStruct. The animation-selection
// class methods are a later stage.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AnimCode,
	ArmorType,
	AV,
	AV_BUFFET_IMMUNITY,
	AV_NO_BODY_HEAT,
	AvatarStruct,
	CharAnimations,
	CycleOffset,
	CyclePrefix,
	MAX_ANIMS,
	PaletteType,
	PSTCode,
	RangedType,
	RGBModifier,
	Stance,
	StancePrefix,
	WeaponType,
} from "../src/index.js";

test("AV column indices + MAX_ANIMS (CharAnimations.h:20–29)", () => {
	assert.equal(AV.PREFIX1, 0);
	assert.equal(AV.ANIMTYPE, 4);
	assert.equal(AV.USE_PALETTE, 6);
	assert.equal(AV.SIZE, 7);
	assert.equal(MAX_ANIMS, 19);
});

test("animation file-layout codes (CharAnimations.h:52–75)", () => {
	assert.equal(AnimCode.ONE_FILE, 1);
	assert.equal(AnimCode.FOUR_FILES, 2);
	assert.equal(AnimCode.FRAGMENT, 13);
	assert.equal(AnimCode.NINE_FRAMES, 12);
	assert.equal(AnimCode.TWO_FILES_3C, 22);
});

test("PST codes + armor/weapon/ranged types (CharAnimations.h:77–95)", () => {
	assert.equal(PSTCode.GHOST, 57);
	assert.equal(ArmorType.HEAVY_ARMOR, 3);
	assert.equal(WeaponType.WEAPON_INVALID, 100);
	assert.equal(RangedType.RANGED_XBOW, 1);
	assert.equal(AV_NO_BODY_HEAT, 1);
	assert.equal(AV_BUFFET_IMMUNITY, 0x1000);
});

test("PaletteType enum (CharAnimations.h:100–111)", () => {
	assert.equal(PaletteType.MAIN, 0);
	assert.equal(PaletteType.WEAPON, 5);
	assert.equal(PaletteType.HELMET, 7);
	assert.equal(PaletteType.MAX, 8);
	assert.equal(PaletteType.count, 8);
});

test("AvatarStruct defaults (CharAnimations.h:113–143)", () => {
	const a = new AvatarStruct();
	assert.equal(a.AnimID, 0);
	assert.equal(a.Prefixes.length, 4);
	assert.equal(a.Bestiary, -1);
	assert.equal(a.StanceOverride.length, MAX_ANIMS);
	assert.ok(
		a.StanceOverride.every((v, i) => v === i),
		"identity override (CharAnimations.cpp:81)",
	);
	assert.equal(a.ShadowAnimation, "");
});

// ── CharAnimations class accessors ──────────────────────────────────────────

const mkCA = () => {
	const ca = new CharAnimations();
	const av = new AvatarStruct();
	av.AnimID = 0x1234;
	av.CircleSize = 3;
	av.AnimationType = AnimCode.FOUR_FILES;
	av.Size = 2;
	av.BloodColor = 1;
	av.Flags = 0x10;
	av.Prefixes = ["p0", "p1", "p2", "p3"];
	av.WalkSound = "walk";
	av.WalkSoundCount = 2;
	av.StanceOverride[IE_ANI_WALK] = 9;
	ca.AvatarTable = [av];
	ca.AvatarsRowNum = 0;
	return ca;
};
const IE_ANI_WALK = 10;

test("CharAnimations accessors read the avatar row (CharAnimations.cpp:229–305)", () => {
	const ca = mkCA();
	assert.equal(ca.getAnimationID(), 0x1234);
	assert.equal(ca.getCircleSize(), 3);
	assert.equal(ca.getAnimType(), AnimCode.FOUR_FILES);
	assert.equal(ca.getSize(), 2);
	assert.equal(ca.getBloodColor(), 1);
	assert.equal(ca.getFlags(), 0x10);
	assert.equal(ca.getWalkSound(), "walk");
	assert.equal(ca.getWalkSoundCount(), 2);
	assert.equal(ca.maybeOverrideStance(IE_ANI_WALK), 9);
});

test("CharAnimations no-row sentinel defaults (CharAnimations.cpp:229–305)", () => {
	const ca = new CharAnimations();
	assert.equal(ca.getAnimationID(), 0);
	assert.equal(ca.getCircleSize(), -1);
	assert.equal(ca.getAnimType(), -1);
	assert.equal(ca.getPaletteType(), "");
	assert.equal(ca.maybeOverrideStance(5), 5);
});

test("SetArmourLevel / SetRangedType / SetWeaponType (CharAnimations.cpp:359–405)", () => {
	const ca = mkCA();
	ca.setArmourLevel(1);
	assert.equal(ca.ResRefBase, "p1");
	ca.setRangedType(5);
	assert.equal(ca.RangedType, 2, "clamped to 2");
	ca.setWeaponType(1);
	assert.equal(ca.WeaponType, 1);
	ca.setWeaponType(WeaponType.WEAPON_INVALID);
	assert.equal(ca.WeaponType, 1, "invalid ignored");
});

test("SetArmourLevel PST ghost forces level 0 (CharAnimations.cpp:350–369)", () => {
	const ca = mkCA();
	ca.AvatarTable[0].AnimationType = PSTCode.GHOST;
	ca.setArmourLevel(2);
	assert.equal(ca.ResRefBase, "p0", "ghost ignores armour level");
});

// ── part counts + colors ────────────────────────────────────────────────────

test("GetActorPartCount by animation type (CharAnimations.cpp:307–332)", () => {
	const ca = mkCA();
	ca.AvatarTable[0].AnimationType = AnimCode.NINE_FRAMES;
	assert.equal(ca.getActorPartCount(), 9);
	ca.AvatarTable[0].AnimationType = AnimCode.FOUR_FRAMES;
	assert.equal(ca.getActorPartCount(), 4);
	ca.AvatarTable[0].AnimationType = AnimCode.TWO_PIECE;
	assert.equal(ca.getActorPartCount(), 2);
	ca.AvatarTable[0].AnimationType = AnimCode.FOUR_FILES;
	assert.equal(ca.getActorPartCount(), 1, "default");
	assert.equal(new CharAnimations().getActorPartCount(), -1, "no row");
});

test("GetActorPartCount PST ghost star prefixes (CharAnimations.cpp:318–327)", () => {
	const ca = mkCA();
	ca.AvatarTable[0].AnimationType = PSTCode.GHOST;
	ca.AvatarTable[0].Prefixes = ["p0", "*", "p2", "p3"];
	assert.equal(ca.getActorPartCount(), 1);
	ca.AvatarTable[0].Prefixes = ["p0", "p1", "*", "p3"];
	assert.equal(ca.getActorPartCount(), 2);
	ca.AvatarTable[0].Prefixes = ["p0", "p1", "p2", "p3"];
	assert.equal(ca.getActorPartCount(), 4);
});

test("GetTotalPartCount equipment offsets (CharAnimations.cpp:334–348)", () => {
	const ca = mkCA();
	ca.AvatarTable[0].AnimationType = AnimCode.FOUR_FILES;
	assert.equal(ca.getTotalPartCount(), 2, "1 + weapon");
	ca.AvatarTable[0].AnimationType = AnimCode.CODE_MIRROR;
	assert.equal(ca.getTotalPartCount(), 4, "1 + equipment");
	ca.AvatarTable[0].AnimationType = AnimCode.NINE_FRAMES;
	assert.equal(ca.getTotalPartCount(), 9, "default = actor parts");
});

test("SetColors stores + sets up all palette types (CharAnimations.cpp:462–473)", () => {
	const ca = mkCA();
	const setup = [];
	ca.setupColors = (t) => setup.push(t);
	const colors = [1, 2, 3];
	ca.setColors(colors);
	assert.equal(ca.Colors, colors);
	assert.equal(setup.length, 8, "all 8 palette types");
});

// ── color mods + prefix tables ──────────────────────────────────────────────

test("CheckColorMod expires finished mods (CharAnimations.cpp:475–495)", () => {
	const ca = new CharAnimations();
	ca.GlobalColorMod = { locked: false, type: RGBModifier.TINT, speed: 5 };
	ca.ColorMods[0] = { phase: 0, type: RGBModifier.TINT, speed: 3 };
	ca.ColorMods[1] = { phase: 2, type: RGBModifier.TINT, speed: 3 }; // still running
	ca.paletteLocked = true; // JS field renamed: CharAnimations.h bool lockPalette vs the lockPalette() method
	ca.checkColorMod();
	assert.equal(ca.GlobalColorMod.type, RGBModifier.NONE);
	assert.equal(ca.ColorMods[0].type, RGBModifier.NONE, "phase 0 expired");
	assert.equal(ca.ColorMods[1].type, RGBModifier.TINT, "phase 2 still running");
	assert.equal(ca.change[0], true);
	assert.equal(ca.paletteLocked, false);
});

test("CheckColorMod locked global mod untouched (CharAnimations.cpp:476)", () => {
	const ca = new CharAnimations();
	ca.GlobalColorMod = { locked: true, type: RGBModifier.TINT, speed: 5 };
	ca.checkColorMod();
	assert.equal(ca.GlobalColorMod.type, RGBModifier.TINT, "locked preserved");
});

test("Stance/Cycle prefix tables (CharAnimations.cpp:455–457)", () => {
	assert.equal(StancePrefix.length, MAX_ANIMS);
	assert.equal(CyclePrefix.length, MAX_ANIMS);
	assert.equal(CycleOffset.length, MAX_ANIMS);
	assert.equal(StancePrefix[0], "3");
	assert.equal(CycleOffset[5], 9);
	assert.equal(CycleOffset[9], 18);
});

// ── GetAnimation stance substitution + sequencing ───────────────────────────

test("GetAnimation PST stance substitution (CharAnimations.cpp:822–843)", () => {
	const ca = mkCA();
	ca.AvatarTable[0].AnimationType = PSTCode.STAND;
	ca.getAnimation(Stance.READY, 0);
	assert.equal(ca.stanceID, Stance.AWAKE, "PST stand → awake");
	const ca2 = mkCA();
	ca2.AvatarTable[0].AnimationType = PSTCode.ANIMATION_2; // std->stc
	ca2.getAnimation(Stance.AWAKE, 0);
	assert.equal(ca2.stanceID, Stance.READY);
});

test("GetAnimation cycle sequencing autoSwitch (CharAnimations.cpp:846–884)", () => {
	const ca = mkCA();
	ca.getAnimation(Stance.SLEEP, 0);
	assert.equal(ca.nextStanceID, Stance.TWITCH);
	assert.equal(ca.autoSwitchOnEnd, true);
	const ca2 = mkCA();
	ca2.getAnimation(Stance.ATTACK, 0);
	assert.equal(ca2.nextStanceID, Stance.READY);
	assert.equal(ca2.autoSwitchOnEnd, true);
	const ca3 = mkCA();
	ca3.getAnimation(Stance.WALK, 0);
	assert.equal(ca3.autoSwitchOnEnd, false, "looping stance");
});

test("GetAnimation invalid stance is fatal, invalid anim type returns null (CharAnimations.cpp:815–824)", () => {
	const ca = mkCA();
	// :815–817 — upstream error("CharAnimation", "Illegal stance ID") is FATAL+abort;
	// the JS port's error() logs FATAL and throws (r1455 pinned the upstream law; the
	// old assertion pinned the silent-null drift).
	assert.throws(() => ca.getAnimation(99, 0), /Illegal stance ID/);
	const ca2 = mkCA();
	ca2.AvatarTable[0].AnimationType = -1;
	assert.equal(ca2.getAnimation(Stance.AWAKE, 0), null, "invalid anim type (:820–821)");
});
