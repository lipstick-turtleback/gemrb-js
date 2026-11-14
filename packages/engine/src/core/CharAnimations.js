// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/CharAnimations.cpp core/CharAnimations.h
// Purpose: CharAnimations implementation for core engine behavior.
// Readiness: 3% (partial) / 30% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the palette-modification slice of GemRB
// core/CharAnimations.cpp (round 392, wave 6 — partial). The full
// CharAnimations class (creature animation selection) is a later wave; this
// file currently carries the pure palette helpers ScriptedAnimation needs:
// applyMod (CharAnimations.cpp:2774–2853) and SetupGlobalRGBModification
// (CharAnimations.cpp:2910–2925).

import { Palette, RGBModifier } from "./Palette.js";
import { Color } from "./RGBAColor.js";

/** applyMod (CharAnimations.cpp:2774–2853) — apply an RGBModifier to a color.
 * The static (speed==-1) and pulsing (speed>0) TINT/BRIGHTEN/ADD branches are
 * kept verbatim, including the dynamic-BRIGHTEN quirk where r uses `+` while
 * g/b use `*` (CharAnimations.cpp:2825–2833). */
function applyMod(src, dest, mod) {
	dest.a = src.a;
	if (mod.speed === -1) {
		if (mod.type === RGBModifier.TINT) {
			dest.r = (src.r * mod.rgb.r) >> 8;
			dest.g = (src.g * mod.rgb.g) >> 8;
			dest.b = (src.b * mod.rgb.b) >> 8;
		} else if (mod.type === RGBModifier.BRIGHTEN) {
			let r = src.r * mod.rgb.r;
			if (r & ~0x7ff) r = 0x7ff;
			dest.r = r >> 3;
			let g = src.g * mod.rgb.g;
			if (g & ~0x7ff) g = 0x7ff;
			dest.g = g >> 3;
			let b = src.b * mod.rgb.b;
			if (b & ~0x7ff) b = 0x7ff;
			dest.b = b >> 3;
		} else if (mod.type === RGBModifier.ADD) {
			let r = src.r + mod.rgb.r;
			if (r & ~0xff) r = 0xff;
			dest.r = r;
			let g = src.g + mod.rgb.g;
			if (g & ~0xff) g = 0xff;
			dest.g = g;
			let b = src.b + mod.rgb.b;
			if (b & ~0xff) b = 0xff;
			dest.b = b;
		} else {
			dest.r = src.r;
			dest.g = src.g;
			dest.b = src.b;
		}
	} else if (mod.speed > 0) {
		// :2812–2818 — the pulse phase (a triangle wave).
		let phase = mod.phase % (2 * mod.speed);
		if (phase > mod.speed) {
			phase = 512 - Math.trunc((256 * phase) / mod.speed);
		} else {
			phase = Math.trunc((256 * phase) / mod.speed);
		}
		if (mod.type === RGBModifier.TINT) {
			dest.r = (src.r * (256 * 256 + phase * mod.rgb.r - 256 * phase)) >> 16;
			dest.g = (src.g * (256 * 256 + phase * mod.rgb.g - 256 * phase)) >> 16;
			dest.b = (src.b * (256 * 256 + phase * mod.rgb.b - 256 * phase)) >> 16;
		} else if (mod.type === RGBModifier.BRIGHTEN) {
			// :2825–2833 — r uses +, g/b use * (upstream quirk, kept).
			let r = src.r + (256 * 256 + phase * mod.rgb.r - 256 * phase);
			if (r & ~0x7ffff) r = 0x7ffff;
			dest.r = r >> 11;
			let g = src.g * (256 * 256 + phase * mod.rgb.g - 256 * phase);
			if (g & ~0x7ffff) g = 0x7ffff;
			dest.g = g >> 11;
			let b = src.b * (256 * 256 + phase * mod.rgb.b - 256 * phase);
			if (b & ~0x7ffff) b = 0x7ffff;
			dest.b = b >> 11;
		} else if (mod.type === RGBModifier.ADD) {
			let r = src.r + ((phase * mod.rgb.r) >> 8);
			if (r & ~0xff) r = 0xff;
			dest.r = r;
			let g = src.g + ((phase * mod.rgb.g) >> 8);
			if (g & ~0xff) g = 0xff;
			dest.g = g;
			let b = src.b + ((phase * mod.rgb.b) >> 8);
			if (b & ~0xff) b = 0xff;
			dest.b = b;
		} else {
			dest.r = src.r;
			dest.g = src.g;
			dest.b = src.b;
		}
	} else {
		dest.r = src.r;
		dest.g = src.g;
		dest.b = src.b;
	}
}

/** SetupGlobalRGBModification (CharAnimations.cpp:2910–2925). */
export function setupGlobalRGBModification(src, mod) {
	const pal = new Palette();
	const buffer = Array.from({ length: 256 }, () => new Color());
	const srcData = src.colorData();
	// :2915–2918 — don't modify the transparency and shadow colour.
	for (let i = 0; i < 2; i++) buffer[i] = srcData[i];
	for (let i = 2; i < 256; i++) applyMod(srcData[i], buffer[i], mod);
	pal.copyColors(buffer);
	return pal;
}

// ── CharAnimations.h constants + data shapes (round 424, stage 2) ──────────

// Avatar table column indices (CharAnimations.h:20–27).
export const AV = Object.freeze({
	PREFIX1: 0,
	PREFIX2: 1,
	PREFIX3: 2,
	PREFIX4: 3,
	ANIMTYPE: 4,
	CIRCLESIZE: 5,
	USE_PALETTE: 6,
	SIZE: 7,
});

export const MAX_ANIMS = 19; // CharAnimations.h:29

// Animation file-layout codes (CharAnimations.h:52–75).
export const AnimCode = Object.freeze({
	CODE_MIRROR: 0,
	ONE_FILE: 1,
	FOUR_FILES: 2,
	TWO_FILES: 3,
	CODE_MIRROR_2: 4,
	SIX_FILES_2: 5, // MOGR
	TWENTYTWO: 6,
	BIRD: 7,
	SIX_FILES: 8, // MCAR/MWYV
	TWO_FILES_3: 9, // iwd
	TWO_FILES_2: 10, // low res bg1
	FOUR_FRAMES: 11, // wyvern
	NINE_FRAMES: 12, // dragon
	FRAGMENT: 13,
	FOUR_FILES_2: 14, // METT
	CODE_MIRROR_3: 15, // MSPS
	TWO_FILES_3B: 16, // iwd (MBBM)
	TWO_PIECE: 17, // MAKH
	FOUR_FILES_3: 18, // civilians
	TWO_FILES_4: 19,
	FOUR_FRAMES_2: 20, // MDEM
	TWO_FILES_5: 21, // MMEL
	TWO_FILES_3C: 22, // iwd (MWDR)
});

// PST animation codes (CharAnimations.h:77–81).
export const PSTCode = Object.freeze({
	ANIMATION_1: 56,
	GHOST: 57,
	STAND: 58,
	ANIMATION_2: 59,
	ANIMATION_3: 60,
});

// Armor / weapon / ranged types (CharAnimations.h:83–95).
export const ArmorType = Object.freeze({
	NO_ARMOR: 0,
	LIGHT_ARMOR: 1,
	MEDIUM_ARMOR: 2,
	HEAVY_ARMOR: 3,
});
export const WeaponType = Object.freeze({
	WEAPON_1H: 0,
	WEAPON_2H: 1,
	WEAPON_2W: 2,
	WEAPON_INVALID: 100,
});
export const RangedType = Object.freeze({ RANGED_BOW: 0, RANGED_XBOW: 1, RANGED_THROW: 2 });

// Avatar flags (CharAnimations.h:97–98).
export const AV_NO_BODY_HEAT = 1;
export const AV_BUFFET_IMMUNITY = 0x1000;

/** PaletteType (CharAnimations.h:100–111). */
export const PaletteType = Object.freeze({
	MAIN: 0,
	MAIN_2: 1,
	MAIN_3: 2,
	MAIN_4: 3,
	MAIN_5: 4,
	WEAPON: 5,
	OFFHAND: 6,
	HELMET: 7,
	MAX: 8,
	count: 8,
});

/** AvatarStruct (CharAnimations.h:113–143) — one avatars.2da row. */
export class AvatarStruct {
	constructor() {
		this.AnimID = 0;
		this.PaletteType = "";
		this.Prefixes = ["", "", "", ""];
		this.AnimationType = 0;
		this.CircleSize = 0;
		this.Size = 0;
		this.BloodColor = 0;
		this.Flags = 0;
		this.Bestiary = -1;
		this.WalkSound = "";
		this.WalkSoundCount = 0;
		this.StanceOverride = new Array(MAX_ANIMS).fill(0);
		this.ShadowAnimation = "";
	}
}
