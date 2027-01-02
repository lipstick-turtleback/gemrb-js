// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/CharAnimations.cpp core/CharAnimations.h
// Purpose: CharAnimations implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/CharAnimations.cpp + core/CharAnimations.h:
// the whole CharAnimations class — avatar/armor-table selection (GetAnimType,
// GetAvatarTable), stance suffix builders (AddNFSuffix/AddPSTSuffix/…),
// GetAnimation/GetAnimResRef, the part-palette setup (GetPartPalette,
// SetupColors) — plus the file-scope helpers ScriptedAnimation needs: applyMod
// (CharAnimations.cpp:2925–2988), SetupGlobalRGBModification (:3045–3060) and
// GetPaperdollImage (:3098–3138). No animation-selection law is left for a later
// wave (w10 SCR-7: the old header claimed the class was still missing).

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { isStar } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	MAX_ORIENT,
	nextOrientation,
	Orient,
	reduceToHalf,
	SixteenToFive,
	SixteenToNine,
} from "@gemrb-js/formats/core/Orientation.js";
import { Palette, RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

/** GetPaperdollImage (CharAnimations.cpp:3098–3138): two distinct frames of cycle zero.
 * `resref` is the requested doll reference, needed only for the missing-factory
 * WARNING — upstream logs it there and nowhere else (CharAnimations.cpp:3100–3102),
 * so this is the single owning site of that line (w9 MG-4). */
export function getPaperdollImages(
	factory,
	colors,
	type,
	getPalette16,
	translucentShadows,
	resref = "",
) {
	// CharAnimations.cpp:3100–3103 — the *factory* miss is the one event upstream
	// logs here (w10 SCR-10: a loaded BAM with an empty cycle must not report a
	// resource-not-found line that names the wrong cause).
	if (!factory) {
		Log(LogLevel.WARNING, "GetPaperdollImage", "BAM/PLT not found for ref: {}", resref);
		return [];
	}
	// CharAnimations.cpp:3106–3108 — `if (af->GetFrameCount() < 2) return nullptr;`
	// Upstream is silent here; the caller reports the null picture (GUIScript.cpp:3478).
	if (factory.getFrameCount() < 2) return [];
	// CharAnimations.cpp:3110–3122 — first = first frame of cycle 0, second = the
	// first frame that differs from it (mod paperdolls can be unsorted).
	let first;
	let second;
	for (let i = 0; i < factory.getCycleSize(0); i++) {
		const frame = factory.getFrame(i, 0);
		if (!first) {
			first = frame;
		} else if (!second && frame && frame !== first) {
			second = frame;
			break;
		}
	}
	// CharAnimations.cpp:3122 (`assert(first && second)`) — upstream aborts; the port
	// logs the failed invariant instead of crashing (port addition, rule 12).
	if (!first || !second) {
		Log(
			LogLevel.ERROR,
			"GetPaperdollImage",
			"Cycle 0 has fewer than two frames (assert(first && second)) for ref: {}",
			resref,
		);
		return [];
	}
	const sprites = [first.copy(), second.copy()];
	sprites[1].Frame.y -= 80;
	if (colors && first.getPalette() && getPalette16(0)) {
		const palette = setupPaperdollColours(colors, type, getPalette16);
		palette.translucentShadowColor(translucentShadows);
		for (const sprite of sprites) {
			// Sprite2D.copy shares the format in the port. A doll's recoloring must stay local.
			sprite.format = { ...sprite.format };
			sprite.setPalette(palette);
		}
	}
	return sprites;
}

/** applyMod (CharAnimations.cpp:2925–2988) — apply an RGBModifier to a color.
 * The static (speed==-1) and pulsing (speed>0) TINT/BRIGHTEN/ADD branches are
 * kept verbatim, including the dynamic-BRIGHTEN quirk where r uses `+` while
 * g/b use `*` (CharAnimations.cpp:2968–2976). */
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
		// :2955–2961 — the pulse phase (a triangle wave).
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
			// :2968–2976 — r uses +, g/b use * (upstream quirk, kept).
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

/** SetupGlobalRGBModification (CharAnimations.cpp:3045–3060). */
export function setupGlobalRGBModification(src, mod) {
	const pal = new Palette();
	const buffer = Array.from({ length: 256 }, () => new Color());
	const srcData = src.colors; // ColorData() as Colors (CharAnimations.cpp:3000, 2915)
	// :3050–3053 — don't modify the transparency and shadow colour.
	for (let i = 0; i < 2; i++) buffer[i] = srcData[i];
	for (let i = 2; i < 256; i++) applyMod(srcData[i], buffer[i], mod);
	pal.copyColors(buffer);
	return pal;
}

/**
 * ColorLocation (upstream 282f8c040, ce1d9b8b5; GEARCOLOR-1): what colours a palette. 0 the body with all
 * its parts, 1 weapon, 2 offhand, 3 helmet: the byte of the colour stats, and the high nibble of an
 * effect's location. Upstream used the PaletteType itself, which is 5 to 7 for the gear.
 */
export function colorLocation(type) {
	return type < PaletteType.WEAPON ? 0 : type - PaletteType.WEAPON + 1;
}

/**
 * SetupRGBModification (CharAnimations.cpp:2990–3043) — apply the per-part
 * ColorMods (8 RGBModifiers per colour location) across the palette's gradient ranges,
 * copying the transparency/shadow (0–3) and 0xA8–0xAF blocks unchanged.
 * — verified, unit-tested (charanimations-palette-verify.test.js).
 */
export function setupRGBModification(src, mods, type) {
	const pal = new Palette();
	const buffer = Array.from({ length: 256 }, () => new Color());
	const srcData = src.colors; // ColorData() as Colors (CharAnimations.cpp:3000, 2915)
	const base = 8 * colorLocation(type);
	const tm = (n) => mods[base + n];
	const range = (start, count, mod) => {
		for (let i = 0; i < count; i++) applyMod(srcData[start + i], buffer[start + i], mod);
	};
	for (let i = 0; i < 4; i++) buffer[i] = srcData[i];
	range(0x04, 12, tm(0));
	range(0x10, 12, tm(1));
	range(0x1c, 12, tm(2));
	range(0x28, 12, tm(3));
	range(0x34, 12, tm(4));
	range(0x40, 12, tm(5));
	range(0x4c, 12, tm(6));
	range(0x58, 8, tm(1));
	range(0x60, 8, tm(2));
	range(0x68, 8, tm(1));
	range(0x70, 8, tm(0));
	range(0x78, 8, tm(4));
	range(0x80, 8, tm(4));
	range(0x88, 8, tm(1));
	range(0x90, 24, tm(4));
	for (let i = 0; i < 8; i++) buffer[0xa8 + i] = srcData[0xa8 + i];
	range(0xb0, 8, tm(3));
	range(0xb8, 72, tm(4));
	pal.copyColors(buffer);
	return pal;
}

/**
 * SetupPaperdollColours (CharAnimations.cpp:3065–3092) — build the paperdoll palette
 * from the actor's Colors array: seven 12-color gradients (metal/minor/major/skin/
 * leather/armor/hair) selected by a type-dependent byte shift, then the 8-color
 * minor/major/metal/leather/skin blocks copied into their palette slots, and the
 * shadow color. getPalette16 is the injected gradient lookup (core->GetPalette16).
 * — verified, unit-tested (charanimations-palette-verify.test.js).
 */
export function setupPaperdollColours(colors, type, getPalette16) {
	// `type` is the byte to read: 0 the body, 1 weapon, 2 offhand, 3 helmet
	const s = Math.min(Math.max(8 * type, 0), 31); // Clamp(8*type, 0, 8*sizeof(ieDword)-1)
	const numCols = 12;
	const pal = new Palette();
	const buffer = Array.from({ length: 256 }, () => new Color());
	// PALETTES: METAL MINOR MAJOR SKIN LEATHER ARMOR HAIR (END=7)
	for (let idx = 0; idx < 7; idx++) {
		const pal16 = getPalette16((colors[idx] >>> s) & 0xff);
		// upstream FIXME kept: the 0x04 base offset only skips the transparency color
		for (let i = 0; i < numCols; i++) buffer[0x04 + idx * 12 + i] = pal16[i];
	}
	const copy8 = (dest, src) => {
		for (let i = 0; i < 8; i++) buffer[dest + i] = buffer[src + i];
	};
	copy8(0x58, 0x11); // minor
	copy8(0x60, 0x1d); // major
	copy8(0x68, 0x11); // minor
	copy8(0x70, 0x05); // metal
	copy8(0x78, 0x35); // leather
	copy8(0x80, 0x35); // leather
	copy8(0x88, 0x11); // minor
	for (let i = 0x90; i < 0xa8; i += 8) copy8(i, 0x35); // leather
	copy8(0xb0, 0x29); // skin
	for (let i = 0xb8; i < 0xff; i += 8) copy8(i, 0x35); // leather
	buffer[1] = new Color(0, 0, 0, 255); // shadows, half-trans'ed when required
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

/** the IE_ANI_* stance IDs — CharAnimations.h:31–50. RUN aliases HIDE (PST has no hide). */
export const IE_ANI = Object.freeze({
	ATTACK: 0,
	AWAKE: 1,
	CAST: 2,
	CONJURE: 3,
	DAMAGE: 4,
	DIE: 5,
	HEAD_TURN: 6,
	READY: 7,
	SHOOT: 8,
	TWITCH: 9,
	WALK: 10,
	ATTACK_SLASH: 11,
	ATTACK_BACKSLASH: 12,
	ATTACK_JAB: 13,
	EMERGE: 14,
	HIDE: 15,
	RUN: 15, // CharAnimations.h:47 "pst has no hide, i hope"
	SLEEP: 16,
	GET_UP: 17,
	PST_START: 18,
});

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

// Equipment part z-order tables (CharAnimations.cpp:18–47). Each row lists the part
// indices (0=main,1=weapon,2=shield,3=offhand) back-to-front for that orientation.
const ZORDER_TWOPIECE = [1, 0];
const ZORDER_MIRROR16 = [
	[0, 3, 2, 1],
	[0, 3, 2, 1],
	[0, 3, 1, 2],
	[0, 3, 1, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[1, 0, 3, 2],
	[0, 3, 1, 2],
	[0, 3, 1, 2],
	[0, 3, 2, 1],
];
const ZORDER_8 = [
	[0, 3, 2, 1],
	[0, 3, 1, 2],
	[1, 0, 3, 2],
	[1, 2, 0, 3],
	[1, 2, 0, 3],
	[2, 0, 3, 1],
	[2, 0, 3, 1],
	[2, 0, 3, 1],
];

// PST animation codes (CharAnimations.h:77–81).
export const PSTCode = Object.freeze({
	ANIMATION_1: 56,
	GHOST: 57,
	STAND: 58,
	ANIMATION_2: 59,
	ANIMATION_3: 60,
});

// the stance IDs — CharAnimations.h:31–49.
export const Stance = Object.freeze({
	ATTACK: 0,
	AWAKE: 1,
	CAST: 2,
	CONJURE: 3,
	DAMAGE: 4,
	DIE: 5,
	HEAD_TURN: 6,
	READY: 7,
	SHOOT: 8,
	TWITCH: 9,
	WALK: 10,
	ATTACK_SLASH: 11,
	ATTACK_BACKSLASH: 12,
	ATTACK_JAB: 13,
	EMERGE: 14,
	HIDE: 15,
	RUN: 15, // pst has no hide
	SLEEP: 16,
	GET_UP: 17,
	PST_START: 18,
});

/** Poses that the plain attack can stand in for when a creature has no art for them (POSEART-1). */
const ATTACK_STANDS_IN = new Set([
	Stance.CAST,
	Stance.CONJURE,
	Stance.SHOOT,
	Stance.ATTACK_SLASH,
	Stance.ATTACK_BACKSLASH,
	Stance.ATTACK_JAB,
]);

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

/** PaletteType (CharAnimations.h:123). */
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

/** AvatarStruct (CharAnimations.h:120) — one avatars.2da row. */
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
		this.WalkScale = 0; // CharAnimations.h:134 — 1000 / walkscale from resdata.ini
		this.RunScale = 0; // CharAnimations.h:135 — 1000 / runscale
		this.WalkSound = "";
		this.WalkSoundCount = 0;
		this.StanceOverride = Array.from({ length: MAX_ANIMS }, (_, i) => i); // identity (CharAnimations.cpp:93)
		this.ShadowAnimation = "";
	}
}

// Weapon animation prefixes (CharAnimations.cpp:406–410).
const SlashPrefix = ["a1", "a2", "a7"];

const NO_ROW = 0xffffffff; // AvatarsRowNum == ~0u sentinel

/** An empty Anims table: MAX_ANIMS stances × MAX_ORIENT orientations (CharAnimations.h). */
const newAnimTable = () =>
	Array.from({ length: MAX_ANIMS }, () => new Array(MAX_ORIENT).fill(null));

// StanceCyclePrefix tables (CharAnimations.cpp:495–497) — the ONE home of each
// table in the port (w10 SCR-6: the 19-entry stance table used to be written three
// times in this file, so the palette copy could drift from the suffix copy).
export const StancePrefix = [
	"3",
	"2",
	"5",
	"5",
	"4",
	"4",
	"2",
	"2",
	"5",
	"4",
	"1",
	"3",
	"3",
	"3",
	"4",
	"1",
	"4",
	"4",
	"4",
];
export const CyclePrefix = [
	"0",
	"0",
	"1",
	"1",
	"1",
	"1",
	"0",
	"0",
	"1",
	"1",
	"0",
	"0",
	"0",
	"0",
	"1",
	"1",
	"1",
	"1",
	"1",
];
export const CycleOffset = [0, 0, 0, 0, 0, 9, 0, 0, 0, 18, 0, 0, 9, 18, 0, 0, 0, 0, 0];

// NINE_FRAMES_PALETTE (CharAnimations.cpp:500): dragons pick a palette per stance.
const ninePalette = (stance) => StancePrefix[stance].charCodeAt(0) - 49;

/** CharAnimations (CharAnimations.h:152) — the avatar accessor slice. The
 * animation loading / palette setup / drawing are later stages (host raster). */
export class CharAnimations {
	/** `CharAnimations::CharAnimations(AnimID, ArmourLevel)` (CharAnimations.cpp:713–740) also
	 * resolved the avatar row (`AvatarsRowNum = GetAvatarsCount()`, the ONE_BYTE_ANIMID
	 * 0x6000/0xe000 collapse, the descending floor scan) and called `SetArmourLevel`. The port's
	 * constructor takes neither: the row is resolved by the boot seam that owns the Avatars table
	 * (`boot.js` → `findAvatarRow`, core/Avatars.js:339–349) and the caller passes the armour
	 * level in. Behaviour is preserved where reachable, and the miss path is *more* faithful than
	 * upstream's (a failed scan leaves a `size_t` at SIZE_MAX, which its own `~0u` sentinel never
	 * matches → `AvatarTable[SIZE_MAX]`; the port keeps NO_ROW). Recorded as ANIM16-F3, r2106. */
	constructor(services = {}) {
		this.services = services;
		this.AvatarsRowNum = NO_ROW;
		this.AvatarTable = [];
		this.ownCircleSize = 0; // CIRCLE-1
		this.ellipse = 0;
		this.ArmorType = 0;
		this.WeaponType = 0;
		this.RangedType = 0;
		this.ResRefBase = "";
		this.stanceID = 0;
		this.previousStanceID = 0;
		this.nextStanceID = 0;
		this.lockEquipment = false;
		this.lockedColors = null;
		this.paletteLocked = false; // CharAnimations.h — distinct from the lockPalette method
		this.GlobalColorMod = { locked: false, type: RGBModifier.NONE, speed: 0 }; // CharAnimations.h
		// CharAnimations.cpp:717–720 — initial phase = 5*i ("less even" pulse)
		this.ColorMods = Array.from({ length: PaletteType.MAX * 8 }, (_, i) => ({
			phase: 5 * i,
			type: RGBModifier.NONE,
			speed: 0,
		}));
		this.change = new Array(PaletteType.MAX).fill(true); // :713–715 — all-true (w9 A4)
		this.Colors = null;
		this.autoSwitchOnEnd = false;
		this.lastFrameOnly = false;
		this.Anims = newAnimTable(); // CharAnimations.h — [stance][orientation] → parts
		this.PartPalettes = new Array(PaletteType.MAX).fill(null);
		this.ModPartPalettes = new Array(PaletteType.MAX).fill(null);
		this.PaletteResRef = new Array(PaletteType.MAX).fill("");
		this.WeaponRef = "";
		this.OffhandRef = "";
		this.HelmetRef = "";
		this.hooded = false;
		this.armed = false;
	}

	/** GetAnimationID (CharAnimations.cpp:241–245). */
	getAnimationID() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].AnimID;
	}

	/** GetCircleSize (CharAnimations.cpp:247–251). */
	getCircleSize() {
		if (this.ownCircleSize) return this.ownCircleSize;
		return this.AvatarsRowNum === NO_ROW ? -1 : this.AvatarTable[this.AvatarsRowNum].CircleSize;
	}

	/**
	 * Port deviation (rule 25; CIRCLE-1): the animation's own file gives the circle and the ground of the creature. A size of
	 * n takes 2n - 1 cells. 0 and 1 stay as they are in the table: these are birds, and pets that do not take a place.
	 * @param {import("./AnimationFile.js").AnimationLook | null | undefined} look
	 */
	setSpace(look) {
		this.ownCircleSize = 0;
		this.ellipse = look?.ellipse ?? 0;
		this.hooded = look?.helmet === false; // Port deviation (rule 25; HOOD-1)
		this.armed = look?.weapons === false; // Port deviation (rule 25; HIDEWEAPON-1): in the art itself
		if (look && look.space >= 3 && look.space % 2 && this.getCircleSize() > 1)
			this.ownCircleSize = (look.space + 1) / 2;
	}

	/** GetPaletteType (CharAnimations.cpp:254–258). */
	getPaletteType() {
		return this.AvatarsRowNum === NO_ROW ? "" : this.AvatarTable[this.AvatarsRowNum].PaletteType;
	}

	/** GetAnimType (CharAnimations.cpp:260–264). */
	getAnimType() {
		return this.AvatarsRowNum === NO_ROW ? -1 : this.AvatarTable[this.AvatarsRowNum].AnimationType;
	}

	/** GetSize (CharAnimations.cpp:266–270). */
	getSize() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].Size;
	}

	/** GetBloodColor (CharAnimations.cpp:272–276). */
	getBloodColor() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].BloodColor;
	}

	/** GetFlags (CharAnimations.cpp:278–282). */
	getFlags() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].Flags;
	}

	/** MaybeOverrideStance (CharAnimations.cpp:284–288). */
	maybeOverrideStance(stance) {
		return this.AvatarsRowNum === NO_ROW
			? stance
			: this.AvatarTable[this.AvatarsRowNum].StanceOverride[stance];
	}

	/** GetWalkSound (CharAnimations.cpp:321–325). */
	getWalkSound() {
		return this.AvatarsRowNum === NO_ROW ? "" : this.AvatarTable[this.AvatarsRowNum].WalkSound;
	}

	/** GetWalkSoundCount (CharAnimations.cpp:327–331). */
	getWalkSoundCount() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].WalkSoundCount;
	}

	/** GetArmourLevel (CharAnimations.cpp:380–387) — verified, unit-tested (r1617-charanim-armour-weapon.test.js). */
	getArmourLevel(level) {
		// ignore ArmourLevel for the static pst anims.
		const lvl = this.AvatarTable[this.AvatarsRowNum].AnimationType === PSTCode.GHOST ? 0 : level;
		return this.AvatarTable[this.AvatarsRowNum].Prefixes[lvl];
	}

	/** SetArmourLevel (CharAnimations.cpp:389–399) — verified, unit-tested (r1617-charanim-armour-weapon.test.js). */
	setArmourLevel(level) {
		if (this.AvatarsRowNum === NO_ROW) return;
		const lvl = this.AvatarTable[this.AvatarsRowNum].AnimationType === PSTCode.GHOST ? 0 : level;
		this.ResRefBase = this.AvatarTable[this.AvatarsRowNum].Prefixes[lvl];
		this.dropAnims();
	}

	/** SetRangedType (CharAnimations.cpp:401–404) — verified, unit-tested (r1617-charanim-armour-weapon.test.js). */
	setRangedType(rt) {
		this.RangedType = Math.min(Math.max(rt, 0), 2);
	}

	/** SetWeaponType (CharAnimations.cpp:418–435) — verified, unit-tested (r1617-charanim-armour-weapon.test.js). */
	setWeaponType(wt) {
		if (wt === WeaponType.WEAPON_INVALID) return;
		let w = wt;
		if (this.getAnimType() === AnimCode.TWENTYTWO) {
			const test = this.ResRefBase + SlashPrefix[w];
			// Exists(test, IE_BAM_CLASS_ID, true) — BAM-only, silent (CharAnimations.cpp:421–424, w9 A5)
			if (!this.services.exists?.(test, SClassID.IE_BAM_CLASS_ID, true)) w = 0;
		}
		if (w !== this.WeaponType) {
			this.WeaponType = w;
			this.dropAnims();
		}
	}

	/** GetActorPartCount (CharAnimations.cpp:333–358). */
	getActorPartCount() {
		if (this.AvatarsRowNum === NO_ROW) return -1;
		const av = this.AvatarTable[this.AvatarsRowNum];
		switch (av.AnimationType) {
			case AnimCode.NINE_FRAMES: // dragon
				return 9;
			case AnimCode.FOUR_FRAMES: // wyvern
			case AnimCode.FOUR_FRAMES_2: // demogorgon
				return 4;
			case AnimCode.TWO_PIECE: // ankheg
				return 2;
			case PSTCode.GHOST: // special pst anims
				if (isStar(av.Prefixes[1])) return 1;
				if (isStar(av.Prefixes[2])) return 2;
				if (isStar(av.Prefixes[3])) return 3;
				return 4;
			default:
				return 1;
		}
	}

	/** GetTotalPartCount (CharAnimations.cpp:360–378). */
	getTotalPartCount() {
		if (this.AvatarsRowNum === NO_ROW) return -1;
		switch (this.AvatarTable[this.AvatarsRowNum].AnimationType) {
			case AnimCode.FOUR_FILES:
			case AnimCode.FOUR_FILES_2:
				return this.getActorPartCount() + 1; // only weapon
			case AnimCode.CODE_MIRROR:
			case AnimCode.TWENTYTWO:
				return this.getActorPartCount() + 3; // equipment
			case AnimCode.TWO_FILES_3:
			case AnimCode.TWO_FILES_3B:
				return this.getActorPartCount() + 1; // only weapon (WEAPONART-1)
			default:
				return this.getActorPartCount();
		}
	}

	/**
	 * Port deviation (rule 25; WEAPONART-1): the creatures of Icewind Dale hold their weapons in pictures of their own, named
	 * by the first letter of the weapon's code: MSKA, S for a sword, SD for the pose (IESDP, ini_anim E000; NearInfinity:
	 * src/org/infinity/resource/cre/decoder/MonsterIcewindDecoder.java). Upstream marks such rows with a + and never
	 * reads it, so skeletons and barbarians fought with empty hands.
	 * @returns {boolean} the weapon's picture is one of the creature and keeps its own colors
	 */
	hasWeaponArt() {
		const type = this.getAnimType();
		return type === AnimCode.TWO_FILES_3 || type === AnimCode.TWO_FILES_3B;
	}

	/** SetColors (CharAnimations.cpp:502–513). */
	setColors(arg) {
		this.Colors = arg;
		for (const pt of [
			PaletteType.MAIN,
			PaletteType.MAIN_2,
			PaletteType.MAIN_3,
			PaletteType.MAIN_4,
			PaletteType.MAIN_5,
			PaletteType.WEAPON,
			PaletteType.OFFHAND,
			PaletteType.HELMET,
		]) {
			this.setupColors(pt);
		}
	}

	/** MarkLocationChanged (upstream ce1d9b8b5): every palette coloured by this location. */
	markLocationChanged(location) {
		for (let type = 0; type < PaletteType.MAX; type++) {
			if (colorLocation(type) === location) this.change[type] = true;
		}
	}

	/** CheckColorMod (CharAnimations.cpp:534–581) — expire finished color mods. */
	checkColorMod() {
		if (!this.GlobalColorMod.locked && this.GlobalColorMod.type !== RGBModifier.NONE) {
			this.GlobalColorMod.type = RGBModifier.NONE;
			this.GlobalColorMod.speed = 0;
			for (let i = 0; i < this.change.length; i++) this.change[i] = true;
		}
		for (let location = 0; location < PaletteType.MAX * 8; location++) {
			if (!this.ColorMods[location].phase && this.ColorMods[location].type !== RGBModifier.NONE) {
				this.ColorMods[location].type = RGBModifier.NONE;
				this.ColorMods[location].speed = 0;
				this.markLocationChanged(location >> 3);
			}
		}
		// set by sanctuary and stoneskin (override global colors).
		if (this.paletteLocked) {
			this.paletteLocked = false;
			this.change.fill(true);
		}
	}

	/** GetAnimation (CharAnimations.cpp:911–1006) — stance substitution + cycle
	 * sequencing. The animation resource loading is the host raster seam. */
	getAnimation(stance, orient) {
		if (stance >= MAX_ANIMS) {
			// CharAnimations.cpp:913–915 — upstream error() is FATAL + abort; JS throws
			error("CharAnimation", "Illegal stance ID");
		}
		let face = orient;
		this.stanceID = this.nextStanceID = stance;
		const animType = this.getAnimType();
		// alter stance if it is missing and a substitute is known.
		switch (animType) {
			case -1: // invalid animation
				return null;
			case PSTCode.STAND:
				this.stanceID = Stance.AWAKE;
				break;
			case PSTCode.GHOST:
				this.stanceID = Stance.AWAKE;
				face = Orient.S;
				break;
			case PSTCode.ANIMATION_3: // stc->std
				if (this.stanceID === Stance.READY) this.stanceID = Stance.AWAKE;
				break;
			case PSTCode.ANIMATION_2: // std->stc
				if (this.stanceID === Stance.AWAKE) this.stanceID = Stance.READY;
				break;
		}
		// set up the sequencing of animation cycles.
		this.autoSwitchOnEnd = false;
		switch (this.stanceID) {
			case Stance.SLEEP: // going to sleep
			case Stance.DIE: // going to die
				this.nextStanceID = Stance.TWITCH;
				this.autoSwitchOnEnd = true;
				break;
			case Stance.WALK:
			case Stance.RUN:
			case Stance.CAST: // looping
			case Stance.READY:
			case Stance.AWAKE:
			case Stance.TWITCH: // dead, sleeping
				break;
			case Stance.EMERGE:
			case Stance.GET_UP:
			case Stance.HEAD_TURN:
			case Stance.PST_START:
				this.nextStanceID = Stance.AWAKE;
				this.autoSwitchOnEnd = true;
				break;
			case Stance.DAMAGE:
			case Stance.CONJURE: // ending
			case Stance.SHOOT:
			case Stance.ATTACK:
			case Stance.ATTACK_JAB:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
				this.nextStanceID = Stance.READY;
				this.autoSwitchOnEnd = true;
				break;
			default:
				Log(LogLevel.MESSAGE, "CharAnimation", "Invalid Stance: {}", this.stanceID); // CharAnimations.cpp:980
				break;
		}
		// IE_ANI_RUN == IE_ANI_HIDE; limit to anim types where it matters.
		if (animType === AnimCode.TWO_PIECE && this.stanceID === Stance.HIDE) {
			this.nextStanceID = Stance.READY;
			this.autoSwitchOnEnd = true;
		}
		this.stanceID = this.maybeOverrideStance(this.stanceID);
		// pst (and some other) animations don't have separate animations for sleep/die
		let lastFrameOnly = false;
		if (
			stance === Stance.TWITCH &&
			(animType >= PSTCode.ANIMATION_1 || this.maybeOverrideStance(Stance.DIE) === this.stanceID)
		) {
			lastFrameOnly = true;
		}
		this.lastFrameOnly = lastFrameOnly;
		this.animOrient = face; // orientation the animation would load for

		// :999–1013 — cached parts for this stance/orientation
		const cached = this.Anims[this.stanceID][face];
		if (cached?.length) {
			const anim = cached[0];
			if (anim) this.maybeUpdateMainPalette(anim);
			this.previousStanceID = this.stanceID;
			if (lastFrameOnly && anim) anim.setFrame(anim.getFrameCount() - 1);
			return cached;
		}

		// :1015–1181 — load every part from its BAM
		const partCount = this.getTotalPartCount();
		const actorPartCount = this.getActorPartCount();
		if (partCount <= 0) return null;
		const newparts = new Array(partCount).fill(null);
		let equipment = {};
		for (let part = 0; part < partCount; part++) {
			// NewResRef is based on the prefix ResRef and various suffixes
			let newResRef = "";
			let cycle = 0;
			if (part < actorPartCount) {
				// character animation parts
				equipment = {};
				const r = this.getAnimResRef(this.stanceID, face, this.ResRefBase, 0, part, equipment);
				newResRef = r.dest;
				cycle = r.cycle;
				equipment = r.equipData ?? equipment;
			} else if (this.hasWeaponArt()) {
				if (!this.WeaponRef || this.armed) continue;
				const body = `${this.ResRefBase}${this.WeaponRef[0]}`;
				({ dest: newResRef, cycle } = this.getAnimResRef(this.stanceID, face, body, 0, 0, {}));
			} else {
				// equipment animation parts
				if (this.getSize() === 0) continue;
				let r = null;
				if (part === actorPartCount) {
					if (!this.WeaponRef || this.armed) continue;
					r = this.getEquipmentResRef(this.WeaponRef, false, newResRef, cycle, equipment); // weapon
				} else if (part === actorPartCount + 1) {
					if (!this.OffhandRef || this.armed) continue;
					if (this.WeaponType === WeaponType.WEAPON_2H) continue;
					// off-hand: a shield (1H) or the second weapon (2W)
					r = this.getEquipmentResRef(
						this.OffhandRef,
						this.WeaponType !== WeaponType.WEAPON_1H,
						newResRef,
						cycle,
						equipment,
					);
				} else if (part === actorPartCount + 2) {
					if (!this.HelmetRef || this.hooded) continue;
					r = this.getEquipmentResRef(this.HelmetRef, false, newResRef, cycle, equipment); // helmet
				}
				newResRef = r.dest;
				cycle = r.cycle;
			}

			const af = this.services.getFactoryResource?.(newResRef, SClassID.IE_BAM_CLASS_ID, true);
			if (!af) {
				// Port deviation (rule 25; POSEART-1): upstream draws nothing for a pose without art, and the creature
				// blinked out as it struck. It makes its plain attack instead, as type 16 does for spells (:2660–2667).
				if (part === 0 && ATTACK_STANDS_IN.has(this.stanceID)) {
					this.services.log?.("debug", `${newResRef} is missing: the plain attack stands in`);
					this.AvatarTable[this.AvatarsRowNum].StanceOverride[stance] = Stance.ATTACK;
					return this.getAnimation(stance, orient);
				}
				if (part < actorPartCount) {
					this.services.log?.(
						"error",
						`Couldn't create animationfactory: ${newResRef} (0x${this.getAnimationID().toString(16)})`,
					);
					return null;
				}
				continue; // not fatal if animation for equipment is missing
			}
			const newanim = af.getCycle(cycle);
			if (!newanim) {
				if (part < actorPartCount) {
					this.services.log?.("error", `Couldn't load animation: ${newResRef}, cycle ${cycle}`);
					return null;
				}
				continue; // not fatal if animation for equipment is missing
			}

			// :1084–1121 — the first load of a part type copies its BAM palette and sets up colours
			if (part < actorPartCount) {
				let ptype = PaletteType.MAIN;
				// these animations use several palettes
				if (animType === AnimCode.NINE_FRAMES) ptype = ninePalette(this.stanceID);
				if (!this.PartPalettes[ptype]) {
					const palette = newanim.getFrame(0)?.getPalette?.();
					if (palette) this.PartPalettes[ptype] = palette.copy();
					this.setupColors(ptype);
				} else if (ptype === PaletteType.MAIN) {
					this.maybeUpdateMainPalette(newanim);
				}
			} else {
				const ptype =
					part === actorPartCount
						? PaletteType.WEAPON
						: part === actorPartCount + 1
							? PaletteType.OFFHAND
							: PaletteType.HELMET;
				if (!this.PartPalettes[ptype]) {
					this.PartPalettes[ptype] = newanim.getFrame(0)?.getPalette?.()?.copy?.() ?? null;
					this.setupColors(ptype);
				}
			}

			// the animation is affected by game flags
			newanim.gameAnimation = true;
			newanim.setFrame(lastFrameOnly ? newanim.getFrameCount() - 1 : 0);

			// :1131–1153 — the sequencing of animation cycles
			switch (this.stanceID) {
				case Stance.DAMAGE:
				case Stance.SLEEP:
				case Stance.TWITCH:
				case Stance.DIE:
				case Stance.PST_START:
				case Stance.HEAD_TURN:
				case Stance.CONJURE:
				case Stance.SHOOT:
				case Stance.ATTACK:
				case Stance.ATTACK_JAB:
				case Stance.ATTACK_SLASH:
				case Stance.ATTACK_BACKSLASH:
					newanim.flags |= AnimationFlags.Once;
					break;
				case Stance.EMERGE:
				case Stance.GET_UP:
					newanim.playReversed = true;
					newanim.flags |= AnimationFlags.Once;
					break;
				default:
					break;
			}
			// :1154–1173 — orientations above 8 are the mirrored west half
			switch (animType) {
				case AnimCode.NINE_FRAMES: // dragon animations
				case AnimCode.FOUR_FRAMES: // wyvern animations
				case AnimCode.FOUR_FRAMES_2:
				case AnimCode.BIRD:
				case AnimCode.CODE_MIRROR:
				case AnimCode.CODE_MIRROR_2: // 9 orientations
				case AnimCode.CODE_MIRROR_3:
				case PSTCode.ANIMATION_3: // no stc just std
				case PSTCode.ANIMATION_2: // no std just stc
				case PSTCode.ANIMATION_1:
				case AnimCode.FRAGMENT:
				case AnimCode.TWO_FILES_3C:
				case AnimCode.TWO_FILES_5:
					if (face > 8) newanim.mirrorAnimation(BlitFlags.MIRRORX);
					break;
				default:
					break;
			}
			newparts[part] = newanim;
			// make animarea of part 0 encompass the animarea of the other parts
			if (part > 0) newparts[0]?.addAnimArea(newanim);
		}

		// :1184–1248 — store the parts under every orientation they serve
		let o = face;
		const S = this.stanceID;
		const pair = () => {
			o = reduceToHalf(o);
			this.Anims[S][o] = newparts;
			this.Anims[S][nextOrientation(o)] = newparts;
		};
		switch (animType) {
			case AnimCode.NINE_FRAMES:
			case AnimCode.FOUR_FRAMES:
			case AnimCode.FOUR_FRAMES_2:
			case AnimCode.BIRD:
			case AnimCode.CODE_MIRROR:
			case AnimCode.SIX_FILES: // 16 anims some are stored elsewhere
			case AnimCode.ONE_FILE: // 16 orientations
			case AnimCode.TWO_FILES_5: // 9 orientations
			case AnimCode.CODE_MIRROR_2:
			case AnimCode.CODE_MIRROR_3:
			case PSTCode.GHOST:
				this.Anims[S][o] = newparts;
				break;
			case AnimCode.TWO_FILES:
			case AnimCode.TWENTYTWO:
			case AnimCode.TWO_FILES_2:
			case AnimCode.TWO_FILES_3:
			case AnimCode.TWO_FILES_3B:
			case AnimCode.TWO_FILES_3C:
			case AnimCode.FOUR_FILES:
			case AnimCode.FOUR_FILES_2:
			case AnimCode.SIX_FILES_2:
			case AnimCode.TWO_PIECE:
			case AnimCode.FRAGMENT:
			case PSTCode.STAND:
				pair();
				break;
			case AnimCode.FOUR_FILES_3:
				// only 8 orientations for WALK
				if (S === Stance.WALK) pair();
				else this.Anims[S][o] = newparts;
				break;
			case AnimCode.TWO_FILES_4:
				for (const row of this.Anims) row.fill(newparts);
				break;
			case PSTCode.ANIMATION_3: // no stc just std
			case PSTCode.ANIMATION_2: // no std just stc
			case PSTCode.ANIMATION_1:
				if (S === Stance.WALK || S === Stance.RUN || S === Stance.PST_START)
					this.Anims[S][o] = newparts;
				else pair();
				break;
			default:
				error("CharAnimations", "Unknown animation type");
		}
		this.previousStanceID = this.stanceID;
		return this.Anims[S][o];
	}

	/**
	 * Port deviation (rule 25; HALFPALETTE-1): the frames of golems, djinn and others come in two halves, G1 and
	 * G2, with their colors in a different order, so the game has a palette for each (`palette1` and `palette2`
	 * of its animation INI). Upstream takes the first for all (CharAnimations.cpp:628–636), and a golem that
	 * strikes, in G2, is a rainbow. Its name for them also misses the ice golem (MFIS) and the burning one (G3).
	 * @returns {string | null} null when one palette is for all
	 */
	halfPalette(base, pal2) {
		const second =
			this.getAnimType() === AnimCode.CODE_MIRROR_2 &&
			/^g2/i.test(this.addVHR2Suffix("", this.stanceID, 0, 0).dest);
		if (/^MFI[EGS]$/i.test(base)) {
			if (/^G3$/i.test(pal2)) return `${base}${second ? "G3B" : "G31"}`;
			const last = `${base}G2B`;
			return second && this.services.getPalette?.(last) ? last : `${base}${pal2}B`;
		}
		const last = `${base}_${pal2[0]}2`;
		return second && pal2[1] === "1" && this.services.getPalette?.(last) ? last : null;
	}

	/**
	 * SetupColors (CharAnimations.cpp:582–682): recolour one part palette — PST colour
	 * slots, a named palette (avatars PALETTE column, e.g. MBER_BL), or the paperdoll
	 * gradients from the actor's colours — then apply the RGB colour mods.
	 */
	setupColors(type) {
		const pal = this.PartPalettes[type];
		if (!pal || !this.Colors) return;
		if (type === PaletteType.WEAPON && this.hasWeaponArt()) return; // its own colors (WEAPONART-1)
		const paletteType = this.getPaletteType();
		if (this.getAnimType() >= PSTCode.ANIMATION_1) {
			if (type !== PaletteType.MAIN) return; // only do main palette
			// Colors[6] is the COLORCOUNT stat in PST: the customisable slots, 32 colours
			// each, from the end of the palette backwards (no more than 6)
			// Port extension: PST:EE's creatures have no COLORCOUNT; its animation INI has it.
			const slots = this.services.getColorSlots?.(this.getAnimationID()) ?? this.Colors[6];
			const colorcount = Math.min(slots, 6);
			const size = 32;
			let dest = 256 - colorcount * size;
			for (let i = 0; i < colorcount; i++) {
				const pal32 = this.services.getPalette32?.(this.Colors[i] & 0xff);
				if (pal32) this.PartPalettes[PaletteType.MAIN].copyColors(dest, pal32.slice(0, size));
				dest += size;
			}
		} else if (type <= PaletteType.MAIN_5 && paletteType !== "0" && paletteType !== "") {
			// special palettes like MBER_BL (black bear)
			if (paletteType !== "1") {
				let ref;
				const base = this.ResRefBase.slice(0, 4);
				const pal2 = paletteType.slice(0, 2);
				if (this.getAnimType() === AnimCode.NINE_FRAMES) {
					ref = `${base}_${pal2}${String.fromCharCode(49 + type)}`;
				} else {
					ref = this.halfPalette(base, pal2) ?? `${base}_${pal2}`;
				}
				this.PaletteResRef[type] = ref;
				const tmppal = this.services.getPalette?.(ref);
				if (tmppal) this.PartPalettes[type] = tmppal;
				else this.PaletteResRef[type] = "";
			}
		} else {
			const getPalette16 = this.services.getPalette16;
			if (getPalette16) {
				const location = colorLocation(type);
				const locked =
					this.paletteLocked && this.lockedColors && (location === 0 || this.lockEquipment);
				const colors = setupPaperdollColours(
					locked ? this.lockedColors : this.Colors,
					locked ? 0 : location,
					(i) => getPalette16(i)?.colors ?? [],
				);
				pal.copyColors(colors.colorData());
			}
		}

		// handle color mods
		let needMod = this.GlobalColorMod.type !== RGBModifier.NONE;
		if (!needMod) {
			for (let i = 0; i < PaletteType.MAX; i++) {
				if (this.ColorMods[i + 8 * colorLocation(type)].type !== RGBModifier.NONE) {
					needMod = true;
					break;
				}
			}
		}
		if (needMod) {
			this.ModPartPalettes[type] =
				this.GlobalColorMod.type !== RGBModifier.NONE
					? setupGlobalRGBModification(this.PartPalettes[type], this.GlobalColorMod)
					: setupRGBModification(this.PartPalettes[type], this.ColorMods, type);
		} else {
			this.ModPartPalettes[type] = null;
		}
	}

	/** DropAnims (CharAnimations.cpp:743–746) — we have to drop them when the armour level changes. */
	dropAnims() {
		this.Anims = newAnimTable();
	}

	/** AddFF2Suffix (CharAnimations.cpp:1845–1905) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addFF2Suffix(dest, stance, cycle, orient, part) {
		let c = SixteenToNine[orient];
		let d = dest;
		switch (stance) {
			case Stance.HEAD_TURN:
				d += "g101";
				break;
			case Stance.READY:
			case Stance.AWAKE:
				d += "g102";
				c += 9;
				break;
			case Stance.WALK:
				d += "g101";
				break;
			case Stance.CAST:
			case Stance.CONJURE:
				d += "g205";
				c += 45;
				break;
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
				d += "g206";
				c += 54;
				break;
			case Stance.ATTACK_BACKSLASH:
				d += "g202";
				break;
			case Stance.ATTACK_JAB:
				d += "g203";
				c += 18;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.EMERGE:
				d += "g104";
				c += 36;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
			case Stance.DAMAGE:
				d += "g103";
				c += 27;
				break;
			default:
				error("CharAnimation", `Four frames 2 Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		// change the placeholder 0 to a part number
		const idx = d.length - 2;
		d = d.slice(0, idx) + String.fromCharCode(part + 49) + d.slice(idx + 1);
		return { dest: d, cycle: c };
	}

	/** AddFFSuffix (CharAnimations.cpp:1781–1843) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addFFSuffix(dest, stance, cycle, orient, part) {
		let c = SixteenToNine[orient];
		let d = dest;
		switch (stance) {
			case Stance.WALK:
				d += "g1";
				break;
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.SHOOT:
				d += "g3";
				break;
			case Stance.ATTACK_BACKSLASH:
				d += "g3";
				c += 16;
				break;
			case Stance.ATTACK_JAB:
			case Stance.CAST:
			case Stance.CONJURE:
				d += "g3";
				c += 32;
				break;
			case Stance.HEAD_TURN: // could be wrong
			case Stance.HIDE: // could be wrong
			case Stance.AWAKE:
				d += "g2";
				break;
			case Stance.READY:
				d += "g2";
				c += 16;
				break;
			case Stance.DAMAGE:
				d += "g2";
				c += 32;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
				d += "g2";
				c += 48;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				d += "g2";
				c += 64;
				break;
			default:
				error("CharAnimation", `Four frames Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		d += String.fromCharCode(part + 49); // '1'
		return { dest: d, cycle: c };
	}

	/** AddHLSuffix (CharAnimations.cpp:2807–2866) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addHLSuffix(dest, stance, cycle, orient) {
		// even orientations in 'h', odd in 'l'; WALK (fewer orientations) is first in h,
		// so all other stances in that file are offset by those cycles
		let offset = ((orient % 2) ^ 1) * 8;
		const h = Math.floor(orient / 2);
		let c = cycle;
		switch (stance) {
			case Stance.WALK: // only 8 orientations instead of the usual 16
				c = h;
				offset = 1;
				break;
			case Stance.HEAD_TURN:
				c = offset + h;
				break;
			case Stance.AWAKE:
			case Stance.READY:
			// the following are not available
			case Stance.CAST:
			case Stance.CONJURE:
			case Stance.HIDE:
			case Stance.SHOOT:
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
			case Stance.ATTACK_JAB:
				c = 8 + offset + h;
				break;
			case Stance.DAMAGE:
				c = 16 + offset + h;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.EMERGE:
				c = 24 + offset + h;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				c = 32 + offset + h;
				break;
			default:
				error("CharAnimation", `HL Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		let d = dest + (offset ? "hg1" : "lg1");
		if (orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddLR2Suffix (CharAnimations.cpp:2107–2154) — verified, unit-tested (charanimations-lrsuffix.test.js, r1859-charanimations-refs-and-lr2.test.js). Returns {dest, cycle}. */
	addLR2Suffix(dest, stance, cycle, orient) {
		const o = Math.floor(orient / 2);
		let c = cycle;
		let d = dest;
		switch (stance) {
			case Stance.READY:
			case Stance.CAST: // looping
			case Stance.CONJURE: // ending
			case Stance.HIDE:
			case Stance.WALK:
			case Stance.AWAKE:
				c = o;
				break;
			case Stance.SHOOT:
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
			case Stance.ATTACK_JAB:
			case Stance.HEAD_TURN:
				c = 8 + o;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
				c = 24 + o;
				break;
			case Stance.DAMAGE:
				c = 16 + o;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				c = 32 + o;
				break;
			default:
				error("CharAnimation", `LR2 Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		d += o >= 4 ? "g1e" : "g1";
		return { dest: d, cycle: c };
	}

	/** AddLR3Suffix (CharAnimations.cpp:2592–2655) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addLR3Suffix(dest, stance, cycle, orient) {
		const h = Math.floor(orient / 2);
		let c = cycle;
		let d = dest;
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_BACKSLASH:
				d += "g2";
				c = h;
				break;
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_JAB: // no third attack animation
				d += "g2";
				c = 8 + h;
				break;
			case Stance.CAST:
			case Stance.CONJURE:
			case Stance.SHOOT:
				d += "g3";
				c = h;
				break;
			case Stance.WALK:
				d += "g1";
				c = 16 + h;
				break;
			case Stance.READY:
				d += "g1";
				c = 8 + h;
				break;
			case Stance.HEAD_TURN: // could be wrong
			case Stance.AWAKE:
			case Stance.HIDE:
				d += "g1";
				c = h;
				break;
			case Stance.DAMAGE:
				d += "g3";
				c = 8 + h;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
			case Stance.SLEEP:
				d += "g3";
				c = 16 + h;
				break;
			case Stance.TWITCH:
				d += "g3";
				c = 24 + h;
				break;
			default:
				error("CharAnimation", `LR3 Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddLRSuffix (CharAnimations.cpp:2507–2574) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle, equipData}. */
	addLRSuffix(dest, stance, cycle, orient, equipData) {
		const h = Math.floor(orient / 2);
		let c = cycle;
		let d = dest;
		const ed = equipData ?? {};
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_BACKSLASH:
				d += "g2";
				ed.Suffix = "g2";
				c = h;
				break;
			case Stance.ATTACK_SLASH:
			case Stance.CAST:
			case Stance.CONJURE:
				d += "g2";
				ed.Suffix = "g2";
				c = 8 + h;
				break;
			case Stance.ATTACK_JAB:
			case Stance.SHOOT:
				d += "g2";
				ed.Suffix = "g2";
				c = 16 + h;
				break;
			case Stance.WALK:
			case Stance.HIDE: // unknown, just a guess
				d += "g1";
				ed.Suffix = "g1";
				c = h;
				break;
			case Stance.AWAKE:
				d += "g1";
				ed.Suffix = "g1";
				c = 8 + h;
				break;
			case Stance.READY:
			case Stance.HEAD_TURN: // could be wrong
				d += "g1";
				ed.Suffix = "g1";
				c = 16 + h;
				break;
			case Stance.DAMAGE:
				d += "g1";
				ed.Suffix = "g1";
				c = 24 + h;
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
			case Stance.DIE:
				d += "g1";
				ed.Suffix = "g1";
				c = 32 + h;
				break;
			case Stance.TWITCH:
			case Stance.SLEEP:
				d += "g1";
				ed.Suffix = "g1";
				c = 40 + h;
				break;
			default:
				error("CharAnimation", `LR Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (orient > 9) {
			d += "e";
			ed.Suffix = `${ed.Suffix ?? ""}e`;
		}
		ed.Cycle = c;
		return { dest: d, cycle: c, equipData: ed };
	}

	/** AddLRSuffix2 (CharAnimations.cpp:2384–2447) — verified, unit-tested (r1858-charanimations-suffix2.test.js). Returns {dest, cycle, equipData}. */
	addLRSuffix2(dest, stance, cycle, orient, equipData) {
		const h = Math.floor(orient / 2);
		let c = cycle;
		let d = dest;
		const ed = equipData ?? {};
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_BACKSLASH:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_JAB:
				d += "g2";
				ed.Suffix = "g2";
				c = h;
				break;
			case Stance.CAST:
			case Stance.CONJURE:
			case Stance.SHOOT:
				d += "g2";
				ed.Suffix = "g2";
				c = 8 + h;
				break;
			case Stance.WALK:
				d += "g1";
				ed.Suffix = "g1";
				c = h;
				break;
			case Stance.READY:
				d += "g1";
				ed.Suffix = "g1";
				c = 8 + h;
				break;
			case Stance.HEAD_TURN: // could be wrong
			case Stance.AWAKE:
				d += "g1";
				ed.Suffix = "g1";
				c = 16 + h;
				break;
			case Stance.DAMAGE:
				d += "g1";
				ed.Suffix = "g1";
				c = 24 + h;
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
			case Stance.DIE:
				d += "g1";
				ed.Suffix = "g1";
				c = 32 + h;
				break;
			case Stance.SLEEP:
			case Stance.HIDE:
			case Stance.TWITCH:
				d += "g1";
				ed.Suffix = "g1";
				c = 40 + h;
				break;
			default:
				error("CharAnimation", `LRSuffix2 Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (orient > 9) {
			d += "e";
			ed.Suffix = `${ed.Suffix ?? ""}e`;
		}
		ed.Cycle = c;
		return { dest: d, cycle: c, equipData: ed };
	}

	/** AddMHRSuffix (CharAnimations.cpp:2156–2269) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle, equipData}. */
	addMHRSuffix(dest, stance, cycle, orient, equipData) {
		const SlashPrefix = ["a1", "a2", "a7"];
		const BackPrefix = ["a3", "a4", "a8"];
		const JabPrefix = ["a5", "a6", "a9"];
		const RangedPrefixOld = ["sa", "sx", "a1"];
		const o = Math.floor(orient / 2);
		let c = cycle;
		let d = dest;
		const ed = equipData ?? {};
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
				d += SlashPrefix[this.WeaponType];
				ed.Suffix = SlashPrefix[this.WeaponType];
				c = o;
				break;
			case Stance.ATTACK_BACKSLASH:
				d += BackPrefix[this.WeaponType];
				ed.Suffix = BackPrefix[this.WeaponType];
				c = o;
				break;
			case Stance.ATTACK_JAB:
				d += JabPrefix[this.WeaponType];
				ed.Suffix = JabPrefix[this.WeaponType];
				c = o;
				break;
			case Stance.READY:
				d += "g1";
				ed.Suffix = "g1";
				c = this.WeaponType === WeaponType.WEAPON_2W ? 24 + o : 8 + o;
				break;
			case Stance.CAST: // looping
				d += "ca";
				ed.Suffix = "ca";
				c = o;
				break;
			case Stance.CONJURE: // ending
				d += "ca";
				ed.Suffix = "ca";
				c = 8 + o;
				break;
			case Stance.DAMAGE:
				d += "g1";
				ed.Suffix = "g1";
				c = 40 + o;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.PST_START:
			case Stance.EMERGE:
				d += "g1";
				ed.Suffix = "g1";
				c = 48 + o;
				break;
			case Stance.HEAD_TURN:
				d += "g1";
				ed.Suffix = "g1";
				c = 32 + o;
				break;
			case Stance.HIDE: // maybe only a transparency effect
				break;
			case Stance.AWAKE:
				d += "g1";
				ed.Suffix = "g1";
				c = 16 + o;
				break;
			case Stance.SHOOT: // depends on the ranged weapon equipped
				d += RangedPrefixOld[this.RangedType];
				ed.Suffix = RangedPrefixOld[this.RangedType];
				c = o;
				break;
			case Stance.SLEEP:
				d += "g1";
				ed.Suffix = "g1";
				c = 64 + o;
				break;
			case Stance.TWITCH:
				d += "g1";
				ed.Suffix = "g1";
				c = 56 + o;
				break;
			case Stance.WALK:
				d += "g1";
				ed.Suffix = "g1";
				c = o;
				break;
			default:
				error("CharAnimation", `MHR Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (o >= 5) {
			d += "e";
			ed.Suffix = `${ed.Suffix ?? ""}e`;
		}
		ed.Cycle = c;
		return { dest: d, cycle: c, equipData: ed };
	}

	/** AddMMR2Suffix (CharAnimations.cpp:2657–2728) — verified, unit-tested (r1858-charanimations-suffix2.test.js). Returns {dest, cycle}. */
	addMMR2Suffix(dest, stance, cycle, orient) {
		const h = Math.floor(orient / 2);
		let c = cycle;
		let d = dest;
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
			case Stance.ATTACK_JAB:
			case Stance.CONJURE:
			case Stance.CAST:
				d += "a1";
				c = h;
				break;
			case Stance.SHOOT:
				d += "a4";
				c = h;
				break;
			case Stance.AWAKE:
			case Stance.READY:
				d += "sd";
				c = h;
				break;
			case Stance.HEAD_TURN:
				d += "sc";
				c = h;
				break;
			case Stance.DAMAGE:
				d += "gh";
				c = h;
				break;
			case Stance.DIE:
				d += "de";
				c = h;
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
				d += "gu";
				c = h;
				break;
			case Stance.HIDE: // maybe only a transparency effect
				break;
			case Stance.SLEEP:
				d += "sl";
				c = h;
				break;
			case Stance.TWITCH:
				d += "tw";
				c = h;
				break;
			case Stance.WALK:
				d += "wk";
				c = h;
				break;
			default:
				error("CharAnimation", `MMR Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddMMRSuffix (CharAnimations.cpp:2730–2805) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addMMRSuffix(dest, stance, cycle, orient, mirror) {
		const c = mirror ? SixteenToFive[orient] : Math.floor(orient / 2);
		let d = dest;
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
				d += "a1";
				break;
			case Stance.SHOOT:
				d += "a4";
				break;
			case Stance.ATTACK_JAB:
				d += "a2";
				break;
			case Stance.AWAKE:
			case Stance.READY:
				d += "sd";
				break;
			case Stance.CONJURE:
				d += "ca";
				break;
			case Stance.CAST:
				d += "sp";
				break;
			case Stance.HEAD_TURN:
				d += "sc";
				break;
			case Stance.DAMAGE:
				d += "gh";
				break;
			case Stance.DIE:
				d += "de";
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
				d += "gu";
				break;
			case Stance.HIDE: // maybe only a transparency effect
				break;
			case Stance.SLEEP:
				d += "sl";
				break;
			case Stance.TWITCH:
				d += "tw";
				break;
			case Stance.WALK:
				d += "wk";
				break;
			default:
				error("CharAnimation", `MMR Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (!mirror && orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddNFSuffix (CharAnimations.cpp:1907–1918) — verified, unit-tested (r1674-wave10-lowbatch2.test.js). Returns {dest, cycle}. */
	addNFSuffix(dest, stance, cycle, orient, part) {
		// StancePrefix / CyclePrefix / CycleOffset: module tables (CharAnimations.cpp:495–497).
		let c = SixteenToNine[orient];
		let prefix = `${dest}${StancePrefix[stance]}${(part + 1) % 100}${CyclePrefix[stance]}${c}`;
		if (prefix.length > 8) prefix = prefix.slice(0, 8);
		const d = prefix.toLowerCase();
		c = (c + CycleOffset[stance]) & 0xff;
		return { dest: d, cycle: c };
	}

	/** AddPSTSuffix (CharAnimations.cpp:1547–1629) — verified, unit-tested (r1455-parity-log-gaps.test.js). Returns {dest, cycle}. */
	addPSTSuffix(dest, stance, cycle, orient) {
		const prefixes = ["sf2", "sf1"];
		const flip = this.services.randomFlip?.() ?? 0;
		let s = stance;
		if (s === Stance.RUN && !this.AvatarTable[this.AvatarsRowNum]?.RunScale) s = Stance.WALK;
		let c = cycle;
		let prefix;
		switch (s) {
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_JAB:
			case Stance.ATTACK_BACKSLASH:
				c = SixteenToFive[orient];
				prefix = "at1";
				break;
			case Stance.DAMAGE:
				c = SixteenToFive[orient];
				prefix = "hit";
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
				c = SixteenToFive[orient];
				prefix = "gup";
				break;
			case Stance.AWAKE:
				c = SixteenToFive[orient];
				prefix = "std";
				break;
			case Stance.READY:
				c = SixteenToFive[orient];
				prefix = "stc";
				break;
			case Stance.DIE:
			case Stance.SLEEP:
			case Stance.TWITCH:
				c = SixteenToFive[orient];
				prefix = "dfb";
				break;
			case Stance.RUN:
				c = SixteenToNine[orient];
				prefix = "run";
				break;
			case Stance.WALK:
				c = SixteenToNine[orient];
				prefix = "wlk";
				break;
			case Stance.CAST:
				c = SixteenToFive[orient];
				prefix = "sp1";
				break;
			case Stance.CONJURE:
				c = SixteenToFive[orient];
				prefix = "sp2";
				break;
			case Stance.HEAD_TURN: {
				c = SixteenToFive[orient];
				for (let i = flip; i < 2 + flip; i++) {
					const d = `${this.ResRefBase[0]}${prefixes[i % 2]}${this.ResRefBase.slice(1)}`;
					if (this.services.exists?.(d, SClassID.IE_BAM_CLASS_ID, true)) {
						return { dest: d, cycle: c };
					}
				}
				// nothing was found, try with READY
				const ns = this.maybeOverrideStance(Stance.READY);
				return this.addPSTSuffix(dest, ns, c, orient);
			}
			case Stance.PST_START:
				c = 0;
				prefix = "ms1";
				break;
			default: // just in case
				c = SixteenToFive[orient];
				prefix = "stc";
				Log(LogLevel.DEBUG, "CharAnimation", "Unhandled pst stance: {}", s); // CharAnimations.cpp:1625
				break;
		}
		const d = `${this.ResRefBase[0]}${prefix}${this.ResRefBase.slice(1)}`;
		return { dest: d, cycle: c };
	}

	/** AddSixSuffix (CharAnimations.cpp:2041–2105) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addSixSuffix(dest, stance, cycle, orient) {
		let c = cycle;
		let d = dest;
		switch (stance) {
			case Stance.WALK:
				d += "g1";
				c = orient;
				break;
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
			case Stance.SHOOT: // Port deviation (rule 25; POSEART-1): upstream refuses it; such a figure has no pose of its own to shoot
				d += "g3";
				c = orient;
				break;
			case Stance.ATTACK_BACKSLASH:
				d += "g3";
				c = 16 + orient;
				break;
			case Stance.ATTACK_JAB:
				d += "g3";
				c = 32 + orient;
				break;
			case Stance.HEAD_TURN: // could be wrong
			case Stance.AWAKE:
			case Stance.CAST: // could be wrong
			case Stance.CONJURE:
				d += "g2";
				c = orient;
				break;
			case Stance.READY:
			case Stance.HIDE: // could be wrong
				d += "g2";
				c = 16 + orient;
				break;
			case Stance.DAMAGE:
				d += "g2";
				c = 32 + orient;
				break;
			case Stance.DIE:
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
				d += "g2";
				c = 48 + orient;
				break;
			case Stance.TWITCH:
			case Stance.SLEEP:
				d += "g2";
				c = 64 + orient;
				break;
			default:
				error("CharAnimation", `Six Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddTwoFileSuffix (CharAnimations.cpp:2284–2315) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addTwoFileSuffix(dest, stance, cycle, orient) {
		const h = Math.floor(orient / 2);
		let c;
		switch (stance) {
			case Stance.HEAD_TURN:
				c = 16 + h;
				break;
			case Stance.DAMAGE:
				c = 24 + h;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				c = 40 + h;
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.DIE:
			case Stance.PST_START:
				c = 32 + h;
				break;
			case Stance.WALK:
				c = h;
				break;
			default:
				c = 8 + h;
				break;
		}
		let d = `${dest}g1`;
		if (orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddTwoFiles5Suffix (CharAnimations.cpp:2317–2382) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addTwoFiles5Suffix(dest, stance, cycle, orient) {
		let c = SixteenToNine[orient];
		let d = dest;
		switch (stance) {
			case Stance.WALK:
				d += "g1";
				break;
			case Stance.READY:
				c += 9;
				d += "g1";
				break;
			case Stance.DAMAGE:
				c += 27;
				d += "g1";
				break;
			case Stance.DIE:
				c += 36;
				d += "g1";
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				c += 45;
				d += "g1";
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
				c += 63;
				d += "g1";
				break;
			case Stance.ATTACK:
				d += "g2";
				break;
			case Stance.SHOOT:
				c += 9;
				d += "g2";
				break;
			case Stance.ATTACK_BACKSLASH:
				c += 27;
				d += "g2";
				break;
			case Stance.ATTACK_JAB:
				c += 36;
				d += "g2";
				break;
			case Stance.CONJURE:
				c += 45;
				d += "g2";
				break;
			case Stance.ATTACK_SLASH:
			case Stance.CAST:
				c += 54;
				d += "g2";
				break;
			default: // HEAD_TURN and anything else
				c += 18;
				d += "g1";
				break;
		}
		return { dest: d, cycle: c };
	}

	/** AddTwoPieceSuffix (CharAnimations.cpp:2449–2505) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addTwoPieceSuffix(dest, stance, cycle, orient, part) {
		let d = dest;
		if (part === 1) d += "d";
		const h = Math.floor(orient / 2);
		let c = cycle;
		switch (stance) {
			case Stance.DIE:
				d += "g1";
				c = 8 + h;
				break;
			case Stance.TWITCH:
			case Stance.SLEEP:
				d += "g1";
				c = 16 + h;
				break;
			case Stance.READY:
			case Stance.HEAD_TURN:
			case Stance.AWAKE:
			case Stance.DAMAGE:
				d += "g1";
				c = 24 + h;
				break;
			case Stance.WALK: // more like AWAKE/READY when underground
				d += "g2";
				c = h;
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
				d += "g2";
				c = 8 + h;
				break;
			case Stance.HIDE:
				d += "g2";
				c = 16 + h;
				break;
			case Stance.ATTACK:
			case Stance.ATTACK_BACKSLASH:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_JAB:
				d += "g3";
				c = h;
				break;
			case Stance.CAST:
			case Stance.CONJURE:
			case Stance.SHOOT:
				d += "g3";
				c = 8 + h;
				break;
			default:
				error("CharAnimation", `Two-piece Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		if (orient > 9) d += "e";
		return { dest: d, cycle: c };
	}

	/** AddVHR2Suffix (CharAnimations.cpp:1631–1707) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addVHR2Suffix(dest, stance, cycle, orient) {
		let c = SixteenToNine[orient];
		let d = dest;
		switch (stance) {
			case Stance.ATTACK: // temporarily
			case Stance.ATTACK_BACKSLASH:
				d += "g21";
				c += 9;
				break;
			case Stance.ATTACK_SLASH:
				d += "g2";
				break;
			case Stance.ATTACK_JAB:
				d += "g22";
				c += 18;
				break;
			case Stance.CAST: // looping
				d += "g25";
				c += 45;
				break;
			case Stance.CONJURE: // ending
				d += "g26";
				c += 54;
				break;
			case Stance.SHOOT:
				d += "g24";
				c += 27;
				break;
			case Stance.HEAD_TURN:
			case Stance.AWAKE:
				d += "g12";
				c += 18;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				d += "g15";
				c += 45;
				break;
			case Stance.DIE:
			case Stance.EMERGE:
			case Stance.GET_UP:
			case Stance.PST_START:
				d += "g14";
				c += 36;
				break;
			case Stance.DAMAGE:
				d += "g13";
				c += 27;
				break;
			case Stance.READY:
				d += "g1";
				c += 9;
				break;
			case Stance.WALK:
				d += "g11";
				break;
			case Stance.HIDE:
				d += "g22";
				break;
			default:
				error("CharAnimation", `VHR2 Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		return { dest: d, cycle: c };
	}

	/** AddVHR3Suffix (CharAnimations.cpp:1709–1779) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	addVHR3Suffix(dest, stance, cycle, orient) {
		let c = SixteenToNine[orient];
		let d = dest;
		switch (stance) {
			case Stance.ATTACK: // temporarily
			case Stance.ATTACK_BACKSLASH:
				d += "g21";
				c += 9;
				break;
			case Stance.ATTACK_SLASH:
				d += "g2";
				break;
			case Stance.ATTACK_JAB:
			case Stance.CONJURE: // ending
				d += "g22";
				c += 18;
				break;
			case Stance.CAST: // looping
				d += "g22";
				c += 27;
				break;
			case Stance.SHOOT:
				d += "g23";
				c += 27;
				break;
			case Stance.HEAD_TURN:
			case Stance.AWAKE:
			case Stance.HIDE:
				d += "g12";
				c += 18;
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				d += "g15";
				c += 45;
				break;
			case Stance.DIE:
			case Stance.EMERGE:
			case Stance.GET_UP:
			case Stance.PST_START:
				d += "g14";
				c += 36;
				break;
			case Stance.DAMAGE:
				d += "g13";
				c += 27;
				break;
			case Stance.READY:
				d += "g1";
				c += 9;
				break;
			case Stance.WALK:
				d += "g11";
				break;
			default:
				error("CharAnimation", `VHR3 Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		return { dest: d, cycle: c };
	}

	/** AddVHRSuffix (CharAnimations.cpp:1920–2026) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle, equipData}. */
	addVHRSuffix(dest, stance, cycle, orient, equipData) {
		const SlashPrefix = ["a1", "a2", "a7"];
		const BackPrefix = ["a3", "a4", "a8"];
		const JabPrefix = ["a5", "a6", "a9"];
		const RangedPrefix = ["sa", "sx", "ss"];
		let c = SixteenToNine[orient];
		let d = dest;
		const ed = equipData ?? {};
		switch (stance) {
			case Stance.ATTACK:
			case Stance.ATTACK_SLASH:
				d += SlashPrefix[this.WeaponType];
				ed.Suffix = SlashPrefix[this.WeaponType];
				break;
			case Stance.ATTACK_BACKSLASH:
				d += BackPrefix[this.WeaponType];
				ed.Suffix = BackPrefix[this.WeaponType];
				break;
			case Stance.ATTACK_JAB:
				d += JabPrefix[this.WeaponType];
				ed.Suffix = JabPrefix[this.WeaponType];
				break;
			case Stance.AWAKE:
				d += "g17";
				ed.Suffix = "g1";
				c += 63;
				break;
			case Stance.CAST: // looping
				d += "ca";
				ed.Suffix = "ca";
				break;
			case Stance.CONJURE: // ending
				d += "ca";
				ed.Suffix = "ca";
				c += 9;
				break;
			case Stance.DAMAGE:
				d += "g14";
				ed.Suffix = "g1";
				c += 36;
				break;
			case Stance.DIE:
				d += "g15";
				ed.Suffix = "g1";
				c += 45;
				break;
			case Stance.GET_UP:
			case Stance.EMERGE:
			case Stance.PST_START:
				d += "g19";
				ed.Suffix = "g1";
				c += 81;
				break;
			case Stance.HEAD_TURN:
				if (this.services.randomFlip?.()) {
					d += "g12";
					c += 18;
				} else {
					d += "g18";
					c += 72;
				}
				ed.Suffix = "g1";
				break;
			case Stance.HIDE: // maybe only a transparency effect
				break;
			case Stance.READY:
				if (this.WeaponType === WeaponType.WEAPON_2H) {
					d += "g13";
					c += 27;
				} else {
					d += "g1";
					c += 9;
				}
				ed.Suffix = "g1";
				break;
			case Stance.SHOOT: // depends on the ranged weapon equipped
				d += RangedPrefix[this.RangedType];
				ed.Suffix = RangedPrefix[this.RangedType];
				break;
			case Stance.SLEEP:
			case Stance.TWITCH:
				d += "g16";
				ed.Suffix = "g1";
				c += 54;
				break;
			case Stance.WALK:
				d += "g11";
				ed.Suffix = "g1";
				break;
			default:
				error("CharAnimation", `VHR Animation: unhandled stance: ${dest} ${stance}`); // upstream error() — was silent (r1332)
		}
		ed.Cycle = c;
		return { dest: d, cycle: c, equipData: ed };
	}

	// The CharAnimations constructor is ported as `constructor` above; the
	// round-650 generator emitted a `Class::Class` duplicate stub (removed r659).

	/** GetAnimResRef (CharAnimations.cpp:1347–1478) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle, equipData}. */
	getAnimResRef(stance, orient, newResRef, cycle, part, equipData) {
		let d = newResRef;
		let c = cycle;
		let ed = equipData ?? {};
		const one_file = [2, 1, 0, 0, 2, 3, 0, 1, 0, 4, 1, 0, 0, 0, 3, 1, 4, 4, 4];
		const dispatch = (r) => {
			d = r.dest;
			c = r.cycle;
			if (r.equipData) ed = r.equipData;
		};
		switch (this.getAnimType()) {
			case AnimCode.FOUR_FRAMES:
				dispatch(this.addFFSuffix(d, stance, c, orient, part));
				break;
			case AnimCode.FOUR_FRAMES_2:
				dispatch(this.addFF2Suffix(d, stance, c, orient, part));
				break;
			case AnimCode.NINE_FRAMES:
				dispatch(this.addNFSuffix(d, stance, c, orient, part));
				break;
			case AnimCode.CODE_MIRROR:
				dispatch(this.addVHRSuffix(d, stance, c, orient, ed));
				break;
			case AnimCode.BIRD: // TODO: use 0-8 for gliding (single frame)
				c = 9 + SixteenToNine[orient];
				break;
			case AnimCode.FRAGMENT:
				if ((this.getAnimationID() & 0xf200) === 0x0200) {
					c = Math.floor((this.getAnimationID() - 0x200) / 0x10);
				} else if (this.getAnimationID() === 0x0100) {
					c = this.services.rand?.(0, 8) ?? 0;
				} else {
					c = SixteenToFive[orient];
				}
				break;
			case AnimCode.ONE_FILE:
				c = (one_file[stance] * 16 + orient) & 0xff;
				break;
			case AnimCode.SIX_FILES:
				dispatch(this.addSixSuffix(d, stance, c, orient));
				break;
			case AnimCode.TWENTYTWO: // 5+3 animations
				dispatch(this.addMHRSuffix(d, stance, c, orient, ed));
				break;
			case AnimCode.TWO_FILES_2: // 4+4 animations
				dispatch(this.addLR2Suffix(d, stance, c, orient));
				break;
			case AnimCode.TWO_FILES_3: // IWD style anims
				dispatch(this.addMMRSuffix(d, stance, c, orient, false));
				break;
			case AnimCode.TWO_FILES_3B: // IWD style anims
				dispatch(this.addMMR2Suffix(d, stance, c, orient));
				break;
			case AnimCode.TWO_FILES_3C: // IWD style anims
				dispatch(this.addMMRSuffix(d, stance, c, orient, true));
				break;
			case AnimCode.TWO_FILES_4:
				d += "g1";
				c = 0;
				break;
			case AnimCode.TWO_FILES_5:
				dispatch(this.addTwoFiles5Suffix(d, stance, c, orient));
				break;
			case AnimCode.TWO_FILES:
				dispatch(this.addTwoFileSuffix(d, stance, c, orient));
				break;
			case AnimCode.FOUR_FILES:
				dispatch(this.addLRSuffix(d, stance, c, orient, ed));
				break;
			case AnimCode.FOUR_FILES_2:
				dispatch(this.addLRSuffix2(d, stance, c, orient, ed));
				break;
			case AnimCode.FOUR_FILES_3:
				dispatch(this.addHLSuffix(d, stance, c, orient));
				break;
			case AnimCode.SIX_FILES_2: // MOGR (variant of FOUR_FILES)
				dispatch(this.addLR3Suffix(d, stance, c, orient));
				break;
			case AnimCode.TWO_PIECE: // MAKH
				dispatch(this.addTwoPieceSuffix(d, stance, c, orient, part));
				break;
			case AnimCode.CODE_MIRROR_2: // 9 orientations
				dispatch(this.addVHR2Suffix(d, stance, c, orient));
				break;
			case AnimCode.CODE_MIRROR_3: // like CODE_MIRROR_2 but fewer cycles in g26
				dispatch(this.addVHR3Suffix(d, stance, c, orient));
				break;
			case PSTCode.ANIMATION_1:
			case PSTCode.ANIMATION_2:
			case PSTCode.ANIMATION_3:
				dispatch(this.addPSTSuffix(d, stance, c, orient));
				break;
			case PSTCode.STAND:
				d = `${this.ResRefBase[0]}STD${this.ResRefBase[1]}${this.ResRefBase[2]}${this.ResRefBase[3]}${this.ResRefBase[4]}`;
				c = SixteenToFive[orient];
				break;
			case PSTCode.GHOST: // pst static animations
				c = 0;
				d = this.AvatarTable[this.AvatarsRowNum]?.Prefixes[part] ?? "";
				break;
			default:
				error("CharAnimations", `Unknown animation type in avatars.2da row: ${this.AvatarsRowNum}`); // upstream error() — was silent (r1332)
		}
		return { dest: d, cycle: c, equipData: ed };
	}

	/** GetAvatarStruct (CharAnimations.cpp:236–239) — verified, unit-tested (charanimations-lrsuffix.test.js). */
	getAvatarStruct(rowNum) {
		return this.services.getAvatarStruct?.(rowNum) ?? this.AvatarTable[rowNum] ?? null;
	}

	/** GetAvatarsCount (CharAnimations.cpp:231–234) — verified, unit-tested (charanimations-lrsuffix.test.js). */
	getAvatarsCount() {
		return this.services.getAvatarsCount?.() ?? this.AvatarTable.length;
	}

	/** GetEquipmentResRef (CharAnimations.cpp:1480–1510) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	getEquipmentResRef(equipRef, offhand, dest, cycle, equip) {
		switch (this.getAnimType()) {
			case AnimCode.FOUR_FILES:
			case AnimCode.FOUR_FILES_2:
				return this.getLREquipmentRef(dest, cycle, equipRef, offhand, equip);
			case AnimCode.CODE_MIRROR:
				return this.getVHREquipmentRef(dest, cycle, equipRef, offhand, equip);
			case AnimCode.TWENTYTWO:
				return this.getMHREquipmentRef(dest, cycle, equipRef, offhand, equip);
			default:
				error("CharAnimations", `Unsupported animation type for equipment animation.`); // upstream error() — was silent (r1332)
		}
	}

	/** GetLREquipmentRef (CharAnimations.cpp:2576–2590) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	getLREquipmentRef(dest, cycle, equipRef, offhand, equip) {
		const c = equip.Cycle;
		const d = `${this.ResRefBase}${equipRef}${equip.Suffix}`;
		return { dest: d, cycle: c };
	}

	/** GetMHREquipmentRef (CharAnimations.cpp:2271–2282) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	getMHREquipmentRef(dest, cycle, equipRef, offhand, equip) {
		const c = equip.Cycle;
		// no offhand stuff for bg1; use the bg2 equivalent
		const d = offhand
			? `wq${this.getSize()}${equipRef}o${equip.Suffix}`
			: `wp${this.getSize()}${equipRef}${equip.Suffix}`;
		return { dest: d, cycle: c };
	}

	/** GetPartPalette (CharAnimations.cpp:684–706) — verified, unit-tested (charanimations-lrsuffix.test.js). */
	getPartPalette(part) {
		const actorPartCount = this.getActorPartCount?.() ?? 0;
		let type = PaletteType.MAIN;
		const animType = this.getAnimType();
		if (animType === AnimCode.NINE_FRAMES) {
			// these animations use several palettes
			type = StancePrefix[this.stanceID].charCodeAt(0) - 49; // NINE_FRAMES_PALETTE
		} else if (animType === AnimCode.FOUR_FRAMES_2) {
			return null;
		} else if (animType === AnimCode.TWO_PIECE && part === 1) {
			// always use unmodified BAM palette for the supporting part
			return null;
		} else if (part === actorPartCount) {
			type = PaletteType.WEAPON;
		} else if (part === actorPartCount + 1) {
			type = PaletteType.OFFHAND;
		} else if (part === actorPartCount + 2) {
			type = PaletteType.HELMET;
		}
		this.ModPartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.PartPalettes ??= new Array(PaletteType.MAX).fill(null);
		if (this.ModPartPalettes[type]) return this.ModPartPalettes[type];
		return this.PartPalettes[type];
	}

	/** GetShadowAnimation (CharAnimations.cpp:1255–1345) — verified, unit-tested (charanimations-lrsuffix.test.js). */
	getShadowAnimation(stance, orientation) {
		if (this.getTotalPartCount() <= 0 || this.getAnimType() !== AnimCode.TWENTYTWO) return null;
		const newStanceID = this.maybeOverrideStance(stance);
		switch (newStanceID) {
			case Stance.WALK:
			case Stance.RUN:
			case Stance.CAST:
			case Stance.SHOOT:
			case Stance.ATTACK:
			case Stance.ATTACK_JAB:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
			case Stance.AWAKE:
			case Stance.HEAD_TURN:
			case Stance.DIE:
			case Stance.READY:
			case Stance.CONJURE:
			case Stance.DAMAGE:
			case Stance.TWITCH:
				break;
			default:
				return null;
		}
		this.shadowAnimations ??= [];
		if (this.shadowAnimations[newStanceID]?.[orientation]?.length) {
			return this.shadowAnimations[newStanceID][orientation];
		}
		if (!this.AvatarTable[this.AvatarsRowNum]?.ShadowAnimation) return null;
		const partCount = this.getTotalPartCount();
		const newparts = new Array(partCount).fill(null);
		let shadowName = this.AvatarTable[this.AvatarsRowNum].ShadowAnimation;
		const dummy = {};
		const r = this.addMHRSuffix(shadowName, newStanceID, 0, orientation, dummy);
		shadowName = r.dest;
		const cycle = r.cycle;
		const af = this.services.getFactoryResource?.(shadowName, SClassID.IE_BAM_CLASS_ID);
		if (!af) return null;
		const animation = af.getCycle?.(cycle);
		if (!animation) return null;
		newparts[0] = animation;
		if (!this.shadowPalette) {
			// CharAnimations.cpp:1307 — `shadowPalette = MakeHolder<Palette>(*animation->
			// GetFrame(0)->GetPalette())`, a **copy**. Storing the live frame palette meant any
			// later SetColor on that frame (colour mods, TranslucentShadowColor, lock-palette
			// effects) silently recoloured every shadow of the avatar (r1694f).
			const framePalette = animation.getFrame?.(0)?.getPalette?.() ?? null;
			this.shadowPalette = framePalette?.copy?.() ?? framePalette;
		}
		switch (newStanceID) {
			case Stance.DAMAGE:
			case Stance.TWITCH:
			case Stance.DIE:
			case Stance.HEAD_TURN:
			case Stance.CONJURE:
			case Stance.SHOOT:
			case Stance.ATTACK:
			case Stance.ATTACK_JAB:
			case Stance.ATTACK_SLASH:
			case Stance.ATTACK_BACKSLASH:
				animation.flags = (animation.flags ?? 0) | AnimationFlags.Once; // Animation::Flags::Once = 8 (Animation.h:33)
				break;
			default:
				break;
		}
		animation.gameAnimation = true;
		animation.setFrame?.(0);
		newparts[0].addAnimArea?.(animation);
		// CharAnimations.cpp:1338–1341 — ReduceToHalf = clamp(orient & ~1), store the pair
		const half = reduceToHalf(orientation);
		this.shadowAnimations[newStanceID] ??= [];
		this.shadowAnimations[newStanceID][half] = newparts;
		this.shadowAnimations[newStanceID][nextOrientation(half)] = newparts;
		return this.shadowAnimations[newStanceID][half];
	}

	/** GetShadowPalette (CharAnimations.cpp:708–711) — verified, unit-tested (charanimations-lrsuffix.test.js). */
	getShadowPalette() {
		return this.shadowPalette ?? null;
	}

	/** GetVHREquipmentRef (CharAnimations.cpp:2028–2039) — verified, unit-tested (charanimations-lrsuffix.test.js). Returns {dest, cycle}. */
	getVHREquipmentRef(dest, cycle, equipRef, offhand, equip) {
		const c = equip.Cycle;
		let d = `wq${this.getSize()}${equipRef}`;
		if (offhand) d += "o";
		d += equip.Suffix;
		return { dest: d, cycle: c };
	}

	/** GetZOrder (CharAnimations.cpp:1512–1545) — equipment part draw order per
	 * orientation (weapon flips behind/in-front of the torso). Pinned by
	 * charanimations-zorder.test.js. */
	getZOrder(orient) {
		switch (this.getAnimType()) {
			case AnimCode.CODE_MIRROR:
				return ZORDER_MIRROR16[orient];
			case AnimCode.TWENTYTWO:
				return ZORDER_8[Math.floor(orient / 2)];
			case AnimCode.FOUR_FILES:
				return null; // FIXME upstream
			case AnimCode.TWO_PIECE:
				return ZORDER_TWOPIECE;
			default:
				return null;
		}
	}

	/** LockPalette (CharAnimations.cpp:479–492) — the body has these colours, no matter
	 * what the stats say, and with `equipment` so have weapon, shield and helmet. PST anims never lock. —
	 * verified, unit-tested (charanimations-palette-verify.test.js). */
	lockPalette(gradients, equipment = false) {
		if (this.paletteLocked) return;
		// cannot lock colors for PST animations
		if (this.getAnimType() >= PSTCode.ANIMATION_1) return;
		this.paletteLocked = true;
		this.lockEquipment = equipment;
		this.lockedColors = gradients;
		this.change.fill(true);
	}

	/** MaybeUpdateMainPalette (CharAnimations.cpp:293–321) — verified, unit-tested (charanimations-lrsuffix.test.js). */
	maybeUpdateMainPalette(anim) {
		if (this.previousStanceID !== this.stanceID && this.getAnimType() !== AnimCode.TWO_PIECE) {
			// test if the palette in question is actually different to the one loaded
			const palette = anim.getFrame?.(0)?.getPalette?.();
			this.PartPalettes ??= new Array(PaletteType.MAX).fill(null);
			this.PaletteResRef ??= new Array(PaletteType.MAX).fill("");
			const main = this.PartPalettes[PaletteType.MAIN];
			if (!main?.equals?.(palette)) {
				this.PaletteResRef[PaletteType.MAIN] = "";
				if (palette) this.PartPalettes[PaletteType.MAIN] = palette.copy(); // copy-construct, CharAnimations.cpp:301
				this.setupColors(PaletteType.MAIN);
			}
		}
	}

	/** PulseRGBModifiers (CharAnimations.cpp:2868–2923) — verified, unit-tested (r1593-charanimations-pulse-rgb.test.js). */
	pulseRGBModifiers() {
		const time = this.services.getMilliseconds?.() ?? 0;
		this.lastModUpdate ??= 0;
		if (time - this.lastModUpdate <= 40) return;
		if (time - this.lastModUpdate > 400) this.lastModUpdate = time - 40;
		const inc = Math.floor((time - this.lastModUpdate) / 40);
		if (this.GlobalColorMod.type !== RGBModifier.NONE && this.GlobalColorMod.speed > 0) {
			this.GlobalColorMod.phase += inc;
			for (let i = 0; i < this.change.length; i++) this.change[i] = true;
			// reset if done
			if (this.GlobalColorMod.phase > 2 * this.GlobalColorMod.speed) {
				this.GlobalColorMod.type = RGBModifier.NONE;
				this.GlobalColorMod.phase = 0;
				this.GlobalColorMod.speed = 0;
				this.GlobalColorMod.locked = false;
			}
		}
		for (let i = 0; i < PaletteType.MAX * 8; i++) {
			if (this.ColorMods[i].type !== RGBModifier.NONE && this.ColorMods[i].speed > 0) {
				this.markLocationChanged(i >> 3);
				this.ColorMods[i].phase += inc;
				if (this.ColorMods[i].phase > 2 * this.ColorMods[i].speed) {
					this.ColorMods[i].type = RGBModifier.NONE;
					this.ColorMods[i].phase = 0;
					this.ColorMods[i].speed = 0;
					this.ColorMods[i].locked = false;
				}
			}
		}
		for (let i = 0; i < PaletteType.MAX; i++) {
			if (this.change[i]) {
				this.change[i] = false;
				this.setupColors(i);
			}
		}
		this.lastModUpdate += inc * 40;
	}

	/** SetHelmetRef (CharAnimations.cpp:437–455) — verified, unit-tested (r1859-charanimations-refs-and-lr2.test.js). */
	setHelmetRef(ref) {
		this.HelmetRef = ref;
		// only drop helmet anims? (doesn't happen often, not a bottleneck)
		this.dropAnims();
		this.PartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.ModPartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.PartPalettes[PaletteType.HELMET] = null;
		this.ModPartPalettes[PaletteType.HELMET] = null;
	}

	/** SetOffhandRef (CharAnimations.cpp:468–476) — verified, unit-tested (r1859-charanimations-refs-and-lr2.test.js). */
	setOffhandRef(ref) {
		this.OffhandRef = ref;
		// TODO: only drop shield/offhand anims?
		this.dropAnims();
		this.PartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.ModPartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.PartPalettes[PaletteType.OFFHAND] = null;
		this.ModPartPalettes[PaletteType.OFFHAND] = null;
	}

	/** SetWeaponRef (CharAnimations.cpp:457–466) — verified, unit-tested (r1859-charanimations-refs-and-lr2.test.js). */
	setWeaponRef(ref) {
		this.WeaponRef = ref;
		// TODO: only drop weapon anims?
		this.dropAnims();
		this.PartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.ModPartPalettes ??= new Array(PaletteType.MAX).fill(null);
		this.PartPalettes[PaletteType.WEAPON] = null;
		this.ModPartPalettes[PaletteType.WEAPON] = null;
	}
}
