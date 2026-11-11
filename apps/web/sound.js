// SPDX-License-Identifier: GPL-2.0-or-later

import { decodeAcm, mainLogger, TYPE_BY_EXT } from "@grb/core";

let audioContext;

/** Browsers permit playback after a user gesture. Share its context across areas. */
export function unlockGameAudio() {
	if (!window.AudioContext) return;
	audioContext ??= new AudioContext();
	if (audioContext.state === "suspended") void audioContext.resume().catch(() => {});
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

export function createGameAudio(scheduler) {
	const buffers = new Map();
	const playing = new Set();
	let stopped = false;
	return {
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
			source.connect(audioContext.destination);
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
