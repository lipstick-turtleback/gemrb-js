// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Animation.cpp core/Animation.h
// Purpose: Animation implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Animation.h + Animation.cpp (round 385,
// wave 6). A frame sequence with fps-driven playback: NextFrame advances by
// whole frame deltas (slow renders skip frames), Once stops at the last
// frame, looping wraps, RandStart picks a random start frame, and
// GetSyncedNextFrame locks a slave to a master's phase.
//
// Deviations: GetMilliseconds (Animation.cpp:64,89 — core->GetMilliseconds, the
// platform time service) and core->IsFreezed (the game pause state) are injected.
// The clock is the engine's ONE clock (setAnimationClock, installed by
// Interface::SetTimerClock): an Animation built without an explicit
// `getMilliseconds` follows it instead of opening a second `Date.now()` clock.
// IsFreezed is likewise the engine's ONE freeze query (setAnimationFreezeProbe,
// installed by Interface.js with its IsFreezed); an Animation built without an
// explicit `isFreezed` follows it, and a harness that never loads Interface sees
// "never frozen" (audit-pause-2026-12-12 PAU-1). The MESSAGE "inactive" Log calls are
// presentation (omitted). Frames are Sprite2D objects (Frame region + renderFlags);
// the raster is host-side.

import { Region } from "./Region.js";
import { RAND } from "./RNG.js";
import { BlitFlags } from "./Sprite2D.js";

/** ANI_DEFAULT_FRAMERATE (Animation.h:19). */
export const ANI_DEFAULT_FRAMERATE = 15.0;

/** Animation::Flags (Animation.h:26–35). */
export const AnimationFlags = Object.freeze({
	None: 0,
	Active: 1,
	BlendBlack: 2,
	Unused: 4, // keep compatible with AreaAnimation::Flags
	Once: 8,
	Sync: 16,
	RandStart: 32,
	AnimMask: 0xc4,
});

/**
 * The engine's animation clock (Animation.cpp:64/89 `GetMilliseconds()`), the same
 * service Interface::SetTimerClock installs for the timer deque — one clock, not one
 * per Animation (wave-7 F13). Interface calls setAnimationClock from setTimerClock,
 * so a host installs it once; the Date.now fallback only covers a harness that never
 * installs one, exactly like the timer clock's own fallback.
 */
let animationClock = () => Date.now();

/** Install the clock Animation::NextFrame reads (port DI seam for GetMilliseconds). */
export function setAnimationClock(fn) {
	animationClock = fn ?? (() => Date.now());
}

/**
 * The engine's freeze query (Animation.cpp:61,85 `core->IsFreezed()`). Interface.js installs
 * its IsFreezed (Interface.cpp:1887–1890) here at module load, so every gameAnimation holds
 * its frame while the soft pause is on and shifts its start time by the gap on resume
 * (Animation.cpp:90–95, the shift at :93). Before that install (a harness without Interface)
 * nothing is frozen.
 */
let animationFreezeProbe = () => false;

/** Does the pause hold everything that moves in the world? */
export const isAnimationFrozen = () => Boolean(animationFreezeProbe());

/** Install the IsFreezed query Animation::NextFrame/LastFrame read (port DI seam). */
export function setAnimationFreezeProbe(fn) {
	animationFreezeProbe = fn ?? (() => false);
}

/** The installed probe, read at call time so install order does not matter. */
const engineIsFreezed = () => animationFreezeProbe();

/** Animation (Animation.h:21–79). */
export class Animation {
	constructor(frames = [], customFPS = ANI_DEFAULT_FRAMERATE, options = {}) {
		this.getMilliseconds = options.getMilliseconds ?? animationClock;
		this.isFreezed = options.isFreezed ?? engineIsFreezed;
		this.frames = frames; // Animation.h:76
		this.starttime = 0; // Animation.h:77
		this.lastTime = 0; // Animation.h:78
		this.endReached = false; // Animation.h:37
		this.looped = false; // Port addition (IDLECYCLE-1): it began anew since someone asked
		this.frameIdx = 0; // Animation.h:38
		this.pos = null; // Animation.h:39 (Point)
		this.fps = ANI_DEFAULT_FRAMERATE; // Animation.h:40
		this.playReversed = false; // Animation.h:41
		this.gameAnimation = false; // Animation.h:42
		this.paused = false; // Animation.h:43
		this.animArea = new Region(); // Animation.h:44
		this.flags = AnimationFlags.None; // Animation.h:45

		// Animation.cpp:16–32 — the frame-bearing constructor.
		if (frames.length > 0) {
			this.frameIdx = RAND(0, frames.length - 1); // :21
			this.flags = AnimationFlags.Active; // :22
			this.fps = customFPS; // :23
			for (const frame of frames) {
				if (!frame) continue;
				// :27–30 — copy the Frame region (value type upstream), negate.
				const r = new Region(frame.Frame.x, frame.Frame.y, frame.Frame.w, frame.Frame.h);
				r.x = -r.x;
				r.y = -r.y;
				this.animArea.expandToRegion(r);
			}
		}
	}

	/** operator bool (Animation.h:48–51). */
	toBoolean() {
		return this.getFrameCount() > 0;
	}

	/** SetFrame (Animation.cpp:34–41). */
	setFrame(index) {
		if (index < this.getFrameCount()) this.frameIdx = index;
		this.starttime = 0;
		this.endReached = false;
		this.looped = false;
	}

	/** GetCurrentFrameIndex (Animation.cpp:43–48). */
	getCurrentFrameIndex() {
		if (this.playReversed) return this.getFrameCount() - this.frameIdx - 1;
		return this.frameIdx;
	}

	/** CurrentFrame (Animation.cpp:50–53). */
	currentFrame() {
		return this.getFrame(this.getCurrentFrameIndex());
	}

	/** LastFrame (Animation.cpp:55–69). */
	lastFrame() {
		if (!(this.flags & AnimationFlags.Active)) return null;
		if (this.gameAnimation && this.isFreezed()) {
			this.starttime = this.lastTime;
		} else if (this.gameAnimation) {
			this.starttime = this.getMilliseconds() - this.lastTime;
		} else {
			this.starttime = this.getMilliseconds();
		}
		return this.frames[this.getCurrentFrameIndex()];
	}

	/** NextFrame (Animation.cpp:71–124). */
	nextFrame() {
		if (!(this.flags & AnimationFlags.Active)) return null;
		const ret = this.frames[this.getCurrentFrameIndex()];
		if (this.endReached && this.flags & AnimationFlags.Once) return ret;

		const delta = Math.trunc(1000 / this.fps); // :84 — tick_t truncation
		let time;
		if (this.gameAnimation && this.isFreezed()) {
			time = this.lastTime;
			this.paused = true;
		} else if (this.gameAnimation) {
			time = this.getMilliseconds();
			if (this.paused) {
				this.paused = false;
				// Animation.cpp:93 — adjust for the pause gap so frames do not skip.
				this.starttime += time - this.lastTime;
			}
			this.lastTime = time;
		} else {
			time = this.getMilliseconds();
			this.lastTime = time;
		}
		if (this.starttime === 0) this.starttime = time; // Animation.cpp:100

		// Animation.cpp:102–108 — skip whole frames when rendering is slow.
		if (time - this.starttime >= delta) {
			const inc = Math.floor((time - this.starttime) / delta);
			// Animation.h:38 — frameIdx is uint16_t, the increment wraps mod 65536.
			this.frameIdx = (this.frameIdx + inc) & 0xffff;
			this.starttime = time;
		}
		if (this.frameIdx >= this.getFrameCount()) {
			if (this.frames.length > 0) {
				if (this.flags & AnimationFlags.Once) {
					this.frameIdx = this.getFrameCount() - 1;
					this.endReached = true;
				} else {
					this.frameIdx %= this.getFrameCount();
					this.endReached = false; // looping, there is no end
					this.looped = true;
				}
			} else {
				this.frameIdx = 0;
				this.endReached = true;
			}
		}
		return ret;
	}

	/** GetSyncedNextFrame (Animation.cpp:126–143). */
	getSyncedNextFrame(master) {
		if (!(this.flags & AnimationFlags.Active)) return null;
		const ret = this.frames[this.getCurrentFrameIndex()];
		this.starttime = master.starttime;
		this.endReached = master.endReached;
		this.lastTime = master.lastTime;
		this.paused = master.paused;
		// :138 — a valid frame even if the master is longer (e.g. ankhegs).
		this.frameIdx = master.frameIdx % this.getFrameCount();
		return ret;
	}

	/** GetFrame (Animation.cpp:145–151). */
	getFrame(i) {
		if (i >= this.getFrameCount()) return null;
		return this.frames[i];
	}

	/** MirrorAnimation (Animation.cpp:153–182). */
	mirrorAnimation(bf) {
		if (bf === BlitFlags.NONE) return;
		for (let i = 0; i < this.frames.length; i++) {
			let sprite = this.frames[i];
			if (!sprite) continue;
			sprite = sprite.copy();
			this.frames[i] = sprite;
			if (bf & BlitFlags.MIRRORX) {
				sprite.renderFlags ^= BlitFlags.MIRRORX;
				sprite.Frame.x = sprite.Frame.w - sprite.Frame.x;
			}
			if (bf & BlitFlags.MIRRORY) {
				sprite.renderFlags ^= BlitFlags.MIRRORY;
				sprite.Frame.y = sprite.Frame.h - sprite.Frame.y;
			}
		}
		if (bf & BlitFlags.MIRRORX) this.animArea.x = -this.animArea.w - this.animArea.x;
		if (bf & BlitFlags.MIRRORY) this.animArea.y = -this.animArea.h - this.animArea.y;
	}

	/** AddAnimArea (Animation.cpp:184–187). */
	addAnimArea(slave) {
		this.animArea.expandToRegion(slave.animArea);
	}

	/** GetFrameCount (Animation.h:66). */
	getFrameCount() {
		return this.frames.length;
	}

	/** IsActive (Animation.cpp:189–192). */
	isActive() {
		return !this.paused;
	}
}
