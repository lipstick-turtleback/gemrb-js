// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/Ambient.cpp core/Audio/Ambient.h
// Purpose: Ambient implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/Ambient.{h,cpp} (round 1188).

import { signedStat } from "@gemrb-js/formats/core/ie_types.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";

/**
 * Port deviation (rule 25; AMBIPITCH-1): the variances of an area's sound are signed, and -1 varies as much as 1. Upstream reads
 * them as unsigned (AREImporter.cpp:1236-1237): 65535 then means half the volume, and 4294967295 any pitch at all.
 */
const gainRange = (variance) => Math.abs((variance << 16) >> 16);
const pitchRange = (variance) => Math.abs(signedStat(variance));

// Ambient flags (Ambient.h:16–21).
export const IE_AMBI_ENABLED = 1; // :16
export const IE_AMBI_LOOPING = 2; // :17 — "useless: if unset, the original looped the sound only when the game isn't paused"
export const IE_AMBI_MAIN = 4; // :18 — ignore origin/radius
export const IE_AMBI_RANDOM = 8; // :19 — random selection instead of sequential
export const IE_AMBI_HIMEM = 16; // :20 — skip on low-mem systems
export const IE_AMBI_NOSAVE = 32; // :21 — GemRB internal flag: don't save to area

/** Ambient (Ambient.h:23–60). */
export class Ambient {
	constructor() {
		this.name = ""; // :49 ieVariable
		this.origin = { x: 0, y: 0 }; // :50 Point
		this.sounds = []; // :51
		this.radius = 0; // :52
		this.gain = 0; // :53 percent
		this.gainVariance = 0; // :54
		this.interval = 0; // :55 — no pauses if zero
		this.intervalVariance = 0; // :56
		this.pitchVariance = 0; // :57
		this.appearance = 0; // :58
		this.flags = 0; // :59
	}

	/** operator== (Ambient.h:26) — identity by origin VALUE + name (Point::operator==
	 * compares x,y; r1626 EA-D3: the old reference compare was wrong, latent). */
	isEqualTo(b) {
		return this.origin.x === b.origin.x && this.origin.y === b.origin.y && this.name === b.name; // :26
	}

	getName() {
		return this.name; // :28
	}

	getOrigin() {
		return this.origin; // :29
	}

	getRadius() {
		return this.radius; // :30
	}

	getGain() {
		return this.gain; // :31
	}

	/** GetTotalGain (Ambient.cpp:13–21) — returns ieWord, so the sum wraps mod 2^16
	 * exactly like the C++ uint16_t conversion (r1625, audit A9). */
	getTotalGain() {
		let g = this.gain; // :15
		if (this.gainVariance !== 0) {
			// :17 — variance is capped at half the gain
			const capped = Math.min(gainRange(this.gainVariance), Math.trunc(this.gain / 2));
			g += RAND(0, 2 * capped) - capped; // :18
		}
		return g & 0xffff; // :20 — ieWord return wraps unsigned (Ambient.cpp:13)
	}

	/** GetSound (Ambient.h:33–37) — out of range returns the empty resref. */
	getSound(i) {
		if (i < this.sounds.length) return this.sounds[i]; // :35
		return ""; // :36
	}

	getInterval() {
		return this.interval; // :38
	}

	getIntervalVariance() {
		return this.intervalVariance; // :39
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
			const range = pitchRange(this.pitchVariance);
			p += RAND(0, 2 * range) - range; // :37
		}
		return p >>> 0; // :39 — ieDword return wraps unsigned (Ambient.cpp:33)
	}

	getAppearance() {
		return this.appearance; // :42
	}

	getFlags() {
		return this.flags; // :43
	}

	setActive() {
		this.flags |= IE_AMBI_ENABLED; // h:49
	}

	setInactive() {
		this.flags &= ~IE_AMBI_ENABLED; // h:50
	}
}
