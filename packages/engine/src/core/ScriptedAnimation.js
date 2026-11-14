// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ScriptedAnimation.cpp core/ScriptedAnimation.h
// Purpose: ScriptedAnimation implementation for core engine behavior.
// Readiness: 50% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ScriptedAnimation.h + the BAM-loading /
// configuration slice of ScriptedAnimation.cpp (round 390, wave 6 — stage 1).
//
// A VVC visual effect: three phases (onset/hold/release) of animations across
// 16 orientations, optionally with a PST twin. LoadAnimationFactory expands a
// BAM's cycles into the phase/orientation grid; the setters configure phase,
// sound, duration, orientation, blend and fade.
//
// Stage 1 covers the data shape, LoadAnimationFactory/PrepareAnimation, the
// configuration setters, GetCurrentFrame/GetSequenceDuration/DrawingRegion and
// DetachTwin. Deferred to stage 2: the VVC stream constructor, Draw /
// UpdateDrawingState / UpdatePhase (need the Game), the sound methods (need
// PlaybackHandle) and the palette methods (need gamedata/GetPalette16).
// StopSound is a no-op stub until the sound layer lands.

import { ANI_DEFAULT_FRAMERATE, AnimationFlags } from "./Animation.js";
import { MAX_ORIENT, Orient, SixteenToFive, SixteenToNine } from "./Orientation.js";
import { Point, Region } from "./Region.js";
import { Color } from "./RGBAColor.js";
import { BlitFlags } from "./Sprite2D.js";

// Phase constants (ScriptedAnimation.h:82–85).
export const P_NOTINITED = -1;
export const P_ONSET = 0;
export const P_HOLD = 1;
export const P_RELEASE = 2;

// VVC sequence flags (ScriptedAnimation.h:26–72).
export const IE_VVC = Object.freeze({
	TRANSPARENT: 0x00000002,
	BLENDED: 0x00000008,
	MIRRORX: 0x00000010,
	MIRRORY: 0x00000020,
	LOOP: 0x00000001,
	LIGHTSPOT: 0x00000002,
	HEIGHT: 0x00000004,
	BAM: 0x00000008,
	NOCOVER: 0x00000040,
	MID_BRIGHTEN: 0x00000080,
	HIGH_BRIGHTEN: 0x00000100,
	FREEZE: 0x80000000,
	STATIC: 0x40000000,
});

// Orientation flags (ScriptedAnimation.h:76–79).
export const IE_VVC_FACE = Object.freeze({
	TARGET: 0x00000001,
	TARGET_DIRECTION: 0x00000002,
	TRAVEL_DIRECTION: 0x00000004,
	FIXED: 0x00000008,
});

// CycleType (ScriptedAnimation.cpp:11–20).
const CycleType = Object.freeze({
	Illegal: 0,
	One: 1,
	Two: 2,
	Three: 3,
	Double: 4,
	Five: 8,
	Nine: 16,
	SevenEyes2: 32,
});

// cTypes (ScriptedAnimation.cpp:22–39).
const cTypes = [
	CycleType.Illegal,
	CycleType.One,
	CycleType.Two,
	CycleType.Three,
	CycleType.Two | CycleType.Double,
	CycleType.One | CycleType.Five,
	CycleType.Three | CycleType.Double,
	CycleType.Illegal,
	CycleType.SevenEyes2,
	CycleType.One | CycleType.Nine,
	CycleType.Two | CycleType.Five,
	CycleType.Illegal,
	CycleType.Illegal,
	CycleType.Illegal,
	CycleType.Illegal,
	CycleType.Three | CycleType.Five,
];

/** ScriptedAnimation (ScriptedAnimation.h:86–179). */
export class ScriptedAnimation {
	constructor() {
		this.anims = new Array(3 * MAX_ORIENT).fill(null); // ScriptedAnimation.h:96
		this.palette = null;
		this.sounds = ["", "", ""]; // ScriptedAnimation.h:98
		this.Tint = new Color(255, 255, 255, 255); // ColorWhite
		this.Fade = 0;
		this.Transparency = 0;
		this.SequenceFlags = 0;
		this.Dither = 0;
		this.Pos = new Point(0, 0);
		this.soundPos = new Point(0, 0);
		this.XOffset = 0;
		this.YOffset = 0;
		this.ZOffset = 0;
		this.LightX = 0;
		this.LightY = 0;
		this.LightZ = 0;
		this.light = null;
		this.FrameRate = ANI_DEFAULT_FRAMERATE;
		this.NumOrientations = 0;
		this.Orientation = Orient.S;
		this.OrientationFlags = 0;
		this.Duration = 0xffffffff;
		this.Delay = 0;
		this.justCreated = true;
		this.ResName = "";
		this.Phase = P_NOTINITED;
		this.SoundPhase = P_NOTINITED;
		this.twin = null;
		this.active = true;
		this.effect_owned = false;
		this.soundHandle = null;
		this.starttime = 0;
	}

	/** PrepareAnimation (ScriptedAnimation.cpp:43–66). */
	prepareAnimation(af, cycle, i, loop = false) {
		let c = cycle;
		if (this.NumOrientations === 16 || this.OrientationFlags & IE_VVC_FACE.FIXED) {
			if (af.getCycleCount() > i) c = i;
		} else if (this.NumOrientations === 5) {
			c = SixteenToFive[i % MAX_ORIENT] + 5 * Math.trunc(i / MAX_ORIENT);
		} else if (this.NumOrientations === 9) {
			c = SixteenToNine[i % MAX_ORIENT] + 9 * Math.trunc(i / MAX_ORIENT);
		}
		const anim = af.getCycle(c);
		if (anim) {
			anim.mirrorAnimation(this.Transparency & (BlitFlags.MIRRORX | BlitFlags.MIRRORY));
			anim.frameIdx = 0; // vvcs always start on 0
			anim.gameAnimation = true; // vvcs are always paused
			if (!loop) anim.flags |= AnimationFlags.Once; // S_ANI_PLAYONCE
			anim.fps = this.FrameRate;
		}
		return anim;
	}

	/** LoadAnimationFactory (ScriptedAnimation.cpp:69–171) — BAM expansion. */
	loadAnimationFactory(af, gettwin = 0) {
		let twinMode = gettwin; // local copy; upstream mutates the parameter
		this.ResName = af.resRef;
		let cCount = 0;
		for (let i = 0; i < af.getCycleCount() && af.getCycleSize(i) > 0; ++i) ++cCount;
		if (cCount >= cTypes.length) cCount = 1;

		let type = cTypes[cCount];
		switch (twinMode) {
			case 2:
				if (type === CycleType.Two) type = CycleType.One | CycleType.Double;
				twinMode = 0;
				break;
			case 1:
				type = CycleType.One | CycleType.Double;
				break;
		}
		if (type === CycleType.Illegal) {
			cCount = 1;
			type = CycleType.One;
		} else if (type & CycleType.Double) {
			cCount = Math.trunc(cCount / 2);
		}

		if (type & CycleType.Five) {
			this.NumOrientations = 5;
			cCount = MAX_ORIENT * (type & 3);
		} else if (type & CycleType.Nine) {
			this.NumOrientations = 9;
			cCount = MAX_ORIENT * (type & 3);
		} else {
			this.NumOrientations = 0;
		}

		for (let i = 0; i < cCount; i++) {
			let mirrorFlags = BlitFlags.NONE;
			let c = i;
			let p = i;
			if (type & CycleType.Double) {
				c <<= 1;
				if (twinMode) c++;
				p *= MAX_ORIENT;
			} else if (type & CycleType.Five) {
				c = SixteenToFive[c % MAX_ORIENT] + 5 * Math.trunc(c / MAX_ORIENT);
				if ((i & 15) >= 5) mirrorFlags = BlitFlags.MIRRORX;
			} else if (type & CycleType.Nine) {
				c = SixteenToNine[c % MAX_ORIENT] + 9 * Math.trunc(c / MAX_ORIENT);
				if ((i & 15) >= 9) mirrorFlags = BlitFlags.MIRRORX;
			} else if (!(type & CycleType.SevenEyes2)) {
				p *= MAX_ORIENT;
			}
			this.anims[p] = af.getCycle(c);
			if (this.anims[p]) {
				this.anims[p].frameIdx = 0;
				this.anims[p].mirrorAnimation(mirrorFlags);
				this.anims[p].gameAnimation = true;
			}
		}

		for (let o = 0; o < MAX_ORIENT; o++) {
			const p_hold = P_HOLD * MAX_ORIENT + o;
			const p_onset = P_ONSET * MAX_ORIENT + o;
			const p_release = P_RELEASE * MAX_ORIENT + o;
			if (!this.anims[p_hold]) {
				this.anims[p_hold] = this.anims[p_onset];
				this.anims[p_onset] = null;
			}
			if (this.anims[p_onset]) this.anims[p_onset].flags |= AnimationFlags.Once;
			if (this.anims[p_release]) this.anims[p_release].flags |= AnimationFlags.Once;
		}
		this.SequenceFlags = IE_VVC.BAM | IE_VVC.LOOP;

		if (twinMode) return;
		if (type & CycleType.Double) {
			this.twin = new ScriptedAnimation();
			this.twin.loadAnimationFactory(af, 1);
		}
		this.setPhase(P_ONSET);
	}

	/** SetPhase (ScriptedAnimation.cpp:314–326). */
	setPhase(arg) {
		if (arg >= P_ONSET && arg <= P_RELEASE) {
			this.Phase = arg;
			this.SoundPhase = arg;
		}
		this.stopSound();
		if (this.twin) this.twin.setPhase(this.Phase);
	}

	/** SetSound (ScriptedAnimation.cpp:328–334). */
	setSound(arg, sound) {
		if (arg >= P_ONSET && arg <= P_RELEASE) this.sounds[arg] = sound;
	}

	/** PlayOnce (ScriptedAnimation.cpp:336–347). */
	playOnce() {
		this.SequenceFlags &= ~IE_VVC.LOOP;
		for (const anim of this.anims) {
			if (anim) anim.flags |= AnimationFlags.Once;
		}
		if (this.twin) this.twin.playOnce();
	}

	/** GetCurrentFrame (ScriptedAnimation.cpp:385–392). */
	getCurrentFrame() {
		const anim = this.anims[P_HOLD * MAX_ORIENT];
		return anim ? anim.getCurrentFrameIndex() : 0;
	}

	/** GetSequenceDuration (ScriptedAnimation.cpp:394–402). */
	getSequenceDuration(multiplier) {
		const anim = this.anims[P_HOLD * MAX_ORIENT];
		return anim ? Math.trunc((anim.getFrameCount() * multiplier) / this.FrameRate) : 0;
	}

	/** SetDelay (ScriptedAnimation.cpp:404–410). */
	setDelay(delay) {
		this.Delay = delay;
		if (this.twin) this.twin.Delay = delay;
	}

	/** SetDefaultDuration (ScriptedAnimation.cpp:412–421). */
	setDefaultDuration(duration) {
		if (!(this.SequenceFlags & (IE_VVC.LOOP | IE_VVC.FREEZE))) return;
		if (this.Duration === 0xffffffff) this.Duration = duration;
		if (this.twin) this.twin.Duration = this.Duration;
	}

	/** SetOrientation (ScriptedAnimation.cpp:423–432). */
	setOrientation(orientation) {
		this.Orientation = this.NumOrientations > 1 ? orientation : Orient.S;
		if (this.twin) this.twin.Orientation = this.Orientation;
	}

	/** DrawingRegion (ScriptedAnimation.cpp:651–671). */
	drawingRegion() {
		const r = this.twin ? this.twin.drawingRegion() : new Region(this.Pos.x, this.Pos.y, 0, 0);
		const anim = this.anims[this.Phase * MAX_ORIENT + this.Orientation];
		if (anim) {
			const animArea = new Region(
				anim.animArea.x,
				anim.animArea.y,
				anim.animArea.w,
				anim.animArea.h,
			);
			animArea.x += this.XOffset + this.Pos.x;
			animArea.y += this.YOffset - this.ZOffset + this.Pos.y;
			r.expandToRegion(animArea);
		}
		if (this.light) {
			const lightArea = new Region(
				this.light.Frame.x,
				this.light.Frame.y,
				this.light.Frame.w,
				this.light.Frame.h,
			);
			lightArea.x = this.XOffset - this.light.Frame.x + this.Pos.x;
			lightArea.y = this.YOffset - this.ZOffset - this.light.Frame.y + this.Pos.y;
			r.expandToRegion(lightArea);
		}
		return r;
	}

	/** SetPos (ScriptedAnimation.cpp:673–679). */
	setPos(pos) {
		this.Pos = pos;
		if (this.twin) this.twin.Pos = pos;
	}

	/** SetEffectOwned (ScriptedAnimation.cpp:681–687). */
	setEffectOwned(flag) {
		this.effect_owned = flag;
		if (this.twin) this.twin.effect_owned = flag;
	}

	/** SetBlend (ScriptedAnimation.cpp:689–695). */
	setBlend() {
		this.Transparency |= IE_VVC.BLENDED;
		if (this.twin) this.twin.setBlend();
	}

	/** SetFade (ScriptedAnimation.cpp:697–702). */
	setFade(initial, speed) {
		this.Tint = new Color(255, 255, 255, initial);
		this.Fade = speed;
		this.Transparency |= BlitFlags.COLOR_MOD;
	}

	/** DetachTwin (ScriptedAnimation.cpp:733–744). */
	detachTwin() {
		if (!this.twin) return null;
		const ret = this.twin;
		this.twin = null;
		if (ret.ZOffset >= 0) ret.ZOffset = -1;
		return ret;
	}

	/** StopSound — stub until the sound layer lands (stage 2). */
	stopSound() {}
}
