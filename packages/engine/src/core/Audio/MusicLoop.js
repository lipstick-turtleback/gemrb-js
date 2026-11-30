// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/MusicLoop.cpp core/Audio/MusicLoop.h
// Purpose: MusicLoop implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/MusicLoop.{h,cpp} (round 1190). Upstream runs a
// dedicated thread (cpp:83–111); JS hosts have no engine threads, so the loop
// is driven by `tick(now)` from the boot frame — the pacing law (30 ms when
// polling, 1 ms otherwise) is preserved (deviation recorded in decisions.md).
// Mutexes are dropped: the JS engine is single-threaded.

import { getAudioDrv, getAudioSettings, getMusicMgr } from "../Interface.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { AudioBufferFormat, STREAM_QUEUE_MIN_SIZE } from "./AudioBackend.js";

// "balance between memory, number of calls and slow I/O" (MusicLoop.cpp:13)
const CHUNK_BUFFER_SIZE_MS = 125;

// rule 12 port additions on upstream-silent steady-state returns: log once per
// kind, not per frame (r1626 EA-D2).
const loggedOnce = new Set();
function logOnce(level, owner, msg) {
	if (loggedOnce.has(msg)) return;
	loggedOnce.add(msg);
	Log(level, owner, msg);
}

/** MusicLoop (MusicLoop.h:16–43). */
export class MusicLoop {
	constructor() {
		const audio = getAudioDrv(); // :17
		if (!audio) throw new Error("MusicLoop: no audio driver (MusicLoop.cpp:17)"); // rule 12
		this.streamHandle = audio.createStreamable?.(getAudioSettings()?.configPresetMusic?.()); // :18–20
		// :22 — POLLING backends need paced refills; WAITING ones are fed by the host
		this.needToPoll = audio.getStreamMode?.() === "POLLING" || audio.getStreamMode?.() === 0;
		this.loop = true; // :23 loop flag default true (:40)
		this.rampUp = false; // :39
		this.currentMusic = null; // :32 currentMusic
		this.currentFormat = new AudioBufferFormat(); // :33
		this.loadBuffer = new Int16Array(0); // :31 loadBuffer
		this.lastLoopAt = -Infinity; // JS pacing stand-in for sleep_for (:87)
		this.lastFeedRefused = false; // r1626 MP-D5: set by #fillBuffers on ring-full
		this.rateApplied = 0; // r1626 MP-D9: sample rate the chunk buffer was sized with
	}

	/** ~MusicLoop (MusicLoop.cpp:25–30). */
	destructor() {
		this.streamHandle?.stop?.(); // :27
		this.loop = false; // :28
	}

	/** Load (MusicLoop.cpp:32–54). */
	load(music) {
		// :36–38 — "Enqueue remaining music to avoid hard cuts". Upstream's SDL Feed
		// blocks until the ring has room (SDLAudio.cpp:247–252); the host's feed
		// returns false when full, so r1626 MP-D5 bounds the drain: stop at the
		// first refused feed (queue full) and at a hard iteration cap (rule 21).
		if (this.currentMusic) {
			let guard = 0;
			while (this.#fillBuffers(1)) {
				if (this.lastFeedRefused) break; // queue full — remainder stays queued
				if (++guard > 100000) {
					Log(
						LogLevel.WARNING,
						"MusicLoop",
						"load: drain exceeded 100000 chunks — dropping the rest of the old track (rule 21 bound)",
					);
					break;
				}
			}
		}
		this.currentFormat.bits = 16; // :40
		this.currentFormat.channels = 2; // :41 "GetChannels may report garbage"
		this.currentFormat.sampleRate = music?.getSampleRate?.() ?? 0; // :42
		this.#applySampleRate(); // :44–49 chunk buffer
		this.rateApplied = this.currentFormat.sampleRate;

		this.currentMusic = music; // :51
		this.rampUp = true; // :52
		this.streamHandle?.reclaim?.(); // :54
	}

	/** :44–49 — chunk buffer: half the ms-sized byte count, even (OGGReader). */
	#applySampleRate() {
		let loadBufferSize = Math.trunc(this.currentFormat.getNumBytesForMs(CHUNK_BUFFER_SIZE_MS) / 2);
		if (loadBufferSize % 2 === 1) loadBufferSize -= 1; // :45–48
		this.loadBuffer = new Int16Array(loadBufferSize); // :49
	}

	/** UpdateVolume (MusicLoop.cpp:56–59). */
	updateVolume() {
		// EA-D4 r1626: upstream default is 100 (AudioSettings.cpp:87 Get(name, 100))
		this.streamHandle?.setVolume?.(getAudioSettings()?.getMusicVolume?.() ?? 100); // :57–58
	}

	/** Pause (MusicLoop.cpp:61–64). */
	pause() {
		this.streamHandle?.pause?.(); // :62
	}

	/** Resume (MusicLoop.cpp:66–69). */
	resume() {
		this.streamHandle?.resume?.(); // :67
	}

	/** Stop (MusicLoop.cpp:71–77). */
	stop() {
		this.streamHandle?.stop?.(); // :73
		this.currentMusic = null; // :74–76
	}

	/**
	 * Loop (MusicLoop.cpp:83–111) — driven per frame instead of a thread.
	 * @param {number} now milliseconds (engine clock)
	 */
	tick(now) {
		if (!this.loop) return;
		// :86–87 — "Without at least some waiting, the mutex may stay locked"
		const wait = this.needToPoll ? 30 : 1;
		if (now - this.lastLoopAt < wait) return;
		this.lastLoopAt = now;

		if (!this.currentMusic) return; // :92–94

		// Platform deviation: hosts decode music asynchronously (the host's audio graph); the
		// reader's `ready` flag parks the loop until samples exist. Upstream's
		// readers are synchronous (SoundMgr.cpp).
		if (this.currentMusic.ready === false) {
			logOnce(
				LogLevel.DEBUG,
				"MusicLoop",
				"tick: parked until the host decode lands (async-decode deviation)",
			);
			return;
		}
		// r1626 MP-D9: the seam reports a placeholder rate pre-decode; once ready,
		// re-derive the chunk buffer from the real sample rate (MusicLoop.cpp:42).
		const realRate = this.currentMusic.getSampleRate?.() ?? 0;
		if (realRate && realRate !== this.rateApplied) {
			this.currentFormat.sampleRate = realRate;
			this.#applySampleRate();
			this.rateApplied = realRate;
		}

		this.streamHandle?.setVolume?.(getAudioSettings()?.getMusicVolume?.() ?? 100); // :96 (EA-D4 r1626: default 100)

		if (this.rampUp) {
			// :98–101 — prime eight eighth-second buffers
			this.#fillBuffers(8);
			this.rampUp = false;
			return;
		}

		// :103–107 — exhausted stream: hand the playlist to MusicMgr::PlayNext
		if (this.streamHandle?.hasProcessed?.() === true && !this.#fillBuffers(1)) {
			getMusicMgr()?.playNext?.(); // :104
			if (this.currentMusic) {
				this.#fillBuffers(1); // :105–107
			}
		} else if (this.lastFeedRefused) {
			logOnce(
				LogLevel.DEBUG,
				"MusicLoop",
				"tick: stream queue full — refill deferred (ring backpressure)",
			);
		}
	}

	/**
	 * FillBuffers (MusicLoop.cpp:113–137) — "false signals that the source
	 * has been exhausted".
	 * @param {number} numBuffers8thSec
	 */
	#fillBuffers(numBuffers8thSec) {
		for (let i = 0; i < numBuffers8thSec; i++) {
			const samples =
				this.currentMusic?.readSamples?.(this.loadBuffer, this.loadBuffer.length) ?? 0; // :115
			if (samples === 0) {
				this.lastFeedRefused = false;
				return false; // :117–119 — source exhausted
			}

			// :121 — short samples × 2 bytes
			const bytesToFeed = samples * 2;
			const view = this.loadBuffer.subarray(0, samples);
			if (!this.streamHandle?.feed?.(this.currentFormat, view, bytesToFeed)) {
				this.lastFeedRefused = true;
				return true; // :122–126 — queue full, not exhausted
			}
			this.lastFeedRefused = false;
			if (samples < this.loadBuffer.length) return false; // :128–130
		}
		return true; // :133
	}
}

export { CHUNK_BUFFER_SIZE_MS, STREAM_QUEUE_MIN_SIZE };
