// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ScriptedAnimation.cpp core/ScriptedAnimation.h
// Purpose: ScriptedAnimation implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ScriptedAnimation.h + ScriptedAnimation.cpp
// (rounds 390–392, wave 6 — complete).
//
// A VVC visual effect: three phases (onset/hold/release) of animations across
// 16 orientations, optionally with a PST twin. LoadAnimationFactory expands a
// BAM's cycles into the phase/orientation grid; loadVVC parses a VVC V1.0
// resource; UpdatePhase/UpdateDrawingState drive the phase timing machine;
// Draw blits through the video driver; UpdateSound plays the phase sounds;
// the palette methods tint/modify the effect palette.
//
// Deviations: the platform/services are injected (game, videoDriver, audio
// playback/settings/spatial, gamedata getPalette/getFactoryResource,
// GetPalette16, GetDictionary). SetupGlobalRGBModification lives in
// CharAnimations.js (its upstream home). The audio layer is a host seam.

import { ANI_DEFAULT_FRAMERATE, AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	clampToOrientation,
	MAX_ORIENT,
	Orient,
	SixteenToFive,
	SixteenToFive2,
	SixteenToNine,
} from "@gemrb-js/formats/core/Orientation.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { GEM_CURRENT_POS } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { setupGlobalRGBModification } from "./CharAnimations.js";
import { createLight } from "./Light.js";
import { VideoDriver } from "./Video/Video.js";

// TranslucentShadows (ScriptedAnimation.cpp:52) — the file-static "Translucent
// Shadows" dictionary setting, read by the VVC constructor (:304).
let translucentShadows = 0;
export function setTranslucentShadows(value) {
	translucentShadows = value;
}

// SFXChannel::Hits (AudioSettings.h:33) — the channel VVC sounds play on.
const SFX_CHANNEL_HITS = 18; // AudioSettings.h:14–35 SFXChannel::Hits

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
	CLIPPED: 0x00000040,
	_3D_BLEND: 0x00000200,
	NOCOVER_2: 0x00000400,
	NO_TIMESTOP: 0x00000800,
	NO_SEPIA: 0x00001000,
	_2D_BLEND: 0x00002000,
	TINT: 0x00030000,
	GREYSCALE: 0x00080000,
	GLOWING: 0x00200000,
	SEPIA: 0x02000000,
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

// CycleType (ScriptedAnimation.cpp:22–32).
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

/** ScriptedAnimation (ScriptedAnimation.h:87). */
export class ScriptedAnimation {
	constructor(options = {}) {
		// Injected platform/services (upstream reads core globals).
		this.getMilliseconds = options.getMilliseconds ?? (() => Date.now());
		this.game = options.game ?? null;
		this._videoDriver = options.videoDriver ?? null;
		this.getFactoryResource = options.getFactoryResource ?? (() => null);
		this.getPalette = options.getPalette ?? (() => null);
		this.getPalette16 = options.getPalette16 ?? (() => []);
		this.audio = options.audio ?? null;
		this.getDictionary = options.getDictionary ?? null;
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
		this.audioSeamWarned = false; // rule 12: one line per animation when a harness injects no audio
		this.paletteSkipWarned = false; // rule 12: same, for a phase frame with no palette
	}

	/** The video driver: an injected one (tests), else the engine-wide VideoDriver (Video.h:208). */
	get videoDriver() {
		return this._videoDriver ?? VideoDriver;
	}

	set videoDriver(v) {
		this._videoDriver = v;
	}

	/**
	 * PrepareAnimation (ScriptedAnimation.cpp:54–76) — verified, unit-tested (r1867-scriptedanimation-unmentioned.test.js).
	 *
	 * Port deviation (rule 25; VVCDIRECTION-1): a record with 16 directions brings the pictures of nine (south to
	 * north by the west) or five of them (south to west) and says by its mirror bits that the others are their
	 * reflections (IESDP, vvc_v1, transparency bits 4 and 5), which draw() makes. Upstream takes the picture of
	 * the south for every direction without one of its own, so a bolt flying east stood upright. Its reflection
	 * here (:69) reads the bits of a tint as those of a mirror, and is left out.
	 */
	prepareAnimation(af, cycle, i, loop = false) {
		let c = cycle;
		const cycles = af.getCycleCount();
		if (this.NumOrientations === 16 && this.Transparency & IE_VVC.MIRRORX && cycles % 9 === 0) {
			c = SixteenToNine[i];
		} else if (
			this.NumOrientations === 16 &&
			this.Transparency & IE_VVC.MIRRORX &&
			this.Transparency & IE_VVC.MIRRORY &&
			cycles === 5
		) {
			c = SixteenToFive2[i];
		} else if (this.NumOrientations === 16 || this.OrientationFlags & IE_VVC_FACE.FIXED) {
			if (af.getCycleCount() > i) c = i;
		} else if (this.NumOrientations === 5) {
			c = SixteenToFive[i % MAX_ORIENT] + 5 * Math.trunc(i / MAX_ORIENT);
		} else if (this.NumOrientations === 9) {
			c = SixteenToNine[i % MAX_ORIENT] + 9 * Math.trunc(i / MAX_ORIENT);
		}
		const anim = af.getCycle(c);
		if (anim) {
			// port addition: upstream's Animation owns no clock; the JS Animation asks the
			// owning VVC for the current time, so the callback is bound here.
			anim.getMilliseconds = this.getMilliseconds;
			anim.frameIdx = 0; // vvcs always start on 0
			anim.gameAnimation = true; // vvcs are always paused
			if (!loop) anim.flags |= AnimationFlags.Once; // S_ANI_PLAYONCE
			anim.fps = this.FrameRate;
		}
		return anim;
	}

	/** LoadAnimationFactory (ScriptedAnimation.cpp:83–183) — BAM expansion. — verified, unit-tested (r1869-scriptedanimation-factory.test.js). */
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
				// port addition: the JS Animation asks its owner for the clock (upstream's
				// Animation has none); same binding as prepareAnimation does.
				this.anims[p].getMilliseconds = this.getMilliseconds;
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
			this.twin = new ScriptedAnimation({
				getMilliseconds: this.getMilliseconds,
				game: this.game,
				videoDriver: this.videoDriver,
				getFactoryResource: this.getFactoryResource,
				getPalette: this.getPalette,
				getPalette16: this.getPalette16,
				audio: this.audio,
				getDictionary: this.getDictionary,
			});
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

	/** GetCurrentFrame (ScriptedAnimation.cpp:384–391). */
	getCurrentFrame() {
		const anim = this.anims[P_HOLD * MAX_ORIENT];
		return anim ? anim.getCurrentFrameIndex() : 0;
	}

	/** GetSequenceDuration (ScriptedAnimation.cpp:393–401). */
	getSequenceDuration(multiplier) {
		const anim = this.anims[P_HOLD * MAX_ORIENT];
		return anim ? Math.trunc((anim.getFrameCount() * multiplier) / this.FrameRate) : 0;
	}

	/** SetDelay (ScriptedAnimation.cpp:403–409). */
	setDelay(delay) {
		this.Delay = delay;
		if (this.twin) this.twin.Delay = delay;
	}

	/** SetDefaultDuration (ScriptedAnimation.cpp:411–420). */
	setDefaultDuration(duration) {
		if (!(this.SequenceFlags & (IE_VVC.LOOP | IE_VVC.FREEZE))) return;
		if (this.Duration === 0xffffffff) this.Duration = duration;
		if (this.twin) this.twin.Duration = this.Duration;
	}

	/** SetOrientation (ScriptedAnimation.cpp:422–431). */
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

	/** ScriptedAnimation(DataStream*) — the VVC V1.0 parser
	 * (ScriptedAnimation.cpp:191–307). Returns false on a bad signature.
	 * — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	loadVVC(stream) {
		if (!stream) return false;
		const sig = stream.read(8);
		if (String.fromCharCode(...sig) !== "VVC V1.0") {
			Log(LogLevel.ERROR, "ScriptedAnimation", "Not a valid VVC file!"); // ScriptedAnimation.cpp:202
			return false;
		}
		const Anim1ResRef = stream.readResRef(); // :206
		stream.seek(8, GEM_CURRENT_POS); // unused second resref
		this.Transparency = stream.readDword();
		stream.seek(4, GEM_CURRENT_POS); // m_bltInfo
		this.SequenceFlags = stream.readDword();
		stream.seek(4, GEM_CURRENT_POS); // m_bltInfoExtra
		this.XOffset = stream.readDword() | 0;
		this.YOffset = stream.readDword() | 0;
		stream.seek(4, GEM_CURRENT_POS); // position flags
		this.FrameRate = stream.readDword();
		if (!this.FrameRate) this.FrameRate = ANI_DEFAULT_FRAMERATE;
		else if (this.FrameRate > 30) this.FrameRate = 30;
		this.NumOrientations = stream.readDword();
		this.Orientation = clampToOrientation(stream.readDword());
		this.OrientationFlags = stream.readDword();
		stream.seek(8, GEM_CURRENT_POS); // m_cNewPaletteRef
		this.ZOffset = stream.readDword() | 0;
		this.LightX = stream.readDword();
		this.LightY = stream.readDword();
		this.LightZ = stream.readDword();
		this.Duration = stream.readDword();
		stream.seek(8, GEM_CURRENT_POS); // m_cVVCResRes
		let seq1 = (stream.readDword() | 0) - 1; // m_nStartSequence (1-indexed)
		let seq2 = (stream.readDword() | 0) - 1; // m_nLoopSequence
		stream.seek(8, GEM_CURRENT_POS); // m_nCurrentSequence + flags
		this.sounds[P_ONSET] = stream.readResRef();
		this.sounds[P_HOLD] = stream.readResRef();
		stream.seek(8, GEM_CURRENT_POS); // m_cAlphaBamRef
		let seq3 = (stream.readDword() | 0) - 1; // m_nEndSequence
		this.sounds[P_RELEASE] = stream.readResRef();

		// :262–272 — fill the hold fields when there are no separate phases.
		if (seq2 < 0 && seq3 < 0) {
			seq2 = Math.max(seq1, 0);
			seq1 = -1;
		} else if (seq3 >= 0) {
			// some files are 0-indexed instead (e.g. SPBLDTOP.VVC)
			while (seq1 < 0 || seq2 < 0) {
				seq1++;
				seq2++;
				seq3++;
			}
		}
		// :273–276
		if (
			this.sounds[P_HOLD] === "" &&
			this.sounds[P_RELEASE] === "" &&
			this.SequenceFlags & IE_VVC.LOOP
		) {
			this.sounds[P_HOLD] = this.sounds[P_ONSET];
			this.sounds[P_ONSET] = "";
		}
		if (this.SequenceFlags & IE_VVC.BAM) {
			const af = this.getFactoryResource(Anim1ResRef);
			if (!af) {
				Log(LogLevel.ERROR, "ScriptedAnimation", "Failed to load animation: {}!", Anim1ResRef); // ScriptedAnimation.cpp:283
				return false;
			}
			for (let i = 0; i < MAX_ORIENT; i++) {
				if (seq1 >= 0) this.anims[P_ONSET * MAX_ORIENT + i] = this.prepareAnimation(af, seq1, i);
				this.anims[P_HOLD * MAX_ORIENT + i] = this.prepareAnimation(
					af,
					seq2,
					i,
					this.SequenceFlags & IE_VVC.LOOP,
				);
				if (seq3 >= 0) this.anims[P_RELEASE * MAX_ORIENT + i] = this.prepareAnimation(af, seq3, i);
			}
		}
		this.setPhase(P_ONSET);
		// :310 — TranslucentShadows = core->GetDictionary().Get("Translucent Shadows", 0).
		if (this.getDictionary) translucentShadows = this.getDictionary().get("Translucent Shadows", 0);
		return true;
	}

	/** UpdatePhase (ScriptedAnimation.cpp:434–516) — the phase timing machine. `Delay` is measured in
	 * FRAMES, not milliseconds (it is subtracted with the frame count `inc`, :455).
	 * — verified, unit-tested (r1868-scriptedanimation-bodies.test.js). */
	updatePhase() {
		const game = this.game;
		if (this.justCreated) {
			if (this.Phase === P_NOTINITED) {
				Log(LogLevel.ERROR, "ScriptedAnimation", "Not fully initialised VVC!"); // ScriptedAnimation.cpp:437
				return true;
			}
			const time = this.getMilliseconds();
			if (this.starttime === 0) this.starttime = time;
			let inc = 0;
			if (time - this.starttime >= Math.trunc(1000 / this.FrameRate)) {
				inc = Math.trunc(((time - this.starttime) * this.FrameRate) / 1000);
				this.starttime += Math.trunc((inc * 1000) / this.FrameRate);
			}
			if (this.Delay >= inc) {
				this.Delay -= inc;
				return false;
			}
			this.Delay = 0;
			// ScriptedAnimation.cpp:460–462 checks the full dword before CreateLight narrows it.
			if (this.SequenceFlags & IE_VVC.LIGHTSPOT && this.LightZ) {
				this.light = createLight(new Size(this.LightX, this.LightY), this.LightZ, {
					videoDriver: this.videoDriver,
				});
			}
			if (this.Duration !== 0xffffffff) this.Duration = (this.Duration + game.gameTime) >>> 0;
			this.justCreated = false;
		}
		// :471–472 — looping forever and bumped by an effect.
		if (
			this.effect_owned &&
			this.SequenceFlags & IE_VVC.LOOP &&
			this.Duration === 0xffffffff &&
			!this.active
		) {
			this.playOnce();
		}
		// the upstream `goto retry` loop.
		// bound: incrementPhase() raises Phase and the walk returns past P_RELEASE (upstream's `goto retry`, :473–480).
		for (;;) {
			if (this.Phase > P_RELEASE) return true;
			const anim = this.anims[this.Phase * MAX_ORIENT + this.Orientation];
			if (!anim) {
				this.incrementPhase();
				continue;
			}
			if (game.isTimestopActive()) return false;
			const frame = anim.nextFrame();
			if (this.Phase === P_HOLD && game.gameTime > this.Duration) {
				this.incrementPhase();
				continue;
			}
			if (this.SequenceFlags & IE_VVC.FREEZE) return false;
			if (!frame || anim.endReached) {
				// :494 — the freeze fading effect (see ice dagger).
				if (frame && this.Fade && this.Tint.a && this.Phase === P_HOLD) {
					if (this.Tint.a <= this.Fade) return true;
					this.Tint.a -= this.Fade;
					return false;
				}
				this.incrementPhase();
				continue;
			}
			return false;
		}
	}

	/** IncrementPhase (ScriptedAnimation.cpp:553–560) — verified, unit-tested (r1867-scriptedanimation-unmentioned.test.js). */
	incrementPhase() {
		if (this.Phase === P_HOLD && this.soundHandle && this.SequenceFlags & IE_VVC.LOOP) {
			this.soundHandle.stopLooping();
		}
		this.Phase++;
	}

	/** UpdateDrawingState (ScriptedAnimation.cpp:562–586) — verified, unit-tested (r1868-scriptedanimation-bodies.test.js). */
	updateDrawingState(orientation) {
		if (!(this.OrientationFlags & IE_VVC_FACE.FIXED)) this.setOrientation(orientation);
		if (this.twin) this.twin.updateDrawingState(orientation);
		if (this.updatePhase()) return true; // expired
		if (this.justCreated) return false; // delayed
		this.updateSound();
		return false;
	}

	/** Draw (ScriptedAnimation.cpp:588–649) — through the injected video driver.
	 * — verified, unit-tested (r1868-scriptedanimation-bodies.test.js). */
	draw(vp, tint, height, flags) {
		// ScriptedAnimation.cpp:588 takes `Color tint` BY VALUE, so the COLOR_MOD step
		// below only modifies this entry's copy. The port mutated the caller's object,
		// which double-tinted every later entry of a multi-entry VEF (w9-EFFECTS-3).
		if (this.twin) this.twin.draw(vp, new Color(tint.r, tint.g, tint.b, tint.a), height, flags);
		if (this.justCreated) return;
		let bf = flags;
		if (this.Transparency & IE_VVC.TRANSPARENT) bf |= BlitFlags.HALFTRANS;
		if (this.Transparency & IE_VVC.SEPIA) bf |= BlitFlags.SEPIA;
		if (this.Transparency & IE_VVC.NO_SEPIA) bf &= ~BlitFlags.SEPIA >>> 0;
		if (this.Transparency & IE_VVC.TINT) bf |= BlitFlags.COLOR_MOD | BlitFlags.ALPHA_MOD;
		if (this.Transparency & IE_VVC.BLENDED) bf |= BlitFlags.ONE_MINUS_DST;
		if (this.Transparency & IE_VVC.NO_TIMESTOP) bf &= ~BlitFlags.GREY >>> 0;
		else if (this.Transparency & IE_VVC.GREYSCALE) bf |= BlitFlags.GREY;
		// ShaderTint (Video/Pixels.h:120–125: r/g/b scaled, alpha untouched) on a LOCAL
		// copy — see the by-value note above.
		const useTint =
			bf & BlitFlags.COLOR_MOD
				? new Color(
						(this.Tint.r * tint.r) >> 8,
						(this.Tint.g * tint.g) >> 8,
						(this.Tint.b * tint.b) >> 8,
						tint.a,
					)
				: tint;
		const p = new Point(
			this.Pos.x - vp.x + this.XOffset,
			this.Pos.y - vp.y - this.ZOffset + this.YOffset,
		);
		if (this.SequenceFlags & IE_VVC.HEIGHT) p.y -= height;
		if (this.SequenceFlags & IE_VVC.NOCOVER || this.Transparency & IE_VVC.NOCOVER_2) {
			bf &= ~BlitFlags.STENCIL_MASK >>> 0;
		}
		if (this.Transparency & IE_VVC.MIRRORX && this.Orientation >= Orient.N) bf |= BlitFlags.MIRRORX;
		if (
			this.Transparency & IE_VVC.MIRRORY &&
			this.Orientation >= Orient.WNW &&
			this.Orientation < Orient.E
		) {
			bf |= BlitFlags.MIRRORY;
		}
		const anim = this.anims[this.Phase * MAX_ORIENT + this.Orientation];
		if (anim) {
			this.videoDriver?.blitGameSpriteWithPalette(
				anim.currentFrame(),
				this.palette,
				p,
				bf | BlitFlags.BLENDED,
				useTint,
			);
		}
		if (this.light)
			this.videoDriver?.blitGameSprite(this.light, p, bf | BlitFlags.BLENDED, useTint);
	}

	/**
	 * Port addition (rule 12). Upstream's core->GetAudioPlayback() always exists and boot
	 * always injects it (boot.js:1769). A harness without the seam plays nothing, the way
	 * AudioPlayback does with no driver, and says so once per animation instead of silently.
	 */
	#noAudioSeam() {
		if (this.audioSeamWarned) return;
		this.audioSeamWarned = true;
		Log(
			LogLevel.WARNING,
			"ScriptedAnimation",
			"no audio playback seam; VVC onset/hold/release sounds are silent",
		);
	}

	/** StopSound (ScriptedAnimation.cpp:518–524) — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	stopSound() {
		if (this.soundHandle) {
			this.soundHandle.stop();
			this.soundHandle = null;
		}
	}

	/** UpdateSound (ScriptedAnimation.cpp:526–551) — through the injected audio.
	 * — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	updateSound() {
		if (this.Delay > 0 || this.SoundPhase > P_RELEASE) return;
		if (!this.audio) {
			this.#noAudioSeam();
			return;
		}
		const currentSoundPos = new Point(this.Pos.x + this.XOffset, this.Pos.y + this.YOffset);
		if (!this.soundHandle?.isPlaying()) {
			while (this.SoundPhase <= P_RELEASE && this.sounds[this.SoundPhase] === "") this.SoundPhase++;
			if (this.SoundPhase <= P_RELEASE) {
				// upstream declares `bool loop` (:539), so the flag is coerced rather than
				// stored as the raw mask bit — a PlaybackConfig.loop of 1 is not a bool (SA-3).
				const loop = this.SoundPhase === P_HOLD && (this.SequenceFlags & IE_VVC.LOOP) !== 0;
				const config = this.audio.settings.configPresetByChannel(SFX_CHANNEL_HITS, currentSoundPos);
				config.loop = loop;
				this.soundHandle = this.audio.playback.play(this.sounds[this.SoundPhase], config);
				this.SoundPhase++;
			}
		} else if (this.soundPos.x !== currentSoundPos.x || this.soundPos.y !== currentSoundPos.y) {
			this.soundHandle.setPosition(currentSoundPos);
			this.audio.spatialMonitor.updateSoundForHandle(this.soundHandle);
			this.soundPos = currentSoundPos;
		}
	}

	/** GetPaletteCopy (ScriptedAnimation.cpp:704–719) — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	getPaletteCopy() {
		if (this.palette) return;
		// the first position may not hold a resource, hence the cycle.
		for (const anim of this.anims) {
			if (!anim) continue;
			const spr = anim.getFrame(0);
			if (!spr) continue;
			const sprPal = spr.getPalette();
			if (!sprPal) {
				// Upstream dereferences it (`*spr->GetPalette()`, :716) and would crash; a
				// frame with no palette just leaves the animation's own palette unset, and
				// says so once (rule 12).
				if (!this.paletteSkipWarned) {
					this.paletteSkipWarned = true;
					Log(
						LogLevel.WARNING,
						"ScriptedAnimation",
						"GetPaletteCopy: a phase frame has no palette; the copy stays unset",
					);
				}
				continue;
			}
			this.palette = sprPal.copy();
			this.palette.translucentShadowColor(translucentShadows);
			break;
		}
	}

	/** SetFullPalette(ResRef) (ScriptedAnimation.cpp:349–355) — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	setFullPalette(paletteResRef) {
		this.palette = this.getPalette(paletteResRef);
		if (this.twin) this.twin.setFullPalette(paletteResRef);
	}

	/** SetFullPalette(int) (ScriptedAnimation.cpp:357–363) — own name + index.
	 * — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	setFullPaletteIdx(idx) {
		// Format("{:.7}{}", ResName, idx) — first 7 chars of ResName + idx.
		this.setFullPalette(`${this.ResName.slice(0, 7)}${idx}`);
	}

	/** SetPalette (ScriptedAnimation.cpp:365–382) — gradient slot.
	 * — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	setPalette(gradient, start = -1) {
		this.getPaletteCopy();
		if (!this.palette) return;
		const slot = start === -1 ? 4 : start; // local; upstream mutates start
		const PALSIZE = 12;
		const pal16 = this.getPalette16(gradient);
		this.palette.copyColors(slot, pal16.slice(0, PALSIZE));
		if (this.twin) this.twin.setPalette(gradient, start);
	}

	/** AlterPalette (ScriptedAnimation.cpp:722–731) — verified, unit-tested (r1870-scriptedanimation-vvc.test.js). */
	alterPalette(mod) {
		this.getPaletteCopy();
		if (!this.palette) return;
		this.palette = setupGlobalRGBModification(this.palette, mod);
		if (this.twin) this.twin.alterPalette(mod);
	}
}
