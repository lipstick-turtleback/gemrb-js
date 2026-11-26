// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/PlaybackConfig.h
// Purpose: AudioPoint + AudioPlaybackConfig structs for audio playback and spatial sound.
// Readiness: ported (round 1185)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-status.md
// End GemRB port metadata

// Faithful port of core/Audio/PlaybackConfig.h (round 1185).
//
// AudioPoint (PlaybackConfig.h:19–27) is a Point + z (channel height); the JS
// port mirrors it with plain numbers so the spatial monitor seam can read it
// without a Point instance. AudioPlaybackConfig (:29–47) carries the preset
// volumes and spatial parameters the audio plugin consumes.

/** AudioPoint (PlaybackConfig.h:19–27). */
export class AudioPoint {
	constructor(x = 0, y = 0, z = 0) {
		this.x = x;
		this.y = y;
		this.z = z;
	}

	/** AudioPoint(const Point&, z) (:21–23). */
	static fromPoint(p, z = 0) {
		return new AudioPoint(p.x, p.y, z);
	}
}

/** AudioPlaybackConfig (PlaybackConfig.h:29–47). Defaults match upstream. */
export class AudioPlaybackConfig {
	constructor() {
		this.loop = false; // :30
		this.efx = false; // :31
		this.masterVolume = 100; // :32–33 "0-100 by settings"
		this.channelVolume = 100; // :34–35 "zero or positive by channel"
		this.spatial = false; // :37
		this.position = new AudioPoint(); // :38
		this.muteDistance = 1; // :39
		this.directional = false; // :41
		this.direction = [0.0, 0.0, 0.0]; // :42
		this.cone = 0; // :43–44 "0 to 360"
	}
}
