// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/Ambient.cpp core/Audio/Ambient.h
// Purpose: Ambient implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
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

	/** operator== (Ambient.h:26) — identity by origin VALUE + name (Point::operator==
	 * compares x,y; r1626 EA-D3: the old reference compare was wrong, latent). */
	isEqualTo(b) {
		return this.origin.x === b.origin.x && this.origin.y === b.origin.y && this.name === b.name; // :26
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

	/** GetTotalGain (Ambient.cpp:13–21) — returns ieWord, so the sum wraps mod 2^16
	 * exactly like the C++ uint16_t conversion (r1625, audit A9). */
	getTotalGain() {
		let g = this.gain; // :15
		if (this.gainVariance !== 0) {
			// :17 — variance is capped at half the gain
			const capped = Math.min(this.gainVariance, Math.trunc(this.gain / 2));
			g += RAND(0, 2 * capped) - capped; // :18
		}
		return g & 0xffff; // :20 — ieWord return wraps unsigned (Ambient.cpp:13)
	}

	/** GetSound (Ambient.h:33–37) — out of range returns the empty resref. */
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
			// Ambient.cpp:27 — `ieWord var = std::min(intervalVariance, interval / 2)`, so the
			// cap itself is truncated to 16 bits (r1690 W10-PLG-5; getTotalGain already did).
			const capped = Math.min(this.intervalVariance, Math.trunc(this.interval / 2)) & 0xffff;
			i += RAND(0, 2 * capped) - capped; // :28
		}
		return i; // :30
	}

	/** GetTotalPitch (Ambient.cpp:33–40) — base 100, variance is uncapped; returns
	 * ieDword, so the sum wraps mod 2^32 (r1625, audit A9). */
	getTotalPitch() {
		let p = 100; // :35
		if (this.pitchVariance !== 0) {
			p += RAND(0, 2 * this.pitchVariance) - this.pitchVariance; // :37
		}
		return p >>> 0; // :39 — ieDword return wraps unsigned (Ambient.cpp:33)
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
