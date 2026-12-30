// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Audio/SpatialMonitor.cpp core/Audio/SpatialMonitor.h
// Purpose: SpatialMonitor implementation for audio playback and spatial sound.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of core/Audio/SpatialMonitor.{h,cpp} (round 1187).
//
// DI (rule 14): `core->GetGame()` arrives through services.game();
// `core->GetGameControl()` and `core->GetAudioDrv()` through the canonical
// Interface.js stores (used inside methods only). Upstream keeps
// std::weak_ptr<SoundSourceHandle>; JS has no weak refs, so a source counts as
// expired once it reports finished (the handle is dropped then — deviation).
// The identity check at cpp:60 compares the same source object (operator== on
// handles is pointer identity here).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getAudioDrv, getGameControl } from "../Interface.js";

// r1626 EA-D2: rule-12 log for upstream-silent guard refusals (once per kind).
const loggedOnce = new Set();
function logOnce(owner, msg) {
	if (loggedOnce.has(msg)) return;
	loggedOnce.add(msg);
	Log(LogLevel.DEBUG, owner, msg);
}

/** SpatialMonitor (SpatialMonitor.h:19–31, SpatialMonitor.cpp).
 * @param {{ game?: () => any }} [services] DI seam for core->GetGame() */
export class SpatialMonitor {
	constructor(services = {}) {
		this.services = services;
		// cpp:16 — occlusion only exists if the audio driver supports it
		this.active = getAudioDrv()?.hasOcclusionFeature?.() ?? false;
		this.monitoredHandles = []; // :28 — SpatialHandle { source, map }
	}

	/** AddHandleToMonitor(PlaybackHandle) (cpp:18–23). */
	addHandleToMonitor(playbackHandle, mapName) {
		if (playbackHandle) this.addHandleToSource(playbackHandle.getSourceHandle(), mapName); // :21
	}

	/** AddHandleToMonitor(SoundSourceHandle) (cpp:25–41). */
	addHandleToSource(source, mapName) {
		if (!this.active || !source) {
			logOnce("SpatialMonitor", "addHandleToSource: occlusion inactive or no source (:27–29)");
			return;
		}
		if (!source.isSpatial?.()) {
			logOnce("SpatialMonitor", "addHandleToSource: source is not spatial (:31–33)");
			return;
		}
		this.housekeeping(); // r1626 EA-D5: port-side hardening — keep the list tight locally
		this.monitoredHandles.push({ source, map: mapName }); // :35–38
		this.evaluateOcclusion(this.monitoredHandles[this.monitoredHandles.length - 1]); // :40
	}

	/** UpdateSoundEffects (cpp:43–54) — called from Map::ExploreMapChunk
	 * (Map.cpp:3073), Map::UpdateFog (Map.cpp:3106) and GameControl::MoveViewportTo
	 * (GUI/GameControl.cpp:1824). */
	updateSoundEffects() {
		if (!this.active) {
			logOnce("SpatialMonitor", "updateSoundEffects: occlusion inactive (:45–47)");
			return;
		}
		this.housekeeping(); // :49
		for (const handle of this.monitoredHandles) this.evaluateOcclusion(handle); // :51–53
	}

	/** UpdateSoundForHandle (cpp:56–65). */
	updateSoundForHandle(playbackHandle) {
		for (const handle of this.monitoredHandles) {
			if (handle.source && handle.source === playbackHandle?.getSourceHandle?.()) {
				// cpp:60 — *sharedHandle == *playbackHandle->GetSourceHandle()
				this.evaluateOcclusion(handle); // :61
				break; // :62
			}
		}
	}

	/** EvaluateOcclusion (cpp:67–92). */
	evaluateOcclusion(handle) {
		const control = getGameControl();
		if (this.#expired(handle) || !control) return; // SpatialMonitor.cpp:69–71 — quickload

		const game = this.services.game?.() ?? null; // DI (cpp:73)
		const viewport = control.viewport; // cpp:74 Viewport()
		const source = handle.source;
		const mapName = game?.currentArea ?? ""; // cpp:76 game->CurrentArea

		if (handle.map && mapName !== handle.map) {
			source.setOccluded?.(true); // cpp:78–81 — other area
			return;
		}

		// Off screen: always occluded (cpp:83–88)
		const position = source.getPosition?.();
		if (!viewport?.pointInside?.(position)) {
			source.setOccluded?.(true);
			return;
		}

		const map = game?.getMap?.(mapName, false); // cpp:90
		source.setOccluded?.(!(map?.isVisible?.(position) ?? false)); // cpp:91
	}

	/** Housekeeping (cpp:94–103) — drop expired weak refs. */
	housekeeping() {
		this.monitoredHandles = this.monitoredHandles.filter((handle) => !this.#expired(handle));
	}

	/** weak_ptr::expired substitute (deviation, see header). */
	#expired(handle) {
		return !handle.source || handle.source.hasFinishedPlaying?.() === true;
	}
}
