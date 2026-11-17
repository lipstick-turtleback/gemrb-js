// SPDX-License-Identifier: GPL-2.0-or-later

import { decodeAcm, mainLogger, TYPE_BY_EXT } from "@grb/core";

let audioContext;
let masterGain;

// Master volume law (user request 2026-11-11): game cues were too loud at
// unity gain — default to 50%. One master GainNode between every source and
// the destination; the shell's top speaker button mutes everything in one
// action, the Session popover slider adjusts, both persist locally.
const VOL_KEY = "grb-volume";
const MUTE_KEY = "grb-muted";
export const DEFAULT_VOLUME = 0.5;

function readVolume() {
	try {
		const raw = localStorage.getItem(VOL_KEY);
		if (raw === null) return DEFAULT_VOLUME;
		const v = Number(raw);
		return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
	} catch {
		return DEFAULT_VOLUME;
	}
}
let volume = readVolume();
let muted = false;
try {
	muted = localStorage.getItem(MUTE_KEY) === "1";
} catch {
	/* private mode: session-only mute */
}

function applyGain() {
	if (masterGain) masterGain.gain.value = muted ? 0 : volume;
}

/** The shared master bus; created lazily with the context. */
function master() {
	if (!audioContext) return null;
	if (!masterGain) {
		masterGain = audioContext.createGain();
		masterGain.connect(audioContext.destination);
	}
	applyGain();
	return masterGain;
}

export function getVolume() {
	return volume;
}
export function isMuted() {
	return muted;
}
/** @param {number} v 0..1 */
export function setVolume(v) {
	volume = Math.min(1, Math.max(0, v));
	try {
		localStorage.setItem(VOL_KEY, String(volume));
	} catch {}
	applyGain();
}
/** @param {boolean} m */
export function setMuted(m) {
	muted = Boolean(m);
	try {
		localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
	} catch {}
	applyGain();
}

/** Browsers permit playback after a user gesture. Share its context across areas. */
export function unlockGameAudio() {
	if (!window.AudioContext) return;
	audioContext ??= new AudioContext();
	if (audioContext.state === "suspended") void audioContext.resume().catch(() => {});
	master();
}

async function loadSound(scheduler, resref) {
	const bytes = await scheduler.getBytes(resref, TYPE_BY_EXT.wav);
	if (!bytes?.length) return null;
	const signature = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
		0,
		true,
	);
	// ACMReader.cpp:11–31. BG2 uses WAVC-wrapped ACM for its hit cues.
	if (signature === 0x43564157 || signature === 0x01032897) {
		const { samples, channels, sampleRate } = decodeAcm({ name: resref, bytes });
		if (!samples.length) return null;
		const buffer = audioContext.createBuffer(channels, samples.length / channels, sampleRate);
		for (let channel = 0; channel < channels; channel++) {
			const output = buffer.getChannelData(channel);
			for (let i = 0; i < output.length; i++) output[i] = samples[i * channels + channel] / 32768;
		}
		return buffer;
	}
	return audioContext.decodeAudioData(bytes.slice().buffer);
}

/** Short synthesized cue tied to a visible combat/cast event (damage thud,
 * heal chime, cast shimmer). Runs through the master bus so the top mute and
 * volume apply; no asset dependency, always available after the first gesture. */
function playCue(type) {
	if (!audioContext || audioContext.state !== "running") return;
	const bus = master();
	if (!bus) return;
	const t = audioContext.currentTime;
	const osc = audioContext.createOscillator();
	const gain = audioContext.createGain();
	osc.connect(gain);
	gain.connect(bus);
	if (type === "heal") {
		osc.type = "sine";
		osc.frequency.setValueAtTime(520, t);
		osc.frequency.exponentialRampToValueAtTime(880, t + 0.12);
		gain.gain.setValueAtTime(0.12, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
		osc.start(t);
		osc.stop(t + 0.22);
	} else if (type === "cast") {
		osc.type = "triangle";
		osc.frequency.setValueAtTime(300, t);
		osc.frequency.exponentialRampToValueAtTime(600, t + 0.15);
		gain.gain.setValueAtTime(0.1, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
		osc.start(t);
		osc.stop(t + 0.27);
	} else {
		osc.type = "square";
		osc.frequency.setValueAtTime(140, t);
		osc.frequency.exponentialRampToValueAtTime(60, t + 0.1);
		gain.gain.setValueAtTime(0.12, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
		osc.start(t);
		osc.stop(t + 0.14);
	}
}

export function createGameAudio(scheduler) {
	const buffers = new Map();
	const playing = new Set();
	let stopped = false;
	return {
		cue: playCue,
		async play({ resref }) {
			if (stopped || audioContext?.state !== "running" || !resref) return;
			const key = resref.toUpperCase();
			if (!buffers.has(key)) {
				buffers.set(
					key,
					loadSound(scheduler, key).catch((error) => {
						mainLogger.warning("Audio", "{} could not load: {}", key, error.message);
						return null;
					}),
				);
			}
			const buffer = await buffers.get(key);
			if (!buffer || stopped || audioContext.state !== "running") return;
			const source = audioContext.createBufferSource();
			source.buffer = buffer;
			source.connect(master() ?? audioContext.destination);
			playing.add(source);
			source.onended = () => {
				source.disconnect();
				playing.delete(source);
			};
			source.start();
		},
		stop() {
			stopped = true;
			for (const source of playing) source.stop();
			playing.clear();
			buffers.clear();
		},
	};
}
