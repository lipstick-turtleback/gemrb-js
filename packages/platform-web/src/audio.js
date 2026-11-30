// SPDX-License-Identifier: GPL-2.0-or-later

import { decodeAcm } from "@grb/engine";

/**
 * Browser AudioService — the sound seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js AudioService). Wraps Web Audio
 * so the portable engine plays sounds/music through this service instead of
 * touching AudioContext globals. The engine resolves resource bytes (core/sim are
 * platform-free); this service decodes + plays them. A non-browser host supplies
 * its own AudioService.
 */

/**
 * @param {{ AudioContext?: typeof AudioContext }} [deps] injectable for tests
 * @returns {import("@grb/engine").AudioService}
 */
export const DEFAULT_MASTER_VOLUME = 0.25; // owner: sounds default to 25% volume

export function createAudioService(deps = {}) {
	const Ctx = deps.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
	const ctx = Ctx ? new Ctx() : null;
	const master = ctx ? ctx.createGain() : null;
	if (master) master.connect(ctx.destination);
	let musicSource = null;
	let handleSeq = 1;
	const live = new Map(); // handle → source node
	const gains = new Map(); // handle → gain node (setVolume / spatial occlusion)
const panners = new Map(); // handle → StereoPannerNode (SDLAudio SetChannelPosition angle law)
	// handles reserved by playSound/playMusic whose async decode has not resolved
	// yet but that were already stopped — the .then must not resurrect them (H-3)
	const cancelled = new Set();
	let musicCancelled = false;
	let muted = false;
	let volume = deps.volume ?? DEFAULT_MASTER_VOLUME;
	const warn = deps.warn ?? ((msg) => console.warn(`[audio] ${msg}`));
	if (master) master.gain.value = volume;

	function applyVolume() {
		if (master) master.gain.value = muted ? 0 : volume;
	}

	async function decodeBuffer(bytes) {
		// BG2 sounds are ACM (raw or WAVC-wrapped); fall back to WAV for the rest.
		try {
			const { samples, channels, sampleRate } = decodeAcm({ bytes });
			const buf = ctx.createBuffer(channels, samples.length / channels, sampleRate);
			for (let c = 0; c < channels; c++) {
				const d = buf.getChannelData(c);
				for (let i = 0; i < d.length; i++) d[i] = samples[i * channels + c] / 32768;
			}
			return buf;
		} catch {
			// decodeAudioData detaches the buffer; copy so callers keep their bytes.
			return ctx.decodeAudioData(bytes.slice().buffer);
		}
	}

	async function playBuffer(bytes, { volume = 1, loop = false, pan = 0 } = {}) {
		if (!ctx) return 0;
		const buf = await decodeBuffer(bytes);
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.loop = loop;
		const gain = ctx.createGain();
		gain.gain.value = volume;
		// spatial pan: SDL angle 90 = center → StereoPanner pan (A4)
		let out = gain;
		if (ctx.createStereoPanner) {
			const panner = ctx.createStereoPanner();
			panner.pan.value = Math.max(-1, Math.min(1, pan));
			gain.connect(panner);
			panners.set(handleSeq + 1, panner); // remapped below once the handle exists
			out = panner;
		}
		src.connect(out).connect(master);
		src.start();
		const handle = handleSeq++;
		live.set(handle, src);
		gains.set(handle, gain);
		const panner = panners.get(handleSeq); // the tentative id
		if (panner) {
			panners.delete(handleSeq);
			panners.set(handle, panner);
		}
		src.onended = () => {
			live.delete(handle);
			gains.delete(handle);
			panners.delete(handle);
		};
		return handle;
	}

	return {
		playSound(src, opts = {}) {
			// Fire-and-forget: the contract returns a handle synchronously; decode
			// is async, so we reserve a handle and map it once the source starts.
			if (!ctx || !(src instanceof Uint8Array)) return 0;
			// SDL angle law (SDLAudio.cpp:24–37): 90 = center → pan = (angle-90)/90
			const pan = opts.pan ?? ((opts.angle != null ? opts.angle - 90 : 0) / 90);
			const handle = handleSeq++;
			playBuffer(src, { ...opts, pan })
				.then((real) => {
					if (cancelled.has(handle)) {
						// stopped before the decode resolved: kill the node, never register
						cancelled.delete(handle);
						const node = live.get(real);
						if (node) {
							try {
								node.stop();
							} catch {
								/* already stopped */
							}
						}
						return;
					}
					const node = live.get(real);
					if (node) {
						live.delete(real);
						live.set(handle, node);
						const gain = gains.get(real);
						if (gain) {
							gains.delete(real);
							gains.set(handle, gain);
						}
						const panner = panners.get(real);
						if (panner) {
							panners.delete(real);
							panners.set(handle, panner);
						}
					}
				})
				// a decode/playback failure must be visible, not an unhandled rejection
				.catch((err) =>
					warn(`cannot play sound ${opts.name ?? "(unnamed)"}: ${err?.message ?? err}`),
				);
			return handle;
		},
		playMusic(src, opts = {}) {
			if (!ctx || !(src instanceof Uint8Array)) return;
			this.stopMusic();
			musicCancelled = false;
			playBuffer(src, { ...opts, loop: opts.loop ?? true })
				.then((h) => {
					if (musicCancelled) {
						// stopMusic ran during the decode: kill the node, keep null
						const node = live.get(h);
						if (node) {
							try {
								node.stop();
							} catch {
								/* already stopped */
							}
						}
						return;
					}
					musicSource = live.get(h) ?? null;
				})
				.catch((err) =>
					warn(`cannot play music ${opts.name ?? "(unnamed)"}: ${err?.message ?? err}`),
				);
		},
		stopMusic() {
			musicCancelled = true; // a pending decode must not resurrect the source
			if (musicSource) {
				try {
					musicSource.stop();
				} catch {
					/* already stopped */
				}
				musicSource = null;
			}
		},
		stopSound(handle) {
			if (!live.has(handle)) cancelled.add(handle); // reserved, decode pending
			const node = live.get(handle);
			if (node) {
				try {
					node.stop();
				} catch {
					/* already stopped */
				}
				live.delete(handle);
				gains.delete(handle);
			}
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
		// distance 0..255 attenuates by (255-distance)/255.
		setPosition(handle, angle, distance) {
			const panner = panners.get(handle);
			if (panner && angle != null) panner.pan.value = Math.max(-1, Math.min(1, (angle - 90) / 90));
			const gain = gains.get(handle);
			if (gain && distance != null) {
				gain.gain.value = gain.gain.value * (1 - Math.min(255, distance) / 255);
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
			const buf = await decodeBuffer(bytes);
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
		 * AudioBuffers scheduled back-to-back at `sampleRate`.
		 */
		createMusicStream(volume = 1) {
			if (!ctx) return null;
			const gain = ctx.createGain();
			gain.gain.value = volume;
			gain.connect(master);
			let nextStart = 0;
			let fedFrames = 0;
			let processed = 0; // finished chunks not yet reused — OpenAL AL_BUFFERS_PROCESSED
			let paused = false;
			let pausedAt = 0;
			/** @type {AudioBufferSourceNode[]} */
			const nodes = [];

			return {
				/** Feed interleaved stereo frames; returns false if the context died. */
				feed(sampleRate, data) {
					if (!ctx || paused) return false;
					const frames = data.length / 2;
					if (frames === 0) return true;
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
					const t = Math.max(ctx.currentTime, nextStart);
					// OpenAL Feed unqueues one processed buffer to refill it (OpenALAudio.cpp)
					if (processed > 0) processed--;
					src.start(t);
					nextStart = t + frames / sampleRate;
					fedFrames += frames;
					nodes.push(src);
					src.onended = () => {
						processed++;
						const idx = nodes.indexOf(src);
						if (idx >= 0) nodes.splice(idx, 1);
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
				/** SDLAudio Reclaim: drop the queued future buffers (:64). */
				reclaim() {
					for (const n of nodes) {
						try {
							n.stop();
						} catch {
							/* already stopped */
						}
					}
					nodes.length = 0;
					fedFrames = 0;
					processed = 0;
					nextStart = 0;
				},
				pause() {
					if (paused) return;
					paused = true;
					pausedAt = ctx.currentTime;
					for (const n of nodes) {
						try {
							n.stop();
						} catch {
							/* already stopped */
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
					this.reclaim();
					paused = false;
				},
				setVolume(v) {
					gain.gain.value = v;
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
