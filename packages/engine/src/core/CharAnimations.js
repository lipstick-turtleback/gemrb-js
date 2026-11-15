// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/CharAnimations.cpp core/CharAnimations.h
// Purpose: CharAnimations implementation for core engine behavior.
// Readiness: 32% (partial) / 70% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the palette-modification slice of GemRB
// core/CharAnimations.cpp (round 392, wave 6 — partial). The full
// CharAnimations class (creature animation selection) is a later wave; this
// file currently carries the pure palette helpers ScriptedAnimation needs:
// applyMod (CharAnimations.cpp:2774–2853) and SetupGlobalRGBModification
// (CharAnimations.cpp:2910–2925).

import { isStar } from "./ie_types.js";
import { Orient } from "./Orientation.js";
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

// Stance IDs (CharAnimations.h:31–49).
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
		this.StanceOverride = Array.from({ length: MAX_ANIMS }, (_, i) => i); // identity (CharAnimations.cpp:81)
		this.ShadowAnimation = "";
	}
}

// Weapon animation prefixes (CharAnimations.cpp:376–380).
const SlashPrefix = ["a1", "a2", "a7"];

const NO_ROW = 0xffffffff; // AvatarsRowNum == ~0u sentinel

/** CharAnimations (CharAnimations.h:148–305) — the avatar accessor slice. The
 * animation loading / palette setup / drawing are later stages (host raster). */
export class CharAnimations {
	constructor(services = {}) {
		this.services = services;
		this.AvatarsRowNum = NO_ROW;
		this.AvatarTable = [];
		this.ArmorType = 0;
		this.WeaponType = 0;
		this.RangedType = 0;
		this.ResRefBase = "";
		this.stanceID = 0;
		this.previousStanceID = 0;
		this.nextStanceID = 0;
		this.lockPalette = false; // CharAnimations.h
		this.GlobalColorMod = { locked: false, type: RGBModifier.NONE, speed: 0 }; // CharAnimations.h
		this.ColorMods = Array.from({ length: PaletteType.MAX * 8 }, () => ({
			phase: 0,
			type: RGBModifier.NONE,
			speed: 0,
		}));
		this.change = new Array(PaletteType.MAX).fill(false);
		this.Colors = null;
		this.autoSwitchOnEnd = false;
	}

	/** GetAnimationID (CharAnimations.cpp:229–233). */
	getAnimationID() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].AnimID;
	}

	/** GetCircleSize (CharAnimations.cpp:235–239). */
	getCircleSize() {
		return this.AvatarsRowNum === NO_ROW ? -1 : this.AvatarTable[this.AvatarsRowNum].CircleSize;
	}

	/** GetPaletteType (CharAnimations.cpp:242–246). */
	getPaletteType() {
		return this.AvatarsRowNum === NO_ROW ? "" : this.AvatarTable[this.AvatarsRowNum].PaletteType;
	}

	/** GetAnimType (CharAnimations.cpp:248–252). */
	getAnimType() {
		return this.AvatarsRowNum === NO_ROW ? -1 : this.AvatarTable[this.AvatarsRowNum].AnimationType;
	}

	/** GetSize (CharAnimations.cpp:254–258). */
	getSize() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].Size;
	}

	/** GetBloodColor (CharAnimations.cpp:260–264). */
	getBloodColor() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].BloodColor;
	}

	/** GetFlags (CharAnimations.cpp:266–270). */
	getFlags() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].Flags;
	}

	/** MaybeOverrideStance (CharAnimations.cpp:272–276). */
	maybeOverrideStance(stance) {
		return this.AvatarsRowNum === NO_ROW
			? stance
			: this.AvatarTable[this.AvatarsRowNum].StanceOverride[stance];
	}

	/** GetWalkSound (CharAnimations.cpp:295–299). */
	getWalkSound() {
		return this.AvatarsRowNum === NO_ROW ? "" : this.AvatarTable[this.AvatarsRowNum].WalkSound;
	}

	/** GetWalkSoundCount (CharAnimations.cpp:301–305). */
	getWalkSoundCount() {
		return this.AvatarsRowNum === NO_ROW ? 0 : this.AvatarTable[this.AvatarsRowNum].WalkSoundCount;
	}

	/** GetArmourLevel (CharAnimations.cpp:350–357). */
	getArmourLevel(level) {
		// ignore ArmourLevel for the static pst anims.
		const lvl = this.AvatarTable[this.AvatarsRowNum].AnimationType === PSTCode.GHOST ? 0 : level;
		return this.AvatarTable[this.AvatarsRowNum].Prefixes[lvl];
	}

	/** SetArmourLevel (CharAnimations.cpp:359–369). */
	setArmourLevel(level) {
		if (this.AvatarsRowNum === NO_ROW) return;
		const lvl = this.AvatarTable[this.AvatarsRowNum].AnimationType === PSTCode.GHOST ? 0 : level;
		this.ResRefBase = this.AvatarTable[this.AvatarsRowNum].Prefixes[lvl];
		this.dropAnims();
	}

	/** SetRangedType (CharAnimations.cpp:371–374). */
	setRangedType(rt) {
		this.RangedType = Math.min(Math.max(rt, 0), 2);
	}

	/** SetWeaponType (CharAnimations.cpp:388–405). */
	setWeaponType(wt) {
		if (wt === WeaponType.WEAPON_INVALID) return;
		let w = wt;
		if (this.getAnimType() === AnimCode.TWENTYTWO) {
			const test = this.ResRefBase + SlashPrefix[w];
			if (!this.services.exists?.(test)) w = 0;
		}
		if (w !== this.WeaponType) {
			this.WeaponType = w;
			this.dropAnims();
		}
	}

	/** GetActorPartCount (CharAnimations.cpp:307–332). */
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

	/** GetTotalPartCount (CharAnimations.cpp:334–348). */
	getTotalPartCount() {
		if (this.AvatarsRowNum === NO_ROW) return -1;
		switch (this.AvatarTable[this.AvatarsRowNum].AnimationType) {
			case AnimCode.FOUR_FILES:
			case AnimCode.FOUR_FILES_2:
				return this.getActorPartCount() + 1; // only weapon
			case AnimCode.CODE_MIRROR:
			case AnimCode.TWENTYTWO:
				return this.getActorPartCount() + 3; // equipment
			default:
				return this.getActorPartCount();
		}
	}

	/** SetColors (CharAnimations.cpp:462–473). */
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

	/** CheckColorMod (CharAnimations.cpp:475–495) — expire finished color mods. */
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
				this.change[location >> 3] = true;
			}
		}
		// set by sanctuary and stoneskin (override global colors).
		this.lockPalette = false;
	}

	/** GetAnimation (CharAnimations.cpp:813–905) — stance substitution + cycle
	 * sequencing. The animation resource loading is the host raster seam. */
	getAnimation(stance, orient) {
		if (stance >= MAX_ANIMS) return null; // illegal stance ID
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
				break;
		}
		// IE_ANI_RUN == IE_ANI_HIDE; limit to anim types where it matters.
		if (animType === AnimCode.TWO_PIECE && this.stanceID === Stance.HIDE) {
			this.nextStanceID = Stance.READY;
			this.autoSwitchOnEnd = true;
		}
		this.stanceID = this.maybeOverrideStance(this.stanceID);
		// pst (and some other) animations lack separate sleep/die animations.
		if (
			stance === Stance.TWITCH &&
			(animType >= PSTCode.ANIMATION_1 || this.maybeOverrideStance(Stance.DIE) === this.stanceID)
		) {
			this.lastFrameOnly = true;
		}
		this.previousStanceID = this.stanceID;
		this.animOrient = face; // orientation the animation would load for
		return null; // animation resource loading is the host raster seam
	}

	/** SetupColors — host palette setup (later stage). */
	setupColors(_type) {}

	/** DropAnims — clears the cached animations (host raster, later stage). */
	dropAnims() {}

	/** AddFF2Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addFF2Suffix(dest, stance, cycle, orient, part) {
		console.warn("not implemented: CharAnimations.AddFF2Suffix");
	}

	/** AddFFSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addFFSuffix(dest, stance, cycle, orient, part) {
		console.warn("not implemented: CharAnimations.AddFFSuffix");
	}

	/** AddHLSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addHLSuffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddHLSuffix");
	}

	/** AddLR2Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addLR2Suffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddLR2Suffix");
	}

	/** AddLR3Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addLR3Suffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddLR3Suffix");
	}

	/** AddLRSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addLRSuffix(dest, stance, cycle, orient, equipData) {
		console.warn("not implemented: CharAnimations.AddLRSuffix");
	}

	/** AddLRSuffix2 (CharAnimations.cpp) — STUB, not yet ported. */
	addLRSuffix2(dest, stance, cycle, orient, equipData) {
		console.warn("not implemented: CharAnimations.AddLRSuffix2");
	}

	/** AddMHRSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addMHRSuffix(dest, stance, cycle, orient, equipData) {
		console.warn("not implemented: CharAnimations.AddMHRSuffix");
	}

	/** AddMMR2Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addMMR2Suffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddMMR2Suffix");
	}

	/** AddMMRSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addMMRSuffix(dest, stance, cycle, orient, mirror) {
		console.warn("not implemented: CharAnimations.AddMMRSuffix");
	}

	/** AddNFSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addNFSuffix(dest, stance, cycle, orient, part) {
		console.warn("not implemented: CharAnimations.AddNFSuffix");
	}

	/** AddPSTSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addPSTSuffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddPSTSuffix");
	}

	/** AddSixSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addSixSuffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddSixSuffix");
	}

	/** AddTwoFileSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addTwoFileSuffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddTwoFileSuffix");
	}

	/** AddTwoFiles5Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addTwoFiles5Suffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddTwoFiles5Suffix");
	}

	/** AddTwoPieceSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addTwoPieceSuffix(dest, stance, cycle, orient, part) {
		console.warn("not implemented: CharAnimations.AddTwoPieceSuffix");
	}

	/** AddVHR2Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addVHR2Suffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddVHR2Suffix");
	}

	/** AddVHR3Suffix (CharAnimations.cpp) — STUB, not yet ported. */
	addVHR3Suffix(dest, stance, cycle, orient) {
		console.warn("not implemented: CharAnimations.AddVHR3Suffix");
	}

	/** AddVHRSuffix (CharAnimations.cpp) — STUB, not yet ported. */
	addVHRSuffix(dest, stance, cycle, orient, equipData) {
		console.warn("not implemented: CharAnimations.AddVHRSuffix");
	}

	/** CharAnimations (CharAnimations.cpp) — STUB, not yet ported. */
	charAnimations(animID, armourLevel) {
		console.warn("not implemented: CharAnimations.CharAnimations");
		return 0;
	}

	/** GetAnimResRef (CharAnimations.cpp) — STUB, not yet ported. */
	getAnimResRef(stance, orient, newResRef, cycle, part, equipData) {
		console.warn("not implemented: CharAnimations.GetAnimResRef");
	}

	/** GetAvatarStruct (CharAnimations.cpp) — STUB, not yet ported. */
	getAvatarStruct(rowNum) {
		console.warn("not implemented: CharAnimations.GetAvatarStruct");
		return 0;
	}

	/** GetAvatarsCount (CharAnimations.cpp) — STUB, not yet ported. */
	getAvatarsCount() {
		console.warn("not implemented: CharAnimations.GetAvatarsCount");
		return 0;
	}

	/** GetEquipmentResRef (CharAnimations.cpp) — STUB, not yet ported. */
	getEquipmentResRef(equipRef, offhand, dest, cycle, equip) {
		console.warn("not implemented: CharAnimations.GetEquipmentResRef");
	}

	/** GetLREquipmentRef (CharAnimations.cpp) — STUB, not yet ported. */
	getLREquipmentRef(dest, cycle, equipRef, offhand, equip) {
		console.warn("not implemented: CharAnimations.GetLREquipmentRef");
	}

	/** GetMHREquipmentRef (CharAnimations.cpp) — STUB, not yet ported. */
	getMHREquipmentRef(dest, cycle, equipRef, offhand, equip) {
		console.warn("not implemented: CharAnimations.GetMHREquipmentRef");
	}

	/** GetPartPalette (CharAnimations.cpp) — STUB, not yet ported. */
	getPartPalette(part) {
		console.warn("not implemented: CharAnimations.GetPartPalette");
		return null;
	}

	/** GetShadowAnimation (CharAnimations.cpp) — STUB, not yet ported. */
	getShadowAnimation(stance, orientation) {
		console.warn("not implemented: CharAnimations.GetShadowAnimation");
		return null;
	}

	/** GetShadowPalette (CharAnimations.cpp) — STUB, not yet ported. */
	getShadowPalette() {
		console.warn("not implemented: CharAnimations.GetShadowPalette");
		return null;
	}

	/** GetVHREquipmentRef (CharAnimations.cpp) — STUB, not yet ported. */
	getVHREquipmentRef(dest, cycle, equipRef, offhand, equip) {
		console.warn("not implemented: CharAnimations.GetVHREquipmentRef");
	}

	/** GetZOrder (CharAnimations.cpp) — STUB, not yet ported. */
	getZOrder(orient) {
		console.warn("not implemented: CharAnimations.GetZOrder");
		return null;
	}

	/** LockPalette (CharAnimations.cpp) — STUB, not yet ported. */
	lockPalette(gradients) {
		console.warn("not implemented: CharAnimations.LockPalette");
	}

	/** MaybeUpdateMainPalette (CharAnimations.cpp) — STUB, not yet ported. */
	maybeUpdateMainPalette(anim) {
		console.warn("not implemented: CharAnimations.MaybeUpdateMainPalette");
	}

	/** PulseRGBModifiers (CharAnimations.cpp) — STUB, not yet ported. */
	pulseRGBModifiers() {
		console.warn("not implemented: CharAnimations.PulseRGBModifiers");
	}

	/** SetHelmetRef (CharAnimations.cpp) — STUB, not yet ported. */
	setHelmetRef(ref) {
		console.warn("not implemented: CharAnimations.SetHelmetRef");
	}

	/** SetOffhandRef (CharAnimations.cpp) — STUB, not yet ported. */
	setOffhandRef(ref) {
		console.warn("not implemented: CharAnimations.SetOffhandRef");
	}

	/** SetWeaponRef (CharAnimations.cpp) — STUB, not yet ported. */
	setWeaponRef(ref) {
		console.warn("not implemented: CharAnimations.SetWeaponRef");
	}
}

// Stance/Cycle prefix tables (CharAnimations.cpp:455–457).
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
