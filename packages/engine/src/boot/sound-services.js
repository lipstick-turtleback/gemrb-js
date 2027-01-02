// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Playing a sound of the game: its bytes, its place and its channel.

import { LOG_LEVEL, logTo } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { readSoundBytesSync, soundDurationMs } from "../boot/sounds.js";
import { getAudioSpatialMonitor } from "../core/Interface.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createSoundServices(boot) {
	const { audioSettings, logger, scheduler, takeOf } = boot;

	const audioSvc = {
		settings: audioSettings, // AudioSettings presets (AudioSettings.cpp:105–234)
		playback: {
			// AudioPlayback is the canonical path (Playback.cpp:94–178). Before GameData
			// creates it nothing can play (no driver buffer yet); the header length still
			// answers the speech-wait callers (GSUtils.cpp:542–551).
			play: (path, config) => {
				if (boot.audioPlaybackRef) return boot.audioPlaybackRef.play(takeOf(path), config);
				const key = takeOf(path);
				const bytes = readSoundBytesSync(scheduler, key, logger);
				if (!bytes) return null;
				const ms = soundDurationMs(bytes);
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"Core",
					`${key}: played before AudioPlayback exists — silent`,
				);
				return { getLengthMs: () => ms };
			},
			playSpeech: (path, config, interrupt) => {
				if (boot.audioPlaybackRef)
					return boot.audioPlaybackRef.playSpeech(takeOf(path), config, interrupt);
				const key = takeOf(path);
				const bytes = readSoundBytesSync(scheduler, key, logger);
				if (!bytes) return 0;
				const ms = soundDurationMs(bytes);
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"Core",
					`${key}: speech before AudioPlayback exists — silent`,
				);
				return ms;
			},
		},
		// core->audioSpatialMonitor (Interface.h) — ScriptedAnimation::UpdateSound
		// re-positions a playing VVC sound through it (ScriptedAnimation.cpp:531–534);
		// a getter because the monitor is created after this literal (r1648 W10-FXA-1).
		get spatialMonitor() {
			return getAudioSpatialMonitor();
		},
	};
	return audioSvc;
}
