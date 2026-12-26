// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/Playback.cpp core/Audio/Playback.h
// Purpose: Playback implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/Playback.{h,cpp} (round 1186).
//
// Platform boundary: the audio driver plugin (SDLAudio/OpenAL) is a platform
// seam; this class speaks the AudioBackend contract
// (createPlaybackSource/loadSound) and the host/boot supplies the driver. The
// upstream silent early-returns (:98–100, :103–105, :108–110, :133–135,
// :139–141, :161–163, :166–168) are logged as port additions (rule 12).
//
// DI: core->GetAudioSettings()/GetAudioDrv()/GetAudioSpatialMonitor() arrive
// through the canonical Interface.js stores (used inside methods only — the
// runtime-only cycle is safe); `core->GetGame()` through services.currentAreaName.

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { AudioPlaybackConfig } from "@gemrb-js/formats/core/Audio/PlaybackConfig.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getAudioDrv, getAudioSettings, getAudioSpatialMonitor } from "../Interface.js";
import { AudioBufferCache } from "./BufferCache.js";

/** PlaybackHandle (Playback.h/cpp:12–55). */
export class PlaybackHandle {
	constructor(source, length, height) {
		this.source = source; // :12
		this.length = length; // :12
		this.height = height; // config.position.z (:115)
	}

	/** GetSourceHandle (Playback.cpp:21–24) — SpatialMonitor keys its handles
	 * off this (SpatialMonitor.cpp:21, :60). */
	getSourceHandle() {
		return this.source;
	}

	/** GetLengthMs (Playback.cpp:16–19). */
	getLengthMs() {
		return this.length;
	}

	/** IsPlaying (Playback.cpp:26–33). */
	isPlaying() {
		if (this.source) return !this.source.hasFinishedPlaying(); // :28–29
		return false; // :32
	}

	/** SetPosition (Playback.cpp:35–40) — the spatial monitor moves the source. */
	setPosition(p) {
		if (this.source) this.source.setPosition({ x: p.x, y: p.y, z: this.height }); // :38
	}

	/** StopLooping (Playback.cpp:42–47). */
	stopLooping() {
		if (this.source) this.source.stopLooping(); // :44
	}

	/** Stop (Playback.cpp:49–55) — reset drops the source. */
	stop() {
		if (this.source) {
			this.source.stop();
			this.source = null; // :53 holder reset
		}
	}
}

/** So many channels of the driver stay free of footsteps (FOOTSTEP-1); SDL's has 47 for all sounds. */
const CHANNELS_KEPT_FROM_STEPS = 32;

/** AudioPlayback (Playback.h:40–57, Playback.cpp).
 * @param {string[]} defaultSounds defaultSoundsRes (Playback.h:55, gamedata->defaultSounds)
 * @param {{ loadSoundResource?: (ref: string) => any, currentAreaName?: () => string, spatialMonitor?: any }} [services] gamedata SoundMgr load + area/game DI seams */
export class AudioPlayback {
	constructor(defaultSounds, services = {}) {
		this.defaultSounds = defaultSounds ?? []; // :57–59
		this.services = services;
		this.bufferCache = new AudioBufferCache(40); // Playback.h:54
		this.activeSources = new Set(); // Playback.h:56 activeSources
		this.speech = null; // Playback.h:57 speech (persistent speech source)
	}

	/** Play(resource, preset, channel) (Playback.cpp:61–81). */
	playPreset(resource, preset, channel) {
		const settings = getAudioSettings(); // :63
		let config = new AudioPlaybackConfig(); // :64 default-constructed AudioPlaybackConfig
		switch (preset) {
			case AudioPreset.DIALOG:
				config = settings?.configPresetDialog?.(channel); // :67–69
				break;
			case AudioPreset.ENV_VOICE:
				config = settings?.configPresetEnvVoice?.(channel); // :70–72
				break;
			case AudioPreset.SCREEN_ACTION:
				config = settings?.configPresetScreenAction?.(channel); // :73–75
				break;
			default:
				break; // :76–77 — a fresh default config
		}
		if (!config) config = new AudioPlaybackConfig(); // settings seam absent → default (:64)
		return this.play(resource, config); // :80
	}

	/** Play(resource, preset, channel, point) (Playback.cpp:83–87). */
	playAt(resource, preset, channel, point) {
		// Port addition (FOOTSTEP-1): a crowd on the move would take every channel, and a blow or a spell be refused
		if (channel === SFXChannel.WALK_CHAR || channel === SFXChannel.WALK_MONSTER) {
			const free = getAudioDrv()?.getFreeChannels?.() ?? Number.POSITIVE_INFINITY;
			if (free < CHANNELS_KEPT_FROM_STEPS) {
				Log(LogLevel.DEBUG, "AudioPlayback", `Step "${resource}" left out: ${free} channels free`);
				return null;
			}
		}
		const settings = getAudioSettings();
		const config =
			preset === AudioPreset.SPATIAL_VOICE
				? settings?.configPresetSpatialVoice?.(channel, point) // :85
				: settings?.configPresetByChannel?.(channel, point); // :85
		return this.play(resource, config ?? new AudioPlaybackConfig()); // :86
	}

	/** PlayDirectional (Playback.cpp:89–92). */
	playDirectional(resource, channel, point, orientation) {
		return this.play(
			resource,
			getAudioSettings()?.configPresetDirectional?.(channel, point, orientation),
		); // :91
	}

	/** Play(resource, config) (Playback.cpp:94–122) — the core path. */
	play(resource, config) {
		this.housekeeping(); // :96
		if (!resource) {
			Log(LogLevel.DEBUG, "AudioPlayback", "Play: empty resource (:98)"); // port addition
			return null;
		}
		const cacheEntry = this.getBuffer(resource, config); // :102
		if (!cacheEntry?.handle) {
			Log(LogLevel.DEBUG, "AudioPlayback", `Play: no sound buffer for "${resource}" (:103)`);
			return null;
		}
		const driver = getAudioDrv();
		const source = driver?.createPlaybackSource?.(config ?? {}); // :107
		if (!source) {
			Log(
				LogLevel.DEBUG,
				"AudioPlayback",
				`Play: audio driver refused a playback source (:108) for "${resource}"`,
			);
			return null;
		}
		source.enqueue(cacheEntry.handle); // :111
		this.activeSources.add(source); // :113

		const handle = new PlaybackHandle(source, cacheEntry.length, config?.position?.z ?? 0); // :115
		if (config?.spatial) {
			// :116–119 — the spatial monitor tracks the handle against the area.
			// DI: `core->GetGame()` has no engine global; boot injects the area name.
			this.#getMonitor()?.addHandleToMonitor?.(handle, this.services.currentAreaName?.() ?? "");
		}
		return handle;
	}

	/** PlayDefaultSound(index, channel) (Playback.cpp:124–127) delegates to the
	 * config overload (:129–152). */
	playDefaultSound(index, channel = 0) {
		return this.playDefaultSoundConfig(
			index,
			getAudioSettings()?.configPresetScreenAction?.(channel),
		); // :126
	}

	/** PlayDefaultSound(index, config) (Playback.cpp:129–152). */
	playDefaultSoundConfig(index, config) {
		this.housekeeping(); // :131
		if (index >= this.defaultSounds.length) {
			Log(
				LogLevel.DEBUG,
				"AudioPlayback",
				`PlayDefaultSound: index ${index} beyond the table (:133)`,
			);
			return null;
		}
		const resource = this.defaultSounds[index]; // :137
		const cacheEntry = this.getBuffer(resource, config); // :138
		if (!cacheEntry?.handle) {
			Log(LogLevel.DEBUG, "AudioPlayback", `PlayDefaultSound: no buffer for "${resource}" (:139)`);
			return null;
		}
		const driver = getAudioDrv();
		const source = driver?.createPlaybackSource?.(config ?? {}); // :143
		if (!source) {
			Log(
				LogLevel.DEBUG,
				"AudioPlayback",
				`PlayDefaultSound: driver refused a source (:144) for "${resource}"`,
			);
			return null;
		}
		source.enqueue(cacheEntry.handle); // :147
		this.activeSources.add(source); // :149
		return new PlaybackHandle(source, cacheEntry.length, config?.position?.z ?? 0); // :151
	}

	/** PlaySpeech (Playback.cpp:154–178) — the single persistent speech source.
	 * r1626 EA-D1: upstream default `interrupt = true` (Playback.h:50) — the
	 * PlaySound(isSpeech) action path (Actions.cpp:1939) relies on it. */
	playSpeech(resource, config, interrupt = true) {
		this.housekeeping(); // :156
		if (!this.speech) {
			this.speech = getAudioDrv()?.createPlaybackSource?.(config ?? {}, true); // :159
		}
		if (!this.speech) {
			Log(LogLevel.DEBUG, "AudioPlayback", "PlaySpeech: no speech source (:161)");
			return 0;
		}
		const cacheEntry = this.getBuffer(resource, config); // :165
		if (!cacheEntry?.handle) {
			Log(LogLevel.DEBUG, "AudioPlayback", `PlaySpeech: no buffer for "${resource}" (:166)`);
			return 0;
		}
		if (interrupt) this.speech.stop(); // :170–172
		this.speech.reconfigure?.(config ?? {}); // :174
		this.speech.enqueue(cacheEntry.handle); // :175
		return cacheEntry.length; // :177
	}

	/** StopSpeech (Playback.cpp:180–186). */
	stopSpeech() {
		if (this.speech) {
			this.housekeeping(); // :183
			this.speech.stop(); // :184
		}
	}

	/** GetBuffer (Playback.cpp:188–209). */
	getBuffer(resource, config) {
		const cached = this.bufferCache.lookup(resource); // :190–193
		if (cached) return cached;

		const sound = this.services.loadSoundResource?.(resource) ?? null; // gamedata->GetResourceHolder<SoundMgr> (:195)
		if (!sound) {
			Log(LogLevel.DEBUG, "AudioPlayback", `GetBuffer: no sound resource "${resource}" (:195)`);
			return null;
		}
		const length = sound.getLengthMs(); // :200
		const handle = getAudioDrv()?.loadSound?.(sound, config ?? {}); // :201
		if (!handle) {
			Log(LogLevel.DEBUG, "AudioPlayback", `GetBuffer: driver could not load "${resource}" (:202)`);
			return null;
		}
		return this.bufferCache.setAt(resource, handle, length); // :206–208
	}

	/** Housekeeping (Playback.cpp:211–220): drop finished sources.
	 * Upstream erases from the live list as it walks it (`it = activeSources.erase(it)`);
	 * a JS Set iterator tolerates deleting the element it is on, so the port walks the
	 * set itself instead of copying it on every play cycle (wave-14 S2-12 — the old
	 * `[...this.activeSources]` allocated a snapshot per call). */
	housekeeping() {
		for (const source of this.activeSources) {
			if (source.hasFinishedPlaying()) this.activeSources.delete(source); // :214–215
		}
	}

	#getMonitor() {
		return this.services.spatialMonitor ?? getAudioSpatialMonitor(); // Playback.cpp:118
	}
}
