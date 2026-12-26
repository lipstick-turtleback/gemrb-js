// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SoundMgr.cpp core/SoundMgr.h
// Purpose: SoundMgr implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/SoundMgr.h + SoundMgr.cpp (round 381, wave 8).
//
// Base class for sound resources (the ACM/WAV/OGG readers fulfill it). The
// sample accessors are abstract; GetLengthMs derives the duration from the
// sample count, channel count and sample rate with integer division.

import { Resource } from "@gemrb-js/formats/core/Resource.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";

/** SoundMgr (SoundMgr.h:15–53). */
export class SoundMgr extends Resource {
	static ID = new TypeID("SoundMgr"); // SoundMgr.cpp:9

	constructor(services = {}) {
		super(services);
		this.samples = 0; // SoundMgr.h:50
		this.channels = 0; // SoundMgr.h:51
		this.sampleRate = 0; // SoundMgr.h:52
	}

	/** read_samples (SoundMgr.h:27). */
	readSamples(_memory, _cnt) {
		throw new Error("SoundMgr.readSamples is abstract — a concrete reader must override it");
	}

	/** ReadSamplesIntoChannels (SoundMgr.h:28). */
	readSamplesIntoChannels(_channel1, _channel2, _numSamples) {
		throw new Error(
			"SoundMgr.readSamplesIntoChannels is abstract — a concrete reader must override it",
		);
	}

	/** GetLengthMs (SoundMgr.h:29–35) — integer-division duration. */
	getLengthMs() {
		if (this.channels === 0 || this.sampleRate === 0) return 0; // :31
		// :34 — ((samples / channels) * 1000) / sampleRate, C++ integer math.
		return Math.floor((Math.floor(this.samples / this.channels) * 1000) / this.sampleRate);
	}

	/** GetChannels (SoundMgr.h:36–39). */
	getChannels() {
		return this.channels;
	}

	/** GetSampleRate (SoundMgr.h:40–43). */
	getSampleRate() {
		return this.sampleRate;
	}

	/** GetNumSamples (SoundMgr.h:44–47). */
	getNumSamples() {
		return this.samples;
	}
}
