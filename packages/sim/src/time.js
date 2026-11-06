// GlobalTimer port: the real-time accumulator in front of the fixed-rate
// world clock. Mirrors GemRB's core/GlobalTimer.cpp — RealTime advances
// unconditionally (it drives UI/animation), while world ticks only fire
// when the timer is not frozen/paused. Pure: no rAF, no Date.now — the
// host feeds elapsed milliseconds to update().
// SPDX-License-Identifier: GPL-2.0-or-later

/** Canonical logical tick rate (Interface.h:101 defaultTicksPerSec). */
export const DEFAULT_TICKS_PER_SEC = 15;

/**
 * Time table (GemRB Interface.cpp:895-915 ReadGameTimeTable). The BG2
 * gametime.2da values plus GemRB's fixed hour/day assumptions; hosts may
 * override from the loaded table. All `size` fields are in logical ticks.
 */
export function timeStruct({
	roundSec = 6,
	hourSec = 300,
	ticksPerSec = DEFAULT_TICKS_PER_SEC,
} = {}) {
	const hourSize = hourSec * ticksPerSec; // 4500 ticks per in-game hour
	const daySec = hourSec * 24;
	return Object.freeze({
		ticksPerSec, // logical tick rate used for all time math
		roundSec,
		roundSize: roundSec * ticksPerSec, // AD&D round = 90 ticks
		hourSec, // Interface.cpp:908 (fixed "move to table if pst differs")
		hourSize,
		daySec,
		daySize: daySec * ticksPerSec, // 108000 ticks per day
	});
}

/** Hour of the in-game day from a GameTime tick count (Interface.h:115). */
export function getHour(gameTimeTicks, time = timeStruct()) {
	return Math.floor((Math.floor(gameTimeTicks / time.ticksPerSec) % time.daySec) / time.hourSec);
}

/**
 * Accumulator in front of the world clock. `update()` returns the number
 * of world ticks the host must run this frame; frozen/paused returns 0 but
 * still advances `realTimeMs` (GlobalTimer.cpp:158-170 — RealTime runs
 * while fading, shaking and in frozen dialogs).
 */
export class GlobalTimer {
	/**
	 * @param {{ worldTicksPerSec?: number }} [opts] how many world ticks
	 *   per real second the loop runs (GemRB `Time.ticksPerSec`, config;
	 *   BG2 ships 15 but GemRB's default host runs faster).
	 */
	constructor({ worldTicksPerSec = 60 } = {}) {
		/** ms per one world tick (Interface.cpp:995 `oneTick`). */
		this.oneTick = 1000 / worldTicksPerSec;
		/** ms of real time; advances even while frozen (GlobalTimer.cpp:163). */
		this.realTimeMs = 0;
		/** ms carried over between frames; < oneTick. */
		this.accumulatorMs = 0;
		/** ref-counted freeze (dialogs, cutscenes, menus). */
		this.freezeCount = 0;
		/** hard pause flag (GemRB `Paused`). */
		this.paused = false;
	}

	get frozen() {
		return this.paused || this.freezeCount > 0;
	}

	/** Freeze the world clock (dialogs, cutscenes, menus — DF_FREEZE_SCRIPTS). */
	freeze() {
		this.freezeCount++;
		return this;
	}

	/** @returns {number} remaining freeze depth after this unfreeze. */
	unfreeze() {
		this.freezeCount = Math.max(0, this.freezeCount - 1);
		return this.freezeCount;
	}

	/** @param {boolean} value */
	setPaused(value) {
		this.paused = !!value;
		return this;
	}

	/**
	 * Feed elapsed real time; returns whole world ticks to run.
	 * @param {number} deltaMs elapsed since last call (>= 0)
	 * @returns {number} world ticks the caller must advance
	 */
	update(deltaMs) {
		if (!(deltaMs >= 0)) throw new RangeError(`GlobalTimer.update expects ms >= 0, got ${deltaMs}`);
		this.realTimeMs += deltaMs;
		if (this.frozen) {
			this.accumulatorMs = 0; // GemRB restarts the tick interval after unfreeze
			return 0;
		}
		this.accumulatorMs += deltaMs;
		const ticks = Math.floor(this.accumulatorMs / this.oneTick);
		this.accumulatorMs -= ticks * this.oneTick;
		return ticks;
	}
}
