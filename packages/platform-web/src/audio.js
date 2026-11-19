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

	async function playBuffer(bytes, { volume = 1, loop = false } = {}) {
		if (!ctx) return 0;
		const buf = await decodeBuffer(bytes);
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.loop = loop;
		const gain = ctx.createGain();
		gain.gain.value = volume;
		src.connect(gain).connect(master);
		src.start();
		const handle = handleSeq++;
		live.set(handle, src);
		src.onended = () => live.delete(handle);
		return handle;
	}

	return {
		playSound(src, opts = {}) {
			// Fire-and-forget: the contract returns a handle synchronously; decode
			// is async, so we reserve a handle and map it once the source starts.
			if (!ctx || !(src instanceof Uint8Array)) return 0;
			const handle = handleSeq++;
			playBuffer(src, opts)
				.then((real) => {
					const node = live.get(real);
					if (node) {
						live.delete(real);
						live.set(handle, node);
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
			playBuffer(src, { ...opts, loop: opts.loop ?? true })
				.then((h) => {
					musicSource = live.get(h) ?? null;
				})
				.catch((err) =>
					warn(`cannot play music ${opts.name ?? "(unnamed)"}: ${err?.message ?? err}`),
				);
		},
		stopMusic() {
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
			const node = live.get(handle);
			if (node) {
				try {
					node.stop();
				} catch {
					/* already stopped */
				}
				live.delete(handle);
			}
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
			if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
		},
	};
}
