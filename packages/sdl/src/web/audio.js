// SPDX-License-Identifier: Zlib
// Browser audio output for @gemrb-js/sdl, so GemRB's plugins/SDLAudio runs unchanged on
// SDL_mixer (AGENTS.md rule 23). This file is the "audio hardware": it owns a Web Audio
// context and pulls the SDL audio device's bytes from a ScriptProcessorNode. That is
// SDL2's own Emscripten backend (SDL_emscriptenaudio.c): the device callback (SDL_mixer's
// mix_channels) runs on the page thread inside onaudioprocess.
//
// - Rate: the context is created at 44100 Hz, the rate SDLAudio asks for (MIXRATE-1; upstream has 22050,
//   SDLAudio.cpp:339). The browser resamples to the hardware. A browser that refuses it gets its default rate,
//   and SDL then converts to that (logged).
// - Volume: one output gain after the mixer, the owner's default of 25% (a host volume
//   like the OS mixer, outside GemRB's own volume law).
// - Thread: with `thread`, the address of a script that calls `registerMixer` (sound-thread.js), the mixer moves to the
//   browser's sound thread as soon as that plays, and a busy page leaves no holes in the sound (SOUNDTHREAD-1). Until then,
//   and where a browser refuses it, the page mixes as said above.
// - Autoplay: a context starts suspended until a user gesture. `resume()` is the host's
//   hook for the first pointer/key event; SDL's Emscripten backend resumes the same way.
//   Until then a timer pulls the device and drops the bytes (SDL_emscriptenaudio.c, SDL 2.30:
//   `silenceTimer`), so sounds end on time. Without it they held all channels until the first
//   click: "No free channels available" for each new sound, then a burst of stale ones (AUTOPLAY-1).
//   A browser without Web Audio plays silence in the same way (DUMMYAUDIO-1).

import { createSDL } from "../index.js";
import { connectMixer } from "../mixer-thread.js";
import { MIXER_NAME } from "./sound-thread.js";

/** Owner default: sounds play at 25% host volume. */
export const DEFAULT_MASTER_VOLUME = 0.25;
/** The rate SDLAudio opens the mixer at (MIXRATE-1). */
export const SDL_AUDIO_RATE = 44100;

/** ScriptProcessorNode sizes are powers of two in [256, 16384]. */
function processorSize(samples) {
	let n = 256;
	while (n < samples && n < 16384) n *= 2;
	return n;
}

/**
 * Create the platform audio output and attach it to an SDL instance.
 * @param {{ SDL?: any, AudioContext?: any, AudioWorkletNode?: any, thread?: string | URL, masterVolume?: number,
 *   log?: (level: string, msg: string) => void }} [opts]
 * @returns {{ SDL: any, context: any, resume(): void, setMasterVolume(v: number): void,
 *   setMuted(m: boolean): void, close(): void }}
 */
export function createSDLAudio(opts = {}) {
	const log =
		opts.log ??
		((level, msg) => console[level === "error" ? "error" : "warn"](`sdl-audio: ${msg}`));
	const SDL = opts.SDL ?? createSDL({ log: (m) => log("error", `SDL: ${m}`) });
	const Ctx = opts.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
	let context = null;
	if (Ctx) {
		try {
			context = new Ctx({ sampleRate: SDL_AUDIO_RATE });
		} catch (err) {
			log(
				"warning",
				`no ${SDL_AUDIO_RATE} Hz context (${err?.message ?? err}); using the default rate`,
			);
			try {
				context = new Ctx();
			} catch (err2) {
				log("error", `AudioContext unavailable: ${err2?.message ?? err2}`);
				context = null;
			}
		}
	} else {
		log("warning", "no Web Audio in this host; SDL audio runs on the dummy driver (silent)");
	}
	const clampVolume = (v) => Math.max(0, Math.min(1, Number(v) || 0));
	let volume = clampVolume(opts.masterVolume ?? DEFAULT_MASTER_VOLUME);
	let muted = false;
	const gain = context ? context.createGain() : null;
	const applyGain = () => {
		if (gain) gain.gain.value = muted ? 0 : volume;
	};
	if (gain) {
		applyGain();
		gain.connect(context.destination);
	}
	let node = null;
	let silenceTimer = null;
	/** Pull the device as fast as it would play, and drop the bytes. */
	const startSilence = (spec, pull, size) => {
		stopSilence();
		const period = (size / spec.freq) * 1000;
		silenceTimer = setInterval(() => pull(size * spec.channels * 2), period);
	};
	const stopSilence = () => {
		if (silenceTimer !== null) clearInterval(silenceTimer);
		silenceTimer = null;
	};
	/** Detach the script processor so it stops pulling the device (one output at a time). */
	const closeNode = () => {
		stopSilence();
		if (!node) return;
		node.onaudioprocess = null;
		try {
			node.disconnect();
		} catch (err) {
			log("debug", `disconnect: ${err?.message ?? err}`);
		}
		node = null;
	};

	// --- the sound thread ---------------------------------------------------------------
	const WorkletNode = opts.AudioWorkletNode ?? globalThis.AudioWorkletNode;
	let threadReady = false;
	let threadNode = null;
	/** Mixes on the page's own thread; set while the device is open. @type {(() => boolean) | null} */
	let mixHere = null;
	let device = null;

	const leaveThread = () => {
		if (!threadNode) return;
		const old = threadNode;
		threadNode = null;
		SDL.Mix_SetThread(null);
		old.onprocessorerror = null;
		old.disconnect();
	};
	const useThread = () => {
		if (threadNode || !threadReady || !device || context.state !== "running") return;
		try {
			threadNode = new WorkletNode(context, MIXER_NAME, {
				numberOfInputs: 0,
				outputChannelCount: [device.channels],
			});
		} catch (err) {
			threadReady = false;
			log("warning", `no sound thread, the page mixes: ${err?.message ?? err}`);
			return;
		}
		threadNode.onprocessorerror = () => {
			log("error", "the sound thread stopped; the page mixes again");
			threadReady = false;
			leaveThread();
			mixHere?.();
		};
		closeNode();
		SDL.Mix_SetThread(
			connectMixer(threadNode.port, device, {
				finished: SDL.Mix_ThreadFinished,
				error: (text) => log("error", `sound thread: ${text}`),
			}),
		);
		threadNode.connect(gain);
	};
	if (context?.audioWorklet && WorkletNode && opts.thread) {
		context.audioWorklet.addModule(String(opts.thread)).then(
			() => {
				threadReady = true;
				useThread();
			},
			(err) => log("warning", `no sound thread, the page mixes: ${err?.message ?? err}`),
		);
		context.addEventListener("statechange", () => {
			if (context.state === "running") useThread();
			else if (threadNode) {
				leaveThread(); // a phone call, say: sounds still end on time
				mixHere?.();
			}
		});
	}

	if (context) {
		SDL.setAudioHost({
			sampleRate: context.sampleRate,
			channels: 2,
			/** SDL_OpenAudioDevice → the backend's OpenDevice. */
			open(spec, pull) {
				if (spec.freq !== context.sampleRate) {
					log(
						"error",
						`device rate ${spec.freq} Hz differs from the output's ${context.sampleRate} Hz`,
					);
					return false;
				}
				if (spec.format !== SDL.AUDIO_S16SYS) {
					log("error", `unsupported device format 0x${spec.format.toString(16)}`);
					return false;
				}
				const size = processorSize(spec.samples);
				const channels = spec.channels;
				// SDL_emscriptenaudio.c keeps one script processor; a second open must not
				// leave the first one running and pulling (audit SWA-7, rule 21)
				if (node) {
					log("warning", "audio device reopened; closing the previous output first");
					closeNode();
				}
				device = { freq: spec.freq, channels };
				mixHere = () => openNode(spec, pull, size);
				if (!mixHere()) return false;
				queueMicrotask(useThread); // when Mix_OpenAudio has set its channels up
				return true;
			},
			close() {
				leaveThread();
				closeNode();
				mixHere = null;
				device = null;
			},
		});
	} else {
		// SDL_dummyaudio.c DUMMYAUDIO_WaitDevice: no sound, but each one ends on time
		SDL.setAudioHost({
			sampleRate: SDL_AUDIO_RATE,
			channels: 2,
			open(spec, pull) {
				startSilence(spec, pull, spec.samples);
				return true;
			},
			close: stopSilence,
		});
	}

	function openNode(spec, pull, size) {
		const { channels } = spec;
		try {
			node = context.createScriptProcessor(size, 0, channels);
		} catch (err) {
			log("error", `createScriptProcessor(${size}, 0, ${channels}) failed: ${err?.message ?? err}`);
			node = null;
			return false;
		}
		node.onaudioprocess = (e) => {
			stopSilence(); // the node runs, so the stand-in is not needed any more
			const out = e.outputBuffer;
			const frames = out.length;
			const bytes = pull(frames * channels * 2);
			const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			for (let c = 0; c < channels; c++) {
				const data = out.getChannelData(c);
				for (let f = 0; f < frames; f++) {
					data[f] = view.getInt16((f * channels + c) * 2, true) / 32768;
				}
			}
		};
		node.connect(gain);
		if (context.state === "suspended") startSilence(spec, pull, size);
		return true;
	}

	return {
		SDL,
		context,
		resume() {
			if (context?.state === "suspended") {
				context.resume().catch((err) => log("warning", `resume refused: ${err?.message ?? err}`));
			}
		},
		setMasterVolume(v) {
			volume = clampVolume(v);
			applyGain();
		},
		setMuted(m) {
			muted = Boolean(m);
			applyGain();
		},
		/** Whether the browser's sound thread mixes. */
		onThread: () => threadNode !== null,
		close() {
			leaveThread();
			closeNode();
			SDL.setAudioHost(null);
			context?.close?.().catch((err) => log("debug", `close: ${err?.message ?? err}`));
		},
	};
}
