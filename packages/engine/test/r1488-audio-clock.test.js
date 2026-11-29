// SPDX-License-Identifier: GPL-2.0-or-later
// r1488 pin: the boot audio adapter's simulated end-of-buffer runs on the injected
// engine clock, not on a second (host wall) clock.
//
// PlaybackHandle::IsPlaying (Playback.cpp:26–33) is what scripted speech waits
// consult (WaitForVoiceChannel, PlaySound speech). The port fabricates a
// finished-at deadline for the host backend; measuring it with Date.now() made it
// drift from the frame clock and impossible to reproduce headlessly, so the
// deadline now uses bootEngine's getMilliseconds.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { getAudioDrv } from "../src/core/Interface.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to boot the BG2 demo disc";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("the audio source's finished deadline follows the injected clock (Playback.cpp:26–33)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	let clock = 1000;
	const played = [];
	const audio = {
		playSound: (bytes, opts) => {
			played.push(opts?.name ?? "");
			return played.length;
		},
		setVolume: () => {},
		stopSound: () => {},
		getListenerPosition: () => ({ x: 0, y: 0, z: 0 }),
	};
	await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		audio,
		getMilliseconds: () => clock,
	});
	// the boot installs the host backend as the engine's audio driver (boot.js
	// setAudioDriver(audioBackend), Interface.cpp:1150)
	const drv = getAudioDrv();
	assert.ok(drv?.createPlaybackSource, "the boot installed the host audio backend as the driver");

	const source = drv.createPlaybackSource({}, false);
	source.enqueue({ bytes: new Uint8Array(8), length: 400, name: "GAM_01" });
	assert.equal(played.length, 1, "the host was asked to play the buffer");
	assert.equal(source.hasFinishedPlaying(), false, "still playing right after the enqueue");
	clock += 399;
	assert.equal(source.hasFinishedPlaying(), false, "399 of 400 ms");
	clock += 1;
	assert.equal(source.hasFinishedPlaying(), true, "the deadline lands on the injected clock");
	// a stopped source drops its deadline and reports finished
	source.stop();
	assert.equal(source.hasFinishedPlaying(), true);
});
