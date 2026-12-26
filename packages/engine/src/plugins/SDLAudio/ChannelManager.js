// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLAudio/ChannelManager.cpp plugins/SDLAudio/ChannelManager.h
// Purpose: ChannelManager implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Literal port of plugins/SDLAudio/ChannelManager.{h,cpp}. "SDL_mixer channels may be
// recycled by SDL for another source, so that they compete for one channel"
// (ChannelManager.h:14–17): the map records which source last got each channel, and
// the finished callback forgets it. The static state is module state; the SDL library
// is the one SDLAudioBackend::Init hands over (GemRB links libSDL_mixer globally).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

/** @type {any} the SDL / SDL_mixer API (set by init) */
let SDL = null;
let initialized = false; // ChannelManager.h:35
/** @type {Map<number, number>} channel → source id (ChannelManager.h:36) */
const channelMap = new Map();

/** ChannelManager (ChannelManager.h:21) — static-only, like upstream. */
export class ChannelManager {
	/** Init (ChannelManager.cpp:19–37). */
	static init(sdl, numChannels, numReserved) {
		if (initialized) return false; // :23–25
		SDL = sdl;
		const result = SDL.Mix_AllocateChannels(numChannels); // :27
		if (result < numChannels) {
			Log(
				LogLevel.WARNING,
				"SDLAudio",
				"Unable to fully allocate the required amount of channels.",
			); // :28–30
		}
		SDL.Mix_ReserveChannels(numReserved); // :32
		SDL.Mix_ChannelFinished(ChannelManager.finishedCallback); // :33
		initialized = true; // :36
		return true;
	}

	/** Request (ChannelManager.cpp:39–51). */
	static request(source, channel, chunk, loop) {
		const loops = loop ? -1 : 0; // :43
		const nextChannel = SDL.Mix_PlayChannel(channel, chunk, loops); // :44
		if (nextChannel === -1) return -1; // :45–47
		// :49 std::unordered_map::emplace — never overwrites an existing key
		if (!channelMap.has(nextChannel)) channelMap.set(nextChannel, source.getID());
		return nextChannel;
	}

	/** IsMyChannel (ChannelManager.cpp:54–59). */
	static isMyChannel(source, channel) {
		return channelMap.has(channel) && channelMap.get(channel) === source.getID();
	}

	/** finishedCallback (ChannelManager.cpp:61–65). */
	static finishedCallback(channel) {
		channelMap.delete(channel);
	}

	/**
	 * Test/teardown seam (port addition): the C++ statics live for the process, but a JS
	 * process may boot the engine more than once. Called from ~SDLAudioBackend.
	 */
	static shutdown() {
		initialized = false;
		channelMap.clear();
		SDL = null;
	}
}
