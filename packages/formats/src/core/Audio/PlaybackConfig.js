// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/PlaybackConfig.h
// Purpose: PlaybackConfig declarations for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/PlaybackConfig.h (round 1185).
//
// AudioPoint (PlaybackConfig.h:20–32) is a Point + z (channel height); the JS
// port mirrors it with plain numbers so the spatial monitor seam can read it
// without a Point instance. AudioPlaybackConfig (:29–47) carries the preset
// volumes and spatial parameters the audio plugin consumes.

/** AudioPoint (PlaybackConfig.h:20–32). */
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

/** AudioPlaybackConfig (PlaybackConfig.h:30–47). Defaults match upstream. */
export class AudioPlaybackConfig {
	constructor() {
		this.loop = false; // :31
		this.efx = false; // :32
		this.masterVolume = 100; // :33–34 "0-100 by settings"
		this.channelVolume = 100; // :35–36 "zero or positive by channel"
		this.spatial = false; // :38
		this.position = new AudioPoint(); // :39
		this.muteDistance = 1; // :41
		this.directional = false; // :43
		this.direction = [0.0, 0.0, 0.0]; // :44
		this.cone = 0; // :45–46 "0 to 360"
	}
}
