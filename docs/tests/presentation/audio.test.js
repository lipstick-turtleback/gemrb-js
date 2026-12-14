// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/presentation/audio.md §3: the SDLAudio law as it crosses
// the SDL_mixer seam — chunk/channel volume composition (SDLAudio.cpp:108,156),
// SetChannelPosition's angle+distance (SDLAudio.cpp:23–34), the 1000 ms fade
// (:170–178) and the reserved speech channel (:348–352). A fake SDL records the calls;
// what only a device can prove is listed in the page's Gap section.

import assert from "node:assert/strict";
import test from "node:test";

import {
	AudioPlaybackConfig,
	AudioPoint,
} from "../../../packages/engine/src/core/Audio/PlaybackConfig.js";
import { ChannelManager } from "../../../packages/engine/src/plugins/SDLAudio/ChannelManager.js";
import {
	SDLAudioBackend,
	SDLSoundBufferHandle,
} from "../../../packages/engine/src/plugins/SDLAudio/SDLAudio.js";

const MIX_MAX_VOLUME = 128; // SDL_mixer.h

/** The SDL + SDL_mixer surface SDLAudioBackend touches, recording every call. */
function fakeSDL({ channels = 4 } = {}) {
	const calls = [];
	let nextChannel = 0;
	const rec =
		(name) =>
		(...args) => {
			calls.push([name, ...args]);
			return 0;
		};
	return {
		calls,
		MIX_MAX_VOLUME,
		MIX_DEFAULT_FORMAT: 0x8010,
		SDL_INIT_AUDIO: 0x10,
		SDL_InitSubSystem: () => 0,
		Mix_OpenAudio: rec("Mix_OpenAudio"),
		Mix_QuerySpec: () => ({ frequency: 22050, format: 0x8010, channels }),
		Mix_AllocateChannels: (n) => n,
		Mix_ReserveChannels: rec("Mix_ReserveChannels"),
		Mix_ChannelFinished: rec("Mix_ChannelFinished"),
		// Each request gets its own channel: ChannelManager's map is emplace-only, so a
		// repeated channel number would make isMyChannel fail for the second source.
		Mix_PlayChannel: (_ch, _chunk, _loops) => nextChannel++,
		Mix_Playing: () => 1,
		Mix_GetError: () => "fake",
		Mix_GetChunk: () => null,
		Mix_VolumeChunk: rec("Mix_VolumeChunk"),
		Mix_Volume: rec("Mix_Volume"),
		Mix_SetPosition: rec("Mix_SetPosition"),
		Mix_FadeOutChannel: rec("Mix_FadeOutChannel"),
		Mix_HaltChannel: rec("Mix_HaltChannel"),
		Mix_HaltMusic: rec("Mix_HaltMusic"),
		Mix_CloseAudio: rec("Mix_CloseAudio"),
		SDL_QuitSubSystem: rec("SDL_QuitSubSystem"),
	};
}

/** A fresh backend per test; ChannelManager's statics are process-wide, so reset them. */
function backendWith(opts) {
	ChannelManager.shutdown();
	const sdl = fakeSDL(opts);
	const backend = new SDLAudioBackend(sdl);
	assert.equal(backend.init(), true);
	return { sdl, backend };
}

/** AudioPlaybackConfig has a default ctor (:32–46); the fields are what the laws read. */
function config(extra = {}) {
	const c = new AudioPlaybackConfig();
	c.channelVolume = 50;
	c.masterVolume = 40;
	c.muteDistance = 100;
	c.position = new AudioPoint(0, 0, 0);
	return Object.assign(c, extra);
}

const chunk = (id) => new SDLSoundBufferHandle(id, new Uint8Array(4));
const last = (calls, name) => calls.filter(([n]) => n === name).at(-1);

test("volume law: chunk volume is channelVolume%, channel volume is masterVolume%, both over MIX_MAX_VOLUME (SDLAudio.cpp:108,156)", () => {
	const { sdl, backend } = backendWith();
	const source = backend.createPlaybackSource(config(), true); // priority → reserved channel 0
	source.enqueue(chunk(7));
	// 128 * 50 / 100 and 128 * 40 / 100, truncated like the C integer division.
	assert.deepEqual(last(sdl.calls, "Mix_VolumeChunk"), ["Mix_VolumeChunk", 7, 64]);
	assert.deepEqual(last(sdl.calls, "Mix_Volume"), ["Mix_Volume", 0, 51]);
	// SetVolume takes a percent, not a mixer volume (:190–196).
	source.setVolume(25);
	assert.deepEqual(last(sdl.calls, "Mix_Volume"), ["Mix_Volume", 0, 32]);
});

test("SetChannelPosition: distance = min(255·dist/muteDistance, 255), angle int16, +180° on 2-channel hardware (SDLAudio.cpp:23–34)", () => {
	// Listener and source coincide: AngleFromPoints is −π/2, so +90 gives 0, distance 0.
	const { sdl, backend } = backendWith();
	const at = backend.createPlaybackSource(config({ spatial: true }), true);
	at.enqueue(chunk(1));
	assert.deepEqual(last(sdl.calls, "Mix_SetPosition"), ["Mix_SetPosition", 0, 0, 0]);

	// 3-4-5 triangle: distance 50 over a mute distance of 100 → floor(255*50/100) = 127.
	const moved = backend.createPlaybackSource(
		config({ spatial: true, position: new AudioPoint(30, 40, 0) }),
	);
	moved.enqueue(chunk(2));
	assert.equal(last(sdl.calls, "Mix_SetPosition")[3], 127, "distance scales by 255/muteDistance");

	// The same 50-unit distance with muteDistance 10 would be 1275 → clamped at 255.
	const close = backend.createPlaybackSource(
		config({ spatial: true, position: new AudioPoint(30, 40, 0), muteDistance: 10 }),
	);
	close.enqueue(chunk(3));
	assert.equal(last(sdl.calls, "Mix_SetPosition")[3], 255);

	// The 2-channel shift is exactly +180°, applied with int16 wrap after the calculation.
	const wide = backend.createPlaybackSource(
		config({ spatial: true, position: new AudioPoint(100, 0, 0) }),
	);
	wide.enqueue(chunk(4));
	const angleWide = last(sdl.calls, "Mix_SetPosition")[2];
	const { sdl: stereo, backend: stereoBackend } = backendWith({ channels: 2 });
	const narrow = stereoBackend.createPlaybackSource(
		config({ spatial: true, position: new AudioPoint(100, 0, 0) }),
	);
	narrow.enqueue(chunk(5));
	const angleNarrow = last(stereo.calls, "Mix_SetPosition")[2];
	assert.equal(angleNarrow, ((angleWide + 180) << 16) >> 16, "stereo hardware shifts the pan");
	assert.notEqual(angleWide, angleNarrow);
});

test("StopLooping is a 1000 ms fade that releases the channel only when it is not reserved (SDLAudio.cpp:167–175)", () => {
	const { sdl, backend } = backendWith();
	const reserved = backend.createPlaybackSource(config({ loop: true }), true);
	reserved.enqueue(chunk(1));
	reserved.stopLooping();
	assert.deepEqual(last(sdl.calls, "Mix_FadeOutChannel"), ["Mix_FadeOutChannel", 0, 1000]);
	assert.equal(reserved.channel, 0, "a reserved channel is kept for the next speech line");

	const normal = backend.createPlaybackSource(config({ loop: true }));
	normal.enqueue(chunk(2));
	assert.notEqual(normal.channel, -1, "the fake's Mix_PlayChannel assigned a channel");
	const assigned = normal.channel;
	normal.stopLooping();
	// The fade always names the source's own channel, reserved or not.
	assert.deepEqual(last(sdl.calls, "Mix_FadeOutChannel"), ["Mix_FadeOutChannel", assigned, 1000]);
	assert.equal(normal.channel, -1, "the non-reserved channel is released");
});

test("the speech channel is reserved and refused loudly when taken (SDLAudio.cpp:340–352)", () => {
	const { sdl, backend } = backendWith();
	assert.deepEqual(
		sdl.calls.find(([n]) => n === "Mix_ReserveChannels"),
		["Mix_ReserveChannels", 1],
	);
	const first = backend.createPlaybackSource(config(), true);
	assert.ok(first);
	// RESERVED_CHANNELS = 1: the second priority request is refused (ERROR log upstream).
	const second = backend.createPlaybackSource(config(), true);
	assert.equal(second, null);
	// A non-priority source is still served — it may take any free channel.
	const ordinary = backend.createPlaybackSource(config());
	assert.ok(ordinary);
	assert.equal(ordinary.channel, -1, "unassigned until Mix_PlayChannel picks one");
});
