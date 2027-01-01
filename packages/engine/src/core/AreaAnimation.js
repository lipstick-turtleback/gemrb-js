// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/AreaAnimation.cpp core/AreaAnimation.h
// Purpose: AreaAnimation implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/AreaAnimation.h + AreaAnimation.cpp
// (round 386, wave 6). An area-placed animation: a BAM resource expanded into
// per-cycle Animation pieces, scheduled by the appearance bits, optionally
// synced to a master, mirrored, tinted and drawn through the video driver.
//
// Deviations: gamedata (GetFactoryResourceAs / GetPalette), the global time
// struct (Schedule) and the VideoDriver (Draw) are injected via options. The
// flags/animFlags C++ union becomes a single `flags` field (same bits). The two
// upstream ERROR logs ARE present, each cited at its own `Log` call (`initAnimation`:
// "Cannot load animation" AreaAnimation.cpp:55 and "Will not load empty animation"
// AreaAnimation.cpp:61 — the `Log` statements themselves, not the `if` lines above
// them). They are rule-12 diagnostics, not presentation — do not delete them
// (corrected r1640, wave-7 W7-13; wave-17 S2-07 appended port line numbers here and
// read them back as oracle lines, corrected in wave-18 S2-01).

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { defaultTimeStruct, schedule } from "./Core.js";
import { VideoDriver } from "./Video/Video.js";

/** ANI_PRI_BACKGROUND (AreaAnimation.h:18). */
export const ANI_PRI_BACKGROUND = -9999;

/** AreaAnimation::Flags (AreaAnimation.h:23–44). */
export const AreaAnimationFlags = Object.freeze({
	None: 0,
	Active: 1, // Animation::Flags::Active
	BlendBlack: 2, // Animation::Flags::BlendBlack
	NoShadow: 4,
	Once: 8, // Animation::Flags::Once
	Sync: 16, // Animation::Flags::Sync
	RandStart: 32, // Animation::Flags::RandStart
	NoWall: 64,
	NotInFog: 0x80,
	Background: 0x100,
	AllCycles: 0x200,
	Palette: 0x400,
	Mirror: 0x800,
	Combat: 0x1000,
	PSTBit14: 0x2000,
	Film: 0x2000, // Enhanced Editions: BAM names a WBM film (AREAFILM-1)
	Stenciled: 0x4000, // Enhanced Editions: walls cover the film
});

/** AreaAnimation (AreaAnimation.h:20–90). */
export class AreaAnimation {
	constructor(src = null, options = {}) {
		this.getFactoryResource = options.getFactoryResource ?? (() => null);
		this.getPalette = options.getPalette ?? (() => null);
		this.timeStruct = options.timeStruct ?? defaultTimeStruct();
		/** Port addition (AREAFILM-1): (ref) => is there a film of this name, and the film itself. */
		this.films = options.films ?? null;
		this.isWaterFilm = false;
		this.isFilm = false;
		this._videoDriver = options.videoDriver ?? null;

		this.animation = []; // AreaAnimation.h:46
		this.Pos = new Point(0, 0); // AreaAnimation.h:48
		this.appearance = 0; // AreaAnimation.h:49
		this.flags = AreaAnimationFlags.None; // AreaAnimation.h:53 (union)
		this.originalFlags = AreaAnimationFlags.None; // AreaAnimation.h:57
		this.sequence = 0; // AreaAnimation.h:59
		this.frame = 0; // AreaAnimation.h:60
		this.transparency = 0; // AreaAnimation.h:62
		this.height = 0; // AreaAnimation.h:63
		this.startFrameRange = 0; // AreaAnimation.h:65
		this.skipcycle = 0; // AreaAnimation.h:66
		this.startchance = 0; // AreaAnimation.h:67
		this.unknown48 = 0; // AreaAnimation.h:68
		this.Name = ""; // AreaAnimation.h:70
		this.BAM = ""; // AreaAnimation.h:71
		this.PaletteRef = ""; // AreaAnimation.h:72
		this.palette = null; // AreaAnimation.h:74

		if (src) this.copyFrom(src); // AreaAnimation::AreaAnimation (AreaAnimation.cpp:46–49)
	}

	/** The video driver: an injected one (tests), else the engine-wide VideoDriver (Video.h:208). */
	get videoDriver() {
		return this._videoDriver ?? VideoDriver;
	}

	set videoDriver(v) {
		this._videoDriver = v;
	}

	/** operator= (AreaAnimation.cpp:17–44). */
	copyFrom(src) {
		this.animation = [...src.animation]; // a vector copy, not shared
		this.sequence = src.sequence;
		this.flags = src.flags;
		this.originalFlags = src.originalFlags;
		this.Pos = src.Pos;
		this.appearance = src.appearance;
		this.frame = src.frame;
		this.transparency = src.transparency;
		this.height = src.height;
		this.startFrameRange = src.startFrameRange;
		this.skipcycle = src.skipcycle;
		this.startchance = src.startchance;
		// Port deviation (rule 25; AREAFILM-1): :27 resets it, and the next save loses the size of a film
		this.unknown48 = src.unknown48;
		this.PaletteRef = src.PaletteRef;
		this.Name = src.Name;
		this.BAM = src.BAM;
		this.palette = src.palette ? src.palette.copy() : null;
		this.initAnimation(); // :33 — handles the rest, resets animCount
		return this;
	}

	/** InitAnimation (AreaAnimation.cpp:51–103). */
	initAnimation() {
		// Port addition (AREAFILM-1). PST has another use for the bit, so the film must exist too.
		this.isFilm = Boolean(this.flags & AreaAnimationFlags.Film && this.films?.has(this.BAM));
		if (this.isFilm) {
			// WATERFILM-1: the opaque film of ripples (WTDBL), as large as the map, belongs on the water alone. The port has
			// no mask of the water, so it is left out; the water itself moves without it.
			const seen =
				AreaAnimationFlags.Stenciled | AreaAnimationFlags.BlendBlack | AreaAnimationFlags.NoShadow;
			this.isWaterFilm = (this.flags & seen) === AreaAnimationFlags.Stenciled;
			if (this.isWaterFilm)
				Log(LogLevel.DEBUG, "Map", "The film {} is not drawn: no mask of the water", this.BAM);
			return;
		}
		const af = this.getFactoryResource(this.BAM);
		if (!af) {
			Log(LogLevel.ERROR, "Map", "Cannot load animation: {}", this.BAM); // AreaAnimation.cpp:55
			return;
		}
		const animCount = af.getCycleCount();
		if (!animCount) {
			Log(LogLevel.ERROR, "Map", "Will not load empty animation: {}", this.BAM); // AreaAnimation.cpp:61
			return;
		}

		const getAnimationPiece = (animCycle) => {
			let anim = af.getCycle(animCycle);
			if (!anim) anim = af.getCycle(0); // :58–59
			anim.gameAnimation = true; // :64 — stops when the game is stopped
			anim.setFrame(this.frame); // :65
			// :66 — animFlags is the union alias of flags; drop the AnimMask bits.
			anim.flags = (this.flags & (~AnimationFlags.AnimMask >>> 0)) >>> 0;
			anim.pos = this.Pos; // :67
			if (this.flags & AreaAnimationFlags.Mirror) {
				anim.mirrorAnimation(BlitFlags.MIRRORX); // :69
			}
			return anim;
		};

		const existingcount = Math.min(this.animation.length, animCount);
		if (this.flags & AreaAnimationFlags.AllCycles && animCount > 0) {
			let i = 0;
			for (; i < existingcount; i++) this.animation[i] = getAnimationPiece(i);
			for (; i < animCount; i++) this.animation.push(getAnimationPiece(i));
		} else if (animCount) {
			this.animation.push(getAnimationPiece(this.sequence));
		}
		if (this.flags & AreaAnimationFlags.Palette) this.setPalette(this.PaletteRef);
	}

	/** SetPalette (AreaAnimation.cpp:107–112). */
	setPalette(pal) {
		this.flags |= AreaAnimationFlags.Palette;
		this.PaletteRef = pal;
		this.palette = this.getPalette(this.PaletteRef);
	}

	/** Schedule (AreaAnimation.cpp:114–122) — the appearance bits vs gametime. */
	schedule(gametime) {
		if (!(this.flags & AreaAnimationFlags.Active)) return false;
		return schedule(this.appearance, gametime, this.timeStruct);
	}

	/** GetHeight (AreaAnimation.cpp:124–127). */
	getHeight() {
		if (this.flags & AreaAnimationFlags.Background) return ANI_PRI_BACKGROUND;
		// a film is placed by its upper corner, and covers who stands in it: it is sorted by its foot (AREAFILM-1)
		return this.isFilm ? this.height + (this.unknown48 >>> 16) : this.height;
	}

	/** DrawingRegion (AreaAnimation.cpp:129–142). */
	drawingRegion() {
		if (this.isFilm) {
			// the size on the map; a film is stored smaller
			const size = this.isWaterFilm ? 0 : this.unknown48;
			return new Region(this.Pos.x, this.Pos.y, size & 0xffff, size >>> 16);
		}
		const r = new Region(this.Pos.x, this.Pos.y, 0, 0);
		let ac = this.animation.length;
		while (ac--) {
			const anim = this.animation[ac];
			const animRgn = new Region(
				anim.animArea.x,
				anim.animArea.y,
				anim.animArea.w,
				anim.animArea.h,
			);
			animRgn.x += this.Pos.x;
			animRgn.y += this.Pos.y;
			r.expandToRegion(animRgn);
		}
		return r;
	}

	/** Draw (AreaAnimation.cpp:144–162) — through the injected video driver. */
	draw(viewport, tint, bf) {
		let flags = bf; // local copy; upstream mutates the bf parameter
		if (this.transparency) {
			tint.a = 255 - this.transparency;
			flags |= BlitFlags.ALPHA_MOD;
		} else {
			tint.a = 255;
		}
		if (this.isWaterFilm) return;
		if (this.isFilm) {
			// Port addition (AREAFILM-1): water, mist and light, laid over the map
			const clearBlack = Boolean(
				this.flags & (AreaAnimationFlags.BlendBlack | AreaAnimationFlags.NoShadow),
			);
			const dst = this.drawingRegion();
			dst.x -= viewport.x;
			dst.y -= viewport.y;
			const moving = bf & BlitFlags.GREY ? false : undefined; // timestop
			const film = this.films.get(this.BAM);
			film?.draw(this.videoDriver, dst, flags, tint, moving, clearBlack);
			return;
		}
		if (this.flags & AreaAnimationFlags.BlendBlack) flags |= BlitFlags.ONE_MINUS_DST;
		let ac = this.animation.length;
		while (ac--) {
			const anim = this.animation[ac];
			const p = new Point(this.Pos.x - viewport.x, this.Pos.y - viewport.y);
			this.videoDriver?.blitGameSpriteWithPalette(
				anim.currentFrame(),
				this.palette,
				p,
				flags,
				tint,
			);
		}
	}

	/** Update (AreaAnimation.cpp:164–186). */
	update(master) {
		if (this.animation.length === 0) return;
		const firstAnim = this.animation[0];
		if (master && firstAnim.flags & AnimationFlags.Sync) {
			firstAnim.getSyncedNextFrame(master.animation[0]);
		} else {
			firstAnim.nextFrame();
		}
		for (let idx = 1; idx < this.animation.length; idx++) {
			const anim = this.animation[idx];
			if (anim.flags & AnimationFlags.Sync) {
				anim.getSyncedNextFrame(firstAnim);
			} else {
				anim.nextFrame();
			}
		}
	}
}

/**
 * The RandStart law (AREImporter.cpp:1196–1200): when RandStart is set, the stored
 * frame is REPLACED by RAND(0, startFrameRange-1) at area import and startFrameRange
 * cleared. importArea applies it with the engine roll seam; this helper mirrors that
 * law for hosts that need it post-hoc. @param anim @param roll core->Roll seam
 */
export function areaAnimStartFrame(anim, roll) {
	if (anim._startFrame != null) return anim._startFrame;
	let f = anim.frame ?? 0;
	if ((anim.flags ?? 0) & AreaAnimationFlags.RandStart && anim.startFrameRange > 0 && roll) {
		f = roll(1, anim.startFrameRange, -1); // RAND(0, range-1)
	}
	anim._startFrame = f;
	return f;
}
