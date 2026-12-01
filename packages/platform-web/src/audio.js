// SPDX-License-Identifier: GPL-2.0-or-later

import { AcmReader, CHANNEL_SPLIT_SAMPLE_SIZE, isAcmSound } from "@grb/engine";

/**
 * Browser AudioService — the sound seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js AudioService). Wraps Web Audio
 * so the portable engine plays sounds/music through this service instead of
 * touching AudioContext globals. The engine resolves resource bytes (core/sim are
 * platform-free); this service decodes + plays them. A non-browser host supplies
 * its own AudioService.
 *
 * Node graph per sound (r1625): source → panner (angle) → spatialGain (distance)
 * → gain (volume/occlusion) → master. Keeping pan/distance on their own nodes
 * makes `setPosition` idempotent like Mix_SetPosition (SDLAudio.cpp:24–37) —
 * writing the volume gain repeatedly would compound the attenuation.
 *
 * Bounds (rule 21): the music stream queue is capped at `2 * minQueueSize` bytes
 * of queued-ahead audio (the SDL ring capacity, SDLAudio.cpp:363–365) with a hard
 * node-count guard; every source node is stopped/disconnected on end or stop so
 * nothing accumulates.
 */

/**
 * @param {{ AudioContext?: typeof AudioContext, volume?: number, warn?: (msg: string) => void,
 *   log?: (level: string, msg: string, data?: object) => void }} [deps] injectable for tests
 * @returns {import("@grb/engine").AudioService}
 */
export const DEFAULT_MASTER_VOLUME = 0.25; // owner: sounds default to 25% volume

// Hard guard on queued stream nodes — the byte cap below is the real law
// (ring-buffer backpressure); this is the leak tripwire (rule 21).
const MAX_QUEUED_STREAM_NODES = 64;

export function createAudioService(deps = {}) {
	const Ctx = deps.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
	const ctx = Ctx ? new Ctx() : null;
	const master = ctx ? ctx.createGain() : null;
	if (master) master.connect(ctx.destination);
	let musicSource = null;
	let handleSeq = 1;
	const live = new Map(); // handle → source node
	const gains = new Map(); // handle → volume gain node (setVolume / occlusion)
	const panners = new Map(); // handle → StereoPannerNode (angle, SDLAudio SetChannelPosition)
	const spatials = new Map(); // handle → distance gain node (SetChannelPosition distance)
	// handles reserved by playSound/playMusic whose async decode has not resolved
	// yet but that were already stopped — the decode must not resurrect them (H-3).
	// r1626 D8 (rule 21): bounded — stale entries are dropped oldest-first past the cap.
	const cancelled = new Set();
	const CANCELLED_CAP = 1024;
	function markCancelled(handle) {
		if (cancelled.has(handle)) return;
		if (cancelled.size >= CANCELLED_CAP) {
			cancelled.delete(cancelled.values().next().value); // oldest
		}
		cancelled.add(handle);
	}
	// r1690 W10-PLG-20 (rule 12): a cleanup that swallows its error still has to say so —
	// debug level, because a stop()/disconnect() on an already-dead node is expected noise.
	const log = deps.log ?? (() => {});
	const logCleanup = (what, err) => log("debug", `${what} cleanup: ${err?.message ?? err}`);
	let musicCancelled = false;
	let muted = false;
	let volume = deps.volume ?? DEFAULT_MASTER_VOLUME;
	let noCtxWarned = false;
	const warnedKinds = new Set(); // r1626 D7/SD-9: warn once per refusal kind (rule 12)
	function warnOnceKind(kind, msg) {
		if (warnedKinds.has(kind)) return;
		warnedKinds.add(kind);
		warn(`[audio] ${msg}`);
	}
	const warn = deps.warn ?? ((msg) => console.warn(`[audio] ${msg}`));
	if (master) master.gain.value = volume;

	function warnNoCtxOnce() {
		if (!noCtxWarned) {
			noCtxWarned = true;
			warn("no AudioContext — audio output disabled (rule 12)");
		}
	}

	function applyVolume() {
		if (master) master.gain.value = muted ? 0 : volume;
	}

	function releaseHandle(handle) {
		live.delete(handle);
		gains.delete(handle);
		panners.delete(handle);
		spatials.delete(handle);
	}

	async function decodeBuffer(bytes, name) {
		// Each SoundMgr reader claims its own format by signature, exactly as the
		// upstream plugin registry does (ResourceManager.cpp:207–220): ACMReader takes
		// "WAVC" or a raw IP_ACM stream (ACMReader.cpp:18–27); everything else — Ogg,
		// PCM WAV, MP3 — belongs to another reader. r1630: only ACM bytes go through
		// decodeAcm, so a legitimately-Ogg BG2:EE resource (its whole sound library is
		// Ogg inside .wav/.acm, OGGReader.cpp:161–166) is not reported as an ACM
		// failure before the host decoder sees it.
		if (isAcmSound(bytes)) {
			try {
				// Stream the ACM into the AudioBuffer in CHANNEL_SPLIT_SAMPLE_SIZE-frame
				// chunks (SoundMgr::read_samples / ACMReader.cpp:78–100) instead of decoding
				// the whole sound into an Int16Array and copying it again as floats: the only
				// large allocation is the AudioBuffer the AudioContext requires, plus one
				// 2048-frame scratch block (rule 21).
				const reader = new AcmReader({ name, bytes });
				const channels = reader.getChannels();
				const frames = Math.ceil(reader.getSampleCount() / channels);
				const buf = ctx.createBuffer(channels, frames, reader.getSampleRate());
				const scratch = new Int16Array(CHANNEL_SPLIT_SAMPLE_SIZE * channels);
				const data = [];
				for (let c = 0; c < channels; c++) data.push(buf.getChannelData(c));
				let frame = 0;
				for (;;) {
					const read = reader.readSamples(scratch, scratch.length);
					if (!read) break;
					const got = Math.floor(read / channels);
					for (let c = 0; c < channels; c++) {
						const d = data[c];
						for (let i = 0; i < got; i++) d[frame + i] = scratch[i * channels + c] / 32768;
					}
					frame += got;
					if (frame >= frames) break;
				}
				return buf;
			} catch (err) {
				// ACM bytes that will not decode — report, then let the native decoder try.
				warn(
					`ACM decode failed for ${name ?? "(unnamed)"}, trying native decode: ${err?.message ?? err}`,
				); // rule 12
			}
		}
		// decodeAudioData detaches the buffer; copy so callers keep their bytes.
		try {
			return await ctx.decodeAudioData(bytes.slice().buffer);
		} catch (err) {
			warn(`decode failed for ${name ?? "(unnamed)"}: ${err?.message ?? err}`); // rule 12
			throw err;
		}
	}

	/** Start a decoded buffer under an already-reserved handle. */
	async function playBuffer(handle, bytes, { volume: vol = 1, loop = false, pan = 0, name } = {}) {
		if (!ctx) return false;
		const buf = await decodeBuffer(bytes, name);
		if (cancelled.has(handle)) return false; // stopped before the decode resolved (H-3)
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.loop = loop;
		const gain = ctx.createGain();
		gain.gain.value = vol;
		// spatial distance gain — SDLAudio SetChannelPosition distance law
		// (SDLAudio.cpp:24–37): distance 0..255 → factor (255-distance)/255
		const spatial = ctx.createGain();
		spatial.gain.value = 1;
		// spatial pan: SDL angle 90 = center → StereoPanner pan (A4)
		let head = src;
		if (ctx.createStereoPanner) {
			const panner = ctx.createStereoPanner();
			panner.pan.value = Math.max(-1, Math.min(1, pan));
			src.connect(panner);
			head = panner;
			panners.set(handle, panner);
		}
		head.connect(spatial);
		spatial.connect(gain);
		gain.connect(master);
		src.start();
		live.set(handle, src);
		gains.set(handle, gain);
		spatials.set(handle, spatial);
		src.onended = () => {
			releaseHandle(handle);
			try {
				src.disconnect();
				spatial.disconnect();
			} catch (err) {
				logCleanup("disconnect", err); // already disconnected
			}
		};
		return true;
	}

	/** Stop a live source node and drop all its nodes (idempotent). */
	function svcStop(handle) {
		const node = live.get(handle);
		if (node) {
			try {
				node.stop();
			} catch (err) {
				logCleanup("stop", err); // already stopped
			}
			cancelled.delete(handle); // live node stopped — reservation resolved (r1626 D8)
		}
		// a pending (decode-in-flight) handle keeps its cancelled marker until the
		// decode resolves and playBuffer sees it (H-3) — do NOT delete it here.
		releaseHandle(handle);
	}

	return {
		playSound(src, opts = {}) {
			// Fire-and-forget: the contract returns a handle synchronously; decode
			// is async, so we reserve a handle up front and register the nodes once
			// the source starts.
			if (!ctx) {
				warnNoCtxOnce();
				return 0;
			}
			if (!(src instanceof Uint8Array)) {
				// r1626 D7: the contract says string|Uint8Array — refuse loudly once
				warnOnceKind(
					"playSound-type",
					`playSound: expected Uint8Array bytes, got ${typeof src} (string src must be resolved by the engine first)`,
				);
				return 0;
			}
			// SDL angle law (SDLAudio.cpp:24–37): 90 = center → pan = (angle-90)/90
			const pan = opts.pan ?? (opts.angle != null ? opts.angle - 90 : 0) / 90;
			const handle = handleSeq++;
			playBuffer(handle, src, { ...opts, pan, name: opts.name })
				.then((started) => {
					if (!started) cancelled.delete(handle); // was stopped mid-decode
				})
				// a decode/playback failure must be visible, not an unhandled rejection
				.catch((err) => {
					cancelled.delete(handle);
					warn(`cannot play sound ${opts.name ?? "(unnamed)"}: ${err?.message ?? err}`);
				});
			return handle;
		},
		playMusic(src, opts = {}) {
			if (!ctx) {
				warnNoCtxOnce();
				return;
			}
			if (!(src instanceof Uint8Array)) {
				warnOnceKind("playMusic-type", `playMusic: expected Uint8Array bytes, got ${typeof src}`);
				return;
			}
			this.stopMusic();
			musicCancelled = false;
			const handle = handleSeq++;
			playBuffer(handle, src, { ...opts, loop: opts.loop ?? true, name: opts.name })
				.then((started) => {
					if (!started || musicCancelled) {
						// stopMusic ran during the decode: kill the node, keep null
						if (started) svcStop(handle);
						return;
					}
					musicSource = handle;
				})
				.catch((err) => {
					warn(`cannot play music ${opts.name ?? "(unnamed)"}: ${err?.message ?? err}`);
				});
		},
		stopMusic() {
			musicCancelled = true; // a pending decode must not resurrect the source
			if (musicSource) svcStop(musicSource);
			musicSource = null;
		},
		stopSound(handle) {
			if (!live.has(handle)) markCancelled(handle); // reserved, decode pending
			svcStop(handle); // also drops a stale cancelled entry
		},
		/**
		 * SDLAudio StopLooping law (SDLAudio.cpp:172–179, r1625 A3): fade the source
		 * out over `ms` (Mix_FadeOutChannel 1000), then halt it.
		 */
		fadeOut(handle, ms = 1000) {
			const gain = gains.get(handle);
			const node = live.get(handle);
			if (!gain || !node) {
				if (!live.has(handle)) markCancelled(handle);
				return;
			}
			const t = ctx.currentTime;
			const param = gain.gain;
			try {
				if (param.linearRampToValueAtTime) {
					param.cancelScheduledValues?.(t);
					param.setValueAtTime?.(param.value, t);
					param.linearRampToValueAtTime(0, t + ms / 1000);
				} else if (param.setTargetAtTime) {
					param.setTargetAtTime(0, t, ms / 3000);
				} else {
					param.value = 0;
				}
			} catch (err) {
				warn(`fadeOut failed for handle ${handle}: ${err?.message ?? err}`);
			}
			setTimeout(() => svcStop(handle), ms);
		},
		/** Per-source gain — the AudioBackend occlusion hook (AudioBackend.h:55). */
		setVolume(handle, volume) {
			const gain = gains.get(handle);
			if (gain) gain.gain.value = volume;
		},
		/** Per-source pitch — AudioBackend SetPitch (OpenALAudio.cpp:276–278 percent). */
		setPlaybackRate(handle, rate) {
			const node = live.get(handle);
			if (node) node.playbackRate.value = rate;
		},
		// SDLAudio SetChannelPosition (SDLAudio.cpp:24–37): angle 90 = center,
		// distance 0..255 attenuates by (255-distance)/255. Idempotent — pan and
		// distance are written absolutely on their own nodes, never compounded.
		setPosition(handle, angle, distance) {
			const panner = panners.get(handle);
			if (panner && angle != null) panner.pan.value = Math.max(-1, Math.min(1, (angle - 90) / 90));
			const spatial = spatials.get(handle);
			if (spatial && distance != null) {
				spatial.gain.value = 1 - Math.min(255, Math.max(0, distance)) / 255;
			}
		},
		/**
		 * Decode a music file to interleaved stereo PCM. Used by the engine's
		 * MusicLoop stream adapter (core/Audio/MusicLoop.cpp) — decoding is a
		 * platform boundary, so the async shape stays here.
		 * @returns {Promise<{sampleRate: number, data: Float32Array}>}
		 */
		async decodeMusic(bytes) {
			if (!ctx) throw new Error("no audio context for music decode");
			const buf = await decodeBuffer(bytes, "music");
			const frames = buf.length;
			const data = new Float32Array(frames * 2);
			const ch0 = buf.getChannelData(0);
			const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
			for (let i = 0; i < frames; i++) {
				data[i * 2] = ch0[i];
				data[i * 2 + 1] = ch1[i];
			}
			return { sampleRate: buf.sampleRate, data, buffer: buf };
		},
		/**
		 * Streaming music sink for MusicLoop (SDLAudio's queue law): chunks are
		 * AudioBuffers scheduled back-to-back at `sampleRate`. The queue is capped
		 * at `2 * minQueueSize` bytes of queued-ahead audio — the SDL ring capacity
		 * (SDLAudio.cpp:363–365); when full, `feed` returns false instead of
		 * blocking like SDL's SDL_Delay loop (:247–252) — MusicLoop refills on the
		 * next poll once a chunk has been processed.
		 */
		createMusicStream(volume = 1, minQueueSize = 16384) {
			if (!ctx) {
				warnNoCtxOnce();
				return null;
			}
			// r1626 D5: `volume` is the channelVolume base (boot passes
			// config.channelVolume/100, SDLAudio.cpp:108); setVolume composes
			// volume*channelVolume like OpenAL (OpenALAudio.cpp:415–419).
			const baseVolume = volume;
			const gain = ctx.createGain();
			gain.gain.value = baseVolume;
			gain.connect(master);
			let nextStart = 0;
			let processed = 0; // finished chunks not yet reused — OpenAL AL_BUFFERS_PROCESSED
			let paused = false;
			let pausedAt = 0;
			/** @type {AudioBufferSourceNode[]} */
			const nodes = [];

			return {
				/** Feed interleaved stereo frames; returns false if the queue is full. */
				feed(sampleRate, data) {
					if (!ctx || paused) return false;
					const frames = data.length / 2;
					if (frames === 0) return true;
					// ring capacity in seconds: audioChannels(2) * minQueueSize bytes,
					// 2 bytes/sample (SDLAudio.cpp:363–365, AudioBackend.h:15)
					const maxAheadSec = (2 * minQueueSize) / (sampleRate * 2 * 2);
					const t = Math.max(ctx.currentTime, nextStart);
					if (t - ctx.currentTime + frames / sampleRate > maxAheadSec) {
						return false; // ring full — backpressure (SDLAudio.cpp:247–252)
					}
					if (nodes.length >= MAX_QUEUED_STREAM_NODES) {
						warn(
							`music stream queue over ${MAX_QUEUED_STREAM_NODES} nodes — dropping feed (leak guard)`,
						); // rule 12/21
						return false;
					}
					// MusicLoop feeds interleaved stereo (MusicLoop.cpp:40–45, 114–127 — what
					// SDL's audio queue takes); Web Audio buffers are planar per channel.
					const buf = ctx.createBuffer(2, frames, sampleRate);
					const left = buf.getChannelData(0);
					const right = buf.getChannelData(1);
					for (let i = 0; i < frames; i++) {
						left[i] = data[i * 2];
						right[i] = data[i * 2 + 1];
					}
					const src = ctx.createBufferSource();
					src.buffer = buf;
					src.connect(gain);
					// after an underrun the queue restarts now, never in the past (an AL
					// source that ran dry plays the next queued buffer when it arrives)
					// OpenAL Feed unqueues one processed buffer to refill it (OpenALAudio.cpp)
					if (processed > 0) processed--;
					src.start(t);
					nextStart = t + frames / sampleRate;
					nodes.push(src);
					src.onended = () => {
						processed++;
						const idx = nodes.indexOf(src);
						if (idx >= 0) nodes.splice(idx, 1);
						try {
							src.disconnect();
						} catch (err) {
							logCleanup("disconnect", err); // already disconnected
						}
					};
					return true;
				},
				/**
				 * OpenALSoundStreamHandle::HasProcessed (OpenALAudio.cpp:383–389, the default
				 * driver): at least one queued chunk has finished. MusicLoop then refills one
				 * (MusicLoop.cpp:104), so after the 8-chunk ramp-up (:98–100) the queue stays
				 * ~1 s deep instead of draining to silence before each refill.
				 */
				hasProcessed() {
					// OpenALAudio.cpp:383–389 HasProcessed = AL_BUFFERS_PROCESSED > 0.
					// Before the first feed (or right after reclaim) that is 0 → false;
					// the old `fedFrames === 0 ||` clause made MusicLoop treat a fresh
					// track as already exhausted and race the whole playlist (AR0601
					// battle-music bug). A paused stream also has nothing processed.
					return !paused && processed > 0;
				},
				/** SDLAudio Reclaim (:264–279) — r1626 D2: on the SAME stream the ring is
				 * kept (reset only happens on a handle switch, :271–276), so the
				 * remaining queued music plays out before the new track ("enqueue
				 * remaining music to avoid hard cuts", MusicLoop.cpp:36–38). */
				reclaim() {
					// same-handle case: keep the queue; nothing to reset
				},
				pause() {
					if (paused) return;
					paused = true;
					pausedAt = ctx.currentTime;
					for (const n of nodes) {
						try {
							n.stop();
						} catch (err) {
							logCleanup("stop", err); // already stopped
						}
					}
					nodes.length = 0;
				},
				resume() {
					if (!paused) return;
					paused = false;
					// queued chunks resume from where playback was cut
					nextStart += ctx.currentTime - pausedAt;
				},
				stop() {
					// Mix_HaltMusic — hard stop drops the queue (SDLAudio.cpp:285–292)
					for (const n of nodes) {
						try {
							n.stop();
						} catch (err) {
							logCleanup("stop", err); // already stopped
						}
					}
					nodes.length = 0;
					processed = 0;
					nextStart = 0;
					paused = false;
				},
				setVolume(v) {
					gain.gain.value = v * baseVolume; // r1626 D5: compose, don't replace
				},
			};
		},
		setMasterVolume(v) {
			volume = v;
			if (master && !muted) master.gain.value = v;
		},
		setMuted(m) {
			muted = m;
			applyVolume();
		},
		resume() {
			if (ctx && ctx.state === "suspended")
				ctx.resume().catch((err) => warn(`AudioContext resume failed: ${err?.message ?? err}`));
		},
	};
}
