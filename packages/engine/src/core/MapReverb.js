// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/MapReverb.cpp core/MapReverb.h
// Purpose: MapReverb implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/MapReverb.h + MapReverb.cpp (round 398,
// wave 8). Map::MapReverb loads an area's EAX reverb profile: the reverb.2da
// row selects a preset by name and overrides the decay time; reverbs.2da maps
// an area resref to a profile index. The EFX_REVERB_* presets are the standard
// EAX 2.0 parameter sets.
//
// Deviations: gamedata.LoadTable is injected; the nested Map::MapReverb becomes
// a standalone class; the macro preset tables become numeric arrays. The echo itself
// is computed next to the audio driver (plugins/SDLAudio/EchoBus.js, ECHO-1).

import { AREA_TYPE } from "./../plugins/AREImporter/AREFormat.js";

// EFX profile constants (MapReverb.h:8–13).
export const EFX_MAX_REVERB_PROFILE_INDEX = 19;
export const EFX_PROFILE_REVERB_INVALID = 0xff;
export const EFX_PROFILE_DEFAULT = 1;
export const EFX_PROFILE_OUTSIDE = 4;
export const EFX_PROFILE_DUNGEON = 5;

// ReverbData field order (MapReverb.h:14–42).
const FIELDS = [
	"flDensity",
	"flDiffusion",
	"flGain",
	"flGainHF",
	"flGainLF",
	"flDecayTime",
	"flDecayHFRatio",
	"flDecayLFRatio",
	"flReflectionsGain",
	"flReflectionsDelay",
	"flReflectionsPan1",
	"flReflectionsPan2",
	"flReflectionsPan3",
	"flLateReverbGain",
	"flLateReverbDelay",
	"flLateReverbPan1",
	"flLateReverbPan2",
	"flLateReverbPan3",
	"flEchoTime",
	"flEchoDepth",
	"flModulationTime",
	"flModulationDepth",
	"flAirAbsorptionGainHF",
	"flHFReference",
	"flLFReference",
	"flRoomRolloffFactor",
	"iDecayHFLimit",
];

// EFX_REVERB_* presets (MapReverb.h:53–156), in FIELDS order.
export const EFX_REVERB = Object.freeze({
	GENERIC: [
		1.0, 1.0, 0.316, 0.891, 1.0, 1.49, 0.83, 1.0, 0.05, 0.007, 0, 0, 0, 1.259, 0.011, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	PADDEDCELL: [
		0.171, 1.0, 0.316, 0.001, 1.0, 0.17, 0.1, 1.0, 0.25, 0.001, 0, 0, 0, 1.269, 0.002, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	ROOM: [
		0.429, 1.0, 0.316, 0.593, 1.0, 0.4, 0.83, 1.0, 0.15, 0.002, 0, 0, 0, 1.063, 0.003, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	BATHROOM: [
		0.171, 1.0, 0.316, 0.251, 1.0, 1.49, 0.54, 1.0, 0.653, 0.007, 0, 0, 0, 3.273, 0.011, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	LIVINGROOM: [
		0.977, 1.0, 0.316, 0.001, 1.0, 0.5, 0.1, 1.0, 0.205, 0.003, 0, 0, 0, 0.281, 0.004, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	STONEROOM: [
		1.0, 1.0, 0.316, 0.708, 1.0, 2.31, 0.64, 1.0, 0.441, 0.012, 0, 0, 0, 1.1, 0.017, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	AUDITORIUM: [
		1.0, 1.0, 0.316, 0.578, 1.0, 4.32, 0.59, 1.0, 0.403, 0.02, 0, 0, 0, 0.717, 0.03, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	CONCERTHALL: [
		1.0, 1.0, 0.316, 0.562, 1.0, 3.92, 0.7, 1.0, 0.243, 0.02, 0, 0, 0, 0.998, 0.029, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	CAVE: [
		1.0, 1.0, 0.316, 1.0, 1.0, 2.91, 1.3, 1.0, 0.5, 0.015, 0, 0, 0, 0.706, 0.022, 0, 0, 0, 0.25, 0,
		0.25, 0, 0.994, 5000, 250, 0, 0,
	],
	ARENA: [
		1.0, 1.0, 0.316, 0.448, 1.0, 7.24, 0.33, 1.0, 0.261, 0.02, 0, 0, 0, 1.019, 0.03, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	HANGAR: [
		1.0, 1.0, 0.316, 0.316, 1.0, 10.05, 0.23, 1.0, 0.5, 0.02, 0, 0, 0, 1.256, 0.03, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	CARPETTEDHALLWAY: [
		0.429, 1.0, 0.316, 0.01, 1.0, 0.3, 0.1, 1.0, 0.121, 0.002, 0, 0, 0, 0.153, 0.03, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	HALLWAY: [
		0.364, 1.0, 0.316, 0.708, 1.0, 1.49, 0.59, 1.0, 0.246, 0.007, 0, 0, 0, 1.661, 0.011, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	STONECORRIDOR: [
		1.0, 1.0, 0.316, 0.761, 1.0, 2.7, 0.79, 1.0, 0.247, 0.013, 0, 0, 0, 1.576, 0.02, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	ALLEY: [
		1.0, 0.3, 0.316, 0.733, 1.0, 1.49, 0.86, 1.0, 0.25, 0.007, 0, 0, 0, 0.995, 0.011, 0, 0, 0,
		0.125, 0.95, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	FOREST: [
		1.0, 0.3, 0.316, 0.022, 1.0, 1.49, 0.54, 1.0, 0.052, 0.162, 0, 0, 0, 0.768, 0.088, 0, 0, 0,
		0.125, 1.0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	CITY: [
		1.0, 0.5, 0.316, 0.398, 1.0, 1.49, 0.67, 1.0, 0.073, 0.007, 0, 0, 0, 0.143, 0.011, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	MOUNTAINS: [
		1.0, 0.27, 0.316, 0.056, 1.0, 1.49, 0.21, 1.0, 0.041, 0.3, 0, 0, 0, 0.192, 0.1, 0, 0, 0, 0.25,
		1.0, 0.25, 0, 0.994, 5000, 250, 0, 0,
	],
	QUARRY: [
		1.0, 1.0, 0.316, 0.316, 1.0, 1.49, 0.83, 1.0, 0.0, 0.061, 0, 0, 0, 1.778, 0.025, 0, 0, 0, 0.125,
		0.7, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	PLAIN: [
		1.0, 0.21, 0.316, 0.1, 1.0, 1.49, 0.5, 1.0, 0.058, 0.179, 0, 0, 0, 0.109, 0.1, 0, 0, 0, 0.25,
		1.0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	PARKINGLOT: [
		1.0, 1.0, 0.316, 1.0, 1.0, 1.65, 1.5, 1.0, 0.208, 0.008, 0, 0, 0, 0.265, 0.012, 0, 0, 0, 0.25,
		0, 0.25, 0, 0.994, 5000, 250, 0, 0,
	],
	SEWERPIPE: [
		0.307, 0.8, 0.316, 0.316, 1.0, 2.81, 0.14, 1.0, 1.639, 0.014, 0, 0, 0, 3.247, 0.021, 0, 0, 0,
		0.25, 0, 0.25, 0, 0.994, 5000, 250, 0, 1,
	],
	UNDERWATER: [
		0.364, 1.0, 0.316, 0.01, 1.0, 1.49, 0.1, 1.0, 0.596, 0.007, 0, 0, 0, 7.079, 0.011, 0, 0, 0,
		0.25, 0, 1.18, 0.348, 0.994, 5000, 250, 0, 1,
	],
	DRUGGED: [
		0.429, 0.5, 0.316, 1.0, 1.0, 8.39, 1.39, 1.0, 0.876, 0.002, 0, 0, 0, 3.108, 0.03, 0, 0, 0, 0.25,
		0, 0.25, 1.0, 0.994, 5000, 250, 0, 0,
	],
	DIZZY: [
		0.364, 0.6, 0.316, 0.631, 1.0, 17.23, 0.56, 1.0, 0.139, 0.02, 0, 0, 0, 0.494, 0.03, 0, 0, 0,
		0.25, 1.0, 0.81, 0.31, 0.994, 5000, 250, 0, 0,
	],
	PSYCHOTIC: [
		0.063, 0.5, 0.316, 0.84, 1.0, 7.56, 0.91, 1.0, 0.486, 0.02, 0, 0, 0, 2.438, 0.03, 0, 0, 0, 0.25,
		0, 4.0, 1.0, 0.994, 5000, 250, 0, 0,
	],
});

/**
 * Port addition (ECHO-1): the loudest echo against the sound itself. The game's own values are 0.08
 * for halls of stone (sndenvrn.2da) and 0.10 to 0.15 for rooms and dungeons; the 1.00 that
 * reverb.2da has for caves and crypts would drown the sounds.
 */
const LOUDEST_ECHO = 0.15;

/** MapReverbProperties from a preset array (MapReverb.h:13–48). */
function makeProperties(preset, disabled) {
	const reverbData = {};
	for (let i = 0; i < FIELDS.length; i++) reverbData[FIELDS[i]] = preset[i];
	return { reverbData, reverbDisabled: disabled, level: 0 };
}

/** Map::MapReverb (MapReverb.cpp:12–101). */
export class MapReverb {
	constructor(env, reverbID, options = {}) {
		this.loadTable = options.loadTable ?? (() => null);
		const reverbs = this.loadTable("reverb");
		this.properties = makeProperties(EFX_REVERB.GENERIC, true); // :13
		let reverbProfile = EFX_PROFILE_REVERB_INVALID;
		if (reverbID === 0) {
			this.properties.reverbDisabled = true; // :17
		} else if (reverbs) {
			reverbProfile = this.loadProperties(reverbs, reverbID);
			if (reverbProfile === EFX_PROFILE_REVERB_INVALID) {
				// :22–28 — fallback by area type.
				if (env & (AREA_TYPE.OUTDOOR | AREA_TYPE.CITY | AREA_TYPE.FOREST)) {
					this.loadProperties(reverbs, EFX_PROFILE_OUTSIDE);
				} else if (env & AREA_TYPE.DUNGEON) {
					this.loadProperties(reverbs, EFX_PROFILE_DUNGEON);
				} else {
					this.loadProperties(reverbs, EFX_PROFILE_DEFAULT);
				}
			}
		}
	}

	/** loadProperties (MapReverb.cpp:37–74). */
	loadProperties(reverbs, reverbIdx) {
		if (reverbIdx > reverbs.getRowCount()) return EFX_PROFILE_REVERB_INVALID;
		const efxProfileName = reverbs.queryField(reverbIdx, 0);
		// :44–60 — limited to the names seemingly used.
		if (efxProfileName === "ARENA") this.properties = makeProperties(EFX_REVERB.ARENA, false);
		else if (efxProfileName === "AUDITORIUM")
			this.properties = makeProperties(EFX_REVERB.AUDITORIUM, false);
		else if (efxProfileName === "CITY") this.properties = makeProperties(EFX_REVERB.CITY, false);
		else if (efxProfileName === "FOREST")
			this.properties = makeProperties(EFX_REVERB.FOREST, false);
		else if (efxProfileName === "ROOM") this.properties = makeProperties(EFX_REVERB.ROOM, false);
		// Port deviation (rule 25; ECHO-1): upstream leaves this one out, so stone rooms were silent
		else if (efxProfileName === "STONEROOM")
			this.properties = makeProperties(EFX_REVERB.STONEROOM, false);

		// MapReverb.cpp:62–65 — strtof returns 0.0 on garbage, and 0.0 is a
		// valid in-range value that upstream DOES set.
		const parsed = Number.parseFloat(reverbs.queryField(reverbIdx, 2));
		const decay = Number.isNaN(parsed) ? 0 : parsed;
		if (decay >= 0.0 && decay <= 20.0) this.properties.reverbData.flDecayTime = decay;
		// Port addition (ECHO-1): "TODO: deal with DAMPING, REVERB_LEVEL, VOLUME" (MapReverb.cpp:74).
		// The damping is the share of the decay time that high tones have: the game's own numbers in
		// sndenvrn.2da are the EAX ones of each environment. The other two multiply to a level.
		const [volume, damping, level] = [1, 3, 4].map((column) =>
			Number.parseFloat(reverbs.queryField(reverbIdx, column)),
		);
		if (damping > 0) this.properties.reverbData.flDecayHFRatio = damping;
		this.properties.level = Math.min(volume * level || 0, LOUDEST_ECHO);
		return reverbIdx;
	}

	/** obtainProfile (MapReverb.cpp:76–100) — area resref → profile index. */
	static obtainProfile(mapref, loadTable) {
		const reverbMapping = loadTable("reverbs", true);
		if (!reverbMapping) return EFX_PROFILE_REVERB_INVALID;
		const rows = reverbMapping.getRowCount();
		let configValue = 0;
		for (let i = 0; i < rows; i++) {
			const mapName = reverbMapping.getRowName(i);
			// MapReverb.cpp:86–91 — ResRef == is case-insensitive
			if (mapName.toLowerCase() === String(mapref).toLowerCase()) {
				const profile = reverbMapping.queryFieldUnsigned(i, 0, 8);
				if (profile < EFX_MAX_REVERB_PROFILE_INDEX) configValue = profile;
				break;
			}
		}
		return configValue;
	}
}
