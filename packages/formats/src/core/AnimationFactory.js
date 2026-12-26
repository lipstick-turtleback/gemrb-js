// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/AnimationFactory.cpp core/AnimationFactory.h
// Purpose: AnimationFactory implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/AnimationFactory.h + AnimationFactory.cpp
// (round 385, wave 6). A BAM-backed frame store: cycles index ranges of
// frames through a frame-lookup table (FLTable); GetCycle builds an Animation
// from a cycle's frames.
//
// Deviation: core->GetAnimationFPS (animfps.2da) is injected via options
// (default ANI_DEFAULT_FRAMERATE). Frames are Sprite2D objects.

import { SClassID } from "../includes/SClassID.js";
import { ANI_DEFAULT_FRAMERATE, Animation } from "./Animation.js";
import { FactoryObject } from "./FactoryObject.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";

/** AnimationFactory::CycleEntry (AnimationFactory.h:21–24). */
export class CycleEntry {
	constructor(framesCount = 0, firstFrame = 0) {
		this.FramesCount = framesCount;
		this.FirstFrame = firstFrame;
	}
}

/** AnimationFactory (AnimationFactory.h:16–47). */
export class AnimationFactory extends FactoryObject {
	static InvalidIndex = 0xffff; // index_t(-1), AnimationFactory.h:19

	constructor(resref, frames = [], cycles = [], FLTable = [], options = {}) {
		super(resref, SClassID.IE_BAM_CLASS_ID); // AnimationFactory.cpp:15
		this.frames = frames; // AnimationFactory.h:42
		this.cycles = cycles; // AnimationFactory.h:43
		this.FLTable = FLTable; // AnimationFactory.h:44
		// AnimationFactory.cpp:23 — fps from animfps.2da (injected).
		this.fps = options.getAnimationFPS?.(resref) ?? ANI_DEFAULT_FRAMERATE;
		// Animation::NextFrame reads core's GetMilliseconds (Animation.cpp:71–121): the
		// engine's injected time service, so animations follow the game clock.
		this.getMilliseconds = options.getMilliseconds ?? null;
	}

	/**
	 * Port addition (r2303, IWE-2; decisions.md): replace every frame with its
	 * `Video::SpriteScaleDown` copy (Video.cpp:217–240, the call `Button::SetPicture` makes at
	 * Button.cpp:603–608). The game profile asks for it for GUI BAMs it ships at a multiple of
	 * their CHU size; upstream has no counterpart. It runs once per factory, over the factory's
	 * own fixed frame list.
	 * @param {number} ratio integer downscale ratio (> 1)
	 * @param {{spriteScaleDown(sprite: object, ratio: number): object|null}} video
	 * @returns {boolean} whether the frames were replaced
	 */
	scaleFramesDown(ratio, video) {
		if (!Number.isInteger(ratio) || ratio <= 1 || typeof video?.spriteScaleDown !== "function") {
			Log(
				LogLevel.ERROR,
				"AnimationFactory",
				"{}: cannot scale frames down by {}",
				this.resRef,
				ratio,
			);
			return false;
		}
		this.frames = this.frames.map((sprite) =>
			sprite ? (video.spriteScaleDown(sprite, ratio) ?? sprite) : sprite,
		);
		return true;
	}

	/** GetCycle (AnimationFactory.cpp:26–41). */
	getCycle(cycle) {
		if (cycle >= this.cycles.length || this.cycles[cycle].FramesCount === 0) return null;
		const ff = this.cycles[cycle].FirstFrame;
		const lf = ff + this.cycles[cycle].FramesCount;
		const animframes = [];
		for (let i = ff; i < lf; i++) {
			animframes.push(this.getFrameWithoutCycle(this.FLTable[i]));
		}
		return new Animation(
			animframes,
			this.fps,
			this.getMilliseconds ? { getMilliseconds: this.getMilliseconds } : {},
		);
	}

	/** GetFrame (AnimationFactory.cpp:44–55) — frame of a cycle (default 0). */
	getFrame(index, cycle = 0) {
		if (cycle >= this.cycles.length) return null;
		const ff = this.cycles[cycle].FirstFrame;
		const fc = this.cycles[cycle].FramesCount;
		if (index >= fc) return null;
		return this.getFrameWithoutCycle(this.FLTable[ff + index]);
	}

	/** GetFrameWithoutCycle (AnimationFactory.cpp:57–63). */
	getFrameWithoutCycle(index) {
		// Some shipped FLTs contain 0xffff. GemRB indexes directly
		// (AnimationFactory.cpp:36,54); preserve the timing with an empty sprite.
		return this.frames[index] ?? null;
	}

	/** GetCycleCount (AnimationFactory.h:35). */
	getCycleCount() {
		return this.cycles.length;
	}

	/** GetFrameCount (AnimationFactory.h:36). */
	getFrameCount() {
		return this.frames.length;
	}

	/** GetCycleSize (AnimationFactory.cpp:65–70). */
	getCycleSize(idx) {
		if (idx >= this.cycles.length) return 0;
		return this.cycles[idx].FramesCount;
	}
}
