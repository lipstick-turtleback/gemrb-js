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
	MAX_ANIMS,
	PaletteType,
	PSTCode,
	RangedType,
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
	assert.ok(a.StanceOverride.every((v) => v === 0));
	assert.equal(a.ShadowAnimation, "");
});
