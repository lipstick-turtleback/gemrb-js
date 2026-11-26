// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/Ambient.cpp core/Audio/Ambient.h
// Purpose: Ambient sound declaration (point ambient / main ambient) + variance getters.
// Readiness: ported (round 1188)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-status.md
// End GemRB port metadata

// Faithful port of core/Audio/Ambient.{h,cpp} (round 1188).

import { RAND } from "../RNG.js";

// Ambient flags (Ambient.h:13–17).
export const IE_AMBI_ENABLED = 1; // :13
export const IE_AMBI_LOOPING = 2; // :14 — "useless: if unset, the original looped the sound only when the game isn't paused" (:14 comment)
export const IE_AMBI_MAIN = 4; // :15 — ignore origin/radius
export const IE_AMBI_RANDOM = 8; // :16 — random selection instead of sequential
export const IE_AMBI_HIMEM = 16; // :17 — skip on low-mem systems
export const IE_AMBI_NOSAVE = 32; // :18 — GemRB internal flag: don't save to area

/** Ambient (Ambient.h:20–57). */
export class Ambient {
	constructor() {
		this.name = ""; // :43 ieVariable
		this.origin = { x: 0, y: 0 }; // :44 Point
		this.sounds = []; // :45
		this.radius = 0; // :46
		this.gain = 0; // :47 percent
		this.gainVariance = 0; // :48
		this.interval = 0; // :49 — no pauses if zero
		this.intervalVariance = 0; // :50
		this.pitchVariance = 0; // :51
		this.appearance = 0; // :52
		this.flags = 0; // :53
	}

	/** operator== (Ambient.h:22) — identity by origin + name. */
	isEqualTo(b) {
		return this.origin === b.origin && this.name === b.name; // :22
	}

	getName() {
		return this.name; // :24
	}

	getOrigin() {
		return this.origin; // :25
	}

	getRadius() {
		return this.radius; // :26
	}

	getGain() {
		return this.gain; // :27
	}

	/** GetTotalGain (Ambient.cpp:13–21). */
	getTotalGain() {
		let g = this.gain; // :15
		if (this.gainVariance !== 0) {
			// :17 — variance is capped at half the gain
			const capped = Math.min(this.gainVariance, Math.trunc(this.gain / 2));
			g += RAND(0, 2 * capped) - capped; // :18
		}
		return g; // :20
	}

	/** GetSound (Ambient.h:28–32) — out of range returns the empty resref. */
	getSound(i) {
		if (i < this.sounds.length) return this.sounds[i]; // :29
		return ""; // :31
	}

	getInterval() {
		return this.interval; // :34
	}

	getIntervalVariance() {
		return this.intervalVariance; // :35
	}

	/** GetTotalInterval (Ambient.cpp:23–31). */
	getTotalInterval() {
		let i = this.interval; // :25
		if (this.intervalVariance !== 0) {
			const capped = Math.min(this.intervalVariance, Math.trunc(this.interval / 2)); // :27
			i += RAND(0, 2 * capped) - capped; // :28
		}
		return i; // :30
	}

	/** GetTotalPitch (Ambient.cpp:33–40) — base 100, variance is uncapped. */
	getTotalPitch() {
		let p = 100; // :35
		if (this.pitchVariance !== 0) {
			p += RAND(0, 2 * this.pitchVariance) - this.pitchVariance; // :37
		}
		return p; // :39
	}

	getAppearance() {
		return this.appearance; // :41
	}

	getFlags() {
		return this.flags; // :42
	}

	setActive() {
		this.flags |= IE_AMBI_ENABLED; // h:49
	}

	setInactive() {
		this.flags &= ~IE_AMBI_ENABLED; // h:50
	}
}
