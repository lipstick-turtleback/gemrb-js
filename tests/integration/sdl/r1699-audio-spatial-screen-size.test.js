// SPDX-License-Identifier: GPL-2.0-or-later
// r1699 — the engine's screen size is GemRB's config.Width/Height, and it is never 0:
// AudioSettings::SetScreenSize (Interface.cpp:1145) feeds ConfigPresetByChannel's mute
// distance (AudioSettings.cpp:183,188) and ConfigPresetSpatialVoice's (:223,228), so a
// 0×0 screen made every spatial sound reach SetChannelPosition as Mix_SetPosition(distance
// 255) → SDL_mixer's `distance_f = 0` → all samples scaled to silence. Boot used to read
// `config.Width ?? 0` from the host's PARTIAL config (apps/game passes worldMap/
// globalScript only), so spells, swings, hits, missiles, monster and spatial voices were
// silent while streamed music and the non-spatial dialog/GUI presets played.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine/boot.js";
import { AudioPlayback } from "@gemrb-js/engine/core/Audio/Playback.js";
import {
	getAudioPlayback,
	getAudioSettings,
	setAudioDriver,
	setAudioPlayback,
	setAudioSettings,
} from "@gemrb-js/engine/core/Interface.js";
import { CoreSettings } from "@gemrb-js/engine/core/InterfaceConfig.js";
import { SDLAudioBackend } from "@gemrb-js/engine/plugins/SDLAudio/SDLAudio.js";
import {
	AudioPreset,
	AudioSettings,
	SFXChannel,
} from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { createSDL } from "@gemrb-js/sdl";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** Interface.cpp:1145 — config.Width/Height, i.e. the display the host created. */
async function bootScreenSize({ config = {}, video } = {}) {
	const eng = await bootEngine({
		// loose data only: boot needs fonts.2da to reach the audio setup
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		config,
		video,
		logger: quiet,
	});
	const size = getAudioSettings().screenSize;
	return { size, eng };
}

test("bootEngine seeds AudioSettings' screen size from the host's display, never 0×0", async () => {
	// apps/game: a partial config (no Width/Height) + the display it created (1024x768).
	const host = await bootScreenSize({ video: { init: () => 0, screenSize: { w: 1024, h: 768 } } });
	assert.deepEqual(host.size, { width: 1024, height: 768 });
	// A GemRB.cfg resolution wins, exactly like InterfaceConfig.cpp:170/:158.
	const configured = await bootScreenSize({
		config: { Width: 800, Height: 600 },
		video: { init: () => 0, screenSize: { w: 1024, h: 768 } },
	});
	assert.deepEqual(configured.size, { width: 800, height: 600 });
	// Headless harness without a video driver: CoreSettings' own defaults
	// (InterfaceConfig.h:81–82), not 0 — a 0 mute distance silences every spatial sound.
	const defaults = new CoreSettings();
	const bare = await bootScreenSize();
	assert.deepEqual(bare.size, { width: defaults.Width, height: defaults.Height });
	assert.equal(defaults.Width, 640);
	assert.equal(defaults.Height, 480);
});

/** A SoundMgr-shaped resource (SoundMgr.h:27–47) of `frames` constant-value samples. */
function soundMgr({ frames = 22050, value = 1000, channels = 1, sampleRate = 22050 } = {}) {
	return {
		getNumSamples: () => frames,
		getChannels: () => channels,
		getSampleRate: () => sampleRate,
		getLengthMs: () => Math.trunc((Math.trunc(frames / channels) * 1000) / sampleRate),
		readSamples(buf, n) {
			const got = Math.min(n, frames);
			for (let i = 0; i < got; i++) buf[i] = value;
			return got;
		},
	};
}

/**
 * Play one spatial sound down the whole path (AudioSettings preset → AudioPlayback →
 * SDLAudioBackend → SDL_mixer → the device) and report the mixed peak. A host hook
 * captures the device feed, so no device id and no real sound card is involved.
 */
function spatialPeak({ width, height, listener, position }) {
	let feed = null; // the host device callback SDL_mixer mixes into (SDL_audio.js feed)
	const SDL = createSDL({
		now: () => 0,
		audio: {
			sampleRate: 22050,
			channels: 2,
			open(_spec, deviceFeed) {
				feed = deviceFeed;
				return true;
			},
		},
	});
	const driver = new SDLAudioBackend(SDL);
	assert.equal(driver.init(), true, "Mix_OpenAudio on the host's device");

	const settings = new AudioSettings({ dictionary: { get: () => 100 } });
	for (let ch = 0; ch < SFXChannel.COUNT; ch++) settings.channels[ch] = 100; // sndchann.2da
	settings.setScreenSize({ width, height });
	setAudioSettings(settings);
	setAudioDriver(driver);
	driver.setListenerPosition(listener);

	const playback = new AudioPlayback([], {
		loadSoundResource: () => soundMgr(),
		currentAreaName: () => "AR0602",
	});
	setAudioPlayback(playback);
	const handle = playback.playAt("FX_SOUND", AudioPreset.SPATIAL, SFXChannel.MISSILE, position);
	assert.ok(handle, "the sound was accepted");
	const config = settings.configPresetByChannel(SFXChannel.MISSILE, position);
	const bytes = feed(4096 * 4); // 4096 stereo S16 frames
	const peak = measurePeak(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2));
	driver.destructor();
	setAudioDriver(null);
	setAudioPlayback(null);
	return { peak, muteDistance: config.muteDistance, spatial: config.spatial };
}

function measurePeak(pcm) {
	let peak = 0;
	for (const v of pcm) peak = Math.max(peak, Math.abs(v));
	return peak;
}

test("a spatial preset is audible only when the screen size (mute distance) is real", () => {
	const listener = { x: 3000, y: 2300 };
	const position = { x: 3122, y: 2455 };
	const silent = spatialPeak({ width: 0, height: 0, listener, position });
	assert.equal(silent.spatial, true);
	assert.equal(silent.muteDistance, 0, "a 0×0 screen: ConfigPresetByChannel's distance (:183)");
	assert.equal(silent.peak, 0, "distance 255 attenuates every sample to silence");

	const audible = spatialPeak({ width: 640, height: 480, listener, position });
	assert.equal(audible.muteDistance, 480, "min(screen w, h) (:183)");
	assert.ok(audible.peak > 0, "the same sound plays when the mute distance is real");
});
