// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/AudioSettings.cpp core/Audio/AudioSettings.h
// Purpose: AudioSettings implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/AudioSettings.{h,cpp} (round 1185).
//
// DI deviation: upstream reads core->GetDictionary() (AudioSettings.cpp:87,102);
// the port takes the dictionary through the constructor seam (boot injects the
// canonical store), because the engine has no `core` global (rule 14).

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { Orient } from "../Orientation.js";
import { AudioPlaybackConfig, AudioPoint } from "./PlaybackConfig.js";

/** SFXChannel (AudioSettings.h:14–42): the audio mixer channels; `count` is the
 * channel-index sentinel. CharN are derived from Char0 by party index. Used by
 * DisplayStringCore's voice channel choice (GSUtils.cpp:523–531), Projectile
 * (Missile) and ScriptedAnimation (Hits) sounds. */
export const SFXChannel = Object.freeze({
	NARRATOR: 0, // :15
	MAIN_AMBIENT: 1, // AREA_AMB in the 2da (:16)
	ACTIONS: 2, // :17
	SWINGS: 3, // :18
	CASTING: 4, // :19
	GUI: 5, // :20
	DIALOG: 6, // :21
	CHAR0: 7, // :22; Char1..Char9 follow by party index (:23–33)
	CHAR1: 8,
	CHAR2: 9,
	CHAR3: 10,
	CHAR4: 11,
	CHAR5: 12,
	CHAR6: 13,
	CHAR7: 14,
	CHAR8: 15,
	CHAR9: 16,
	MONSTER: 17, // :34
	HITS: 18, // :35
	MISSILE: 19, // :36
	AMBIENT_LOOP: 20, // :37
	AMBIENT_OTHER: 21, // :38
	WALK_CHAR: 22, // :39
	WALK_MONSTER: 23, // :40
	ARMOR: 24, // :41
	COUNT: 25, // :41 count
});

/** AudioPreset (AudioSettings.h:44–50). */
export const AudioPreset = Object.freeze({
	DIALOG: 0,
	ENV_VOICE: 1,
	SCREEN_ACTION: 2,
	SPATIAL: 3,
	SPATIAL_VOICE: 4,
});

/** channelEnumMap (AudioSettings.cpp:11–37) — the sndchann.2da row names. */
const CHANNEL_ENUM_MAP = new Map([
	["NARRATIO", SFXChannel.NARRATOR],
	["AREA_AMB", SFXChannel.MAIN_AMBIENT],
	["ACTIONS", SFXChannel.ACTIONS],
	["SWINGS", SFXChannel.SWINGS],
	["CASTING", SFXChannel.CASTING],
	["GUI", SFXChannel.GUI],
	["DIALOG", SFXChannel.DIALOG],
	["CHARACT0", SFXChannel.CHAR0],
	["CHARACT1", SFXChannel.CHAR1],
	["CHARACT2", SFXChannel.CHAR2],
	["CHARACT3", SFXChannel.CHAR3],
	["CHARACT4", SFXChannel.CHAR4],
	["CHARACT5", SFXChannel.CHAR5],
	["CHARACT6", SFXChannel.CHAR6],
	["CHARACT7", SFXChannel.CHAR7],
	["CHARACT8", SFXChannel.CHAR8],
	["CHARACT9", SFXChannel.CHAR9],
	["MONSTER", SFXChannel.MONSTER],
	["HITS", SFXChannel.HITS],
	["MISSILE", SFXChannel.MISSILE],
	["AMBIENTL", SFXChannel.AMBIENT_LOOP],
	["AMBIENTN", SFXChannel.AMBIENT_OTHER],
	["WALKINGC", SFXChannel.WALK_CHAR],
	["WALKINGM", SFXChannel.WALK_MONSTER],
	["ARMOR", SFXChannel.ARMOR],
]);

/** AudioSettings::GetChannelByName (AudioSettings.cpp:39–47). */
export function getChannelByName(channelName) {
	const channel = CHANNEL_ENUM_MAP.get(String(channelName));
	return channel ?? SFXChannel.COUNT; // :46
}

/** AudioSettings (AudioSettings.h:52–81, AudioSettings.cpp).
 * @param {{ dictionary?: { get(name: string): unknown } }} [seams] */
export class AudioSettings {
	constructor(seams = {}) {
		this.dictionary = seams.dictionary ?? null;
		// EnumArray<SFXChannel,int> channels (h:74) — default-constructed: all 0
		// until ReadSoundChannelsTable (Interface.cpp:957–980) fills them.
		this.channels = new Array(SFXChannel.COUNT).fill(0);
		// h:75 — Size screenSize { 640, 480 }
		this.screenSize = { width: 640, height: 480 };
	}

	/** SetScreenSize (AudioSettings.cpp:49–52), called from setup (:1142). */
	setScreenSize(size) {
		this.screenSize = { width: size?.width ?? 0, height: size?.height ?? 0 };
	}

	/** UpdateChannel (AudioSettings.cpp:54–65): clamp 0..100; unknown names are
	 * refused upstream (:58–60) — logged here as a port addition (rule 12). */
	updateChannel(channelName, volume) {
		const idx = CHANNEL_ENUM_MAP.get(String(channelName));
		if (idx === undefined) {
			Log(LogLevel.DEBUG, "AudioSettings", `UpdateChannel: unknown channel "${channelName}" (:58)`);
			return;
		}
		this.channels[idx] = Math.min(100, Math.max(0, volume | 0)); // :63–64
	}

	/** GetChannelHeight (AudioSettings.cpp:67–74): only Actions sits off the ground. */
	getChannelHeight(channel) {
		return channel === SFXChannel.ACTIONS ? 100 : 0; // :69–72
	}

	/** GetVolumeByChannel (AudioSettings.cpp:76–83). */
	getVolumeByChannel(channel) {
		if (channel >= SFXChannel.COUNT) return 100; // :78–79
		return this.channels[channel]; // :81
	}

	/** GetVolumeBySetting (AudioSettings.cpp:85–88) — dictionary, default 100. */
	getVolumeBySetting(settingName) {
		return this.dictionary?.get?.(settingName) ?? 100; // :87
	}

	/** GetMusicVolume (AudioSettings.cpp:90–93). */
	getMusicVolume() {
		return this.getVolumeBySetting("Volume Music");
	}

	/** GetAmbientVolume (AudioSettings.cpp:95–98). */
	getAmbientVolume() {
		return this.getVolumeBySetting("Volume Ambients");
	}

	/** UseEnvironmentalAudio (AudioSettings.cpp:100–103). */
	useEnvironmentalAudio() {
		return (this.dictionary?.get?.("Environmental Audio") ?? 0) > 0; // :102
	}

	/** ConfigPresetMusic (AudioSettings.cpp:105–111). */
	configPresetMusic() {
		const config = new AudioPlaybackConfig();
		config.masterVolume = this.getVolumeBySetting("Volume Music"); // :108
		return config;
	}

	/** ConfigPresetMovie (AudioSettings.cpp:113–119). */
	configPresetMovie() {
		const config = new AudioPlaybackConfig();
		config.masterVolume = this.getVolumeBySetting("Volume Movie"); // :116
		return config;
	}

	/** ConfigPresetDialog (AudioSettings.cpp:122–129) — not spatial, no EFX. */
	configPresetDialog(channel = SFXChannel.DIALOG) {
		const config = new AudioPlaybackConfig();
		config.channelVolume = this.getVolumeByChannel(channel); // :125
		config.masterVolume = this.getVolumeBySetting("Volume Voices"); // :126
		return config;
	}

	/** ConfigPresetDirectional (AudioSettings.cpp:132–147): a spatial voice with
	 * a 120° cone aimed by the orientation. Upstream maps orient_t (0 = south,
	 * clockwise) onto a math-plane angle (:139–144): rot = -(deg) - 90°. */
	configPresetDirectional(channel, p, orientation) {
		const config = this.configPresetSpatialVoice(channel, p); // :134
		config.directional = true; // :135
		config.cone = 120; // :136
		const rot = -(orientation / Orient.MAX) * 360.0 * (Math.PI / 180.0) - Math.PI * 0.5; // :140–141
		config.direction = [Math.cos(rot), Math.sin(rot), 0.0]; // :142–144
		return config;
	}

	/** ConfigPresetPointAmbient (AudioSettings.cpp:150–165): ambient with an
	 * IE-authored location and mute range. */
	configPresetPointAmbient(gain, p, range, loop) {
		const channel = loop ? SFXChannel.MAIN_AMBIENT : SFXChannel.AMBIENT_OTHER; // :152
		const channelVolume = this.getVolumeByChannel(channel); // :153

		const config = new AudioPlaybackConfig();
		config.masterVolume = this.getVolumeBySetting("Volume Ambients"); // :156
		// :157 — gain floors at 45, doubled for the point ambient; upstream is
		// integer arithmetic, so the division truncates.
		config.channelVolume = Math.trunc((Math.max(45, gain) * channelVolume) / 100) * 2;
		config.efx = this.useEnvironmentalAudio(); // :158
		config.spatial = true; // :159
		config.muteDistance = range; // :160
		config.position = AudioPoint.fromPoint(p, this.getChannelHeight(channel)); // :161
		config.loop = loop; // :162
		return config;
	}

	/** ConfigPresetMainAmbient (AudioSettings.cpp:168–178) — general map ambient. */
	configPresetMainAmbient(gain, loop) {
		const channelVolume = this.getVolumeByChannel(
			loop ? SFXChannel.MAIN_AMBIENT : SFXChannel.AMBIENT_OTHER,
		); // :170

		const config = new AudioPlaybackConfig();
		config.masterVolume = this.getVolumeBySetting("Volume Ambients"); // :173
		config.loop = loop; // :174
		config.channelVolume = Math.trunc((gain * channelVolume) / 100); // :175 (integer division)
		return config;
	}

	/** ConfigPresetByChannel (AudioSettings.cpp:181–198): spatial SFX; the mute
	 * distance is the smaller screen dimension, walking sounds hear farther (:193–195). */
	configPresetByChannel(channel, p) {
		const distance = Math.min(this.screenSize.width, this.screenSize.height); // :183

		const config = new AudioPlaybackConfig();
		config.efx = this.useEnvironmentalAudio(); // :186
		config.spatial = true; // :187
		config.muteDistance = distance; // :188
		config.position = AudioPoint.fromPoint(p, this.getChannelHeight(channel)); // :189
		config.channelVolume = this.getVolumeByChannel(channel); // :190
		config.masterVolume = this.getVolumeBySetting("Volume SFX"); // :191

		if (channel === SFXChannel.WALK_CHAR || channel === SFXChannel.WALK_MONSTER) {
			config.muteDistance = Math.trunc((distance * 3) / 2); // :194 (integer division)
		}
		return config;
	}

	/** ConfigPresetScreenAction (AudioSettings.cpp:201–207) — UI and similar. */
	configPresetScreenAction(channel) {
		const config = new AudioPlaybackConfig();
		config.masterVolume = this.getVolumeByChannel(channel); // :204
		return config;
	}

	/** ConfigPresetEnvVoice (AudioSettings.cpp:210–218) — selection sounds. */
	configPresetEnvVoice(channel) {
		const config = new AudioPlaybackConfig();
		config.efx = this.useEnvironmentalAudio(); // :213
		config.channelVolume = this.getVolumeByChannel(channel); // :214
		config.masterVolume = this.getVolumeBySetting("Volume Voices"); // :215
		return config;
	}

	/** ConfigPresetSpatialVoice (AudioSettings.cpp:221–234). */
	configPresetSpatialVoice(channel, p) {
		const distance = Math.min(this.screenSize.width, this.screenSize.height); // :223

		const config = new AudioPlaybackConfig();
		config.efx = this.useEnvironmentalAudio(); // :226
		config.spatial = true; // :227
		config.muteDistance = distance; // :228
		config.position = AudioPoint.fromPoint(p, this.getChannelHeight(channel)); // :229
		config.channelVolume = this.getVolumeByChannel(channel); // :230
		config.masterVolume = this.getVolumeBySetting("Volume Voices"); // :231
		return config;
	}
}
