// Batch 22 MapReverb (round 398): the area EAX reverb profile loader. Pins the
// EFX preset data, the reverbID=0 disable, name->preset selection + decay
// override, the area-type fallback, and obtainProfile (resref -> profile id).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { EFX_PROFILE_REVERB_INVALID, EFX_REVERB, MapReverb, Table } from "../src/index.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

// reverb.2da: row-name col, then data col0 = profile name, col2 = decay override.
const reverbTable = new Table(
	"2DA V1.0\n*\nROWNAME NAME UNUSED DECAY\nr0 GENERIC x 1.0\nr1 ROOM x 2.5\nr2 CITY x 1.0\nr3 ALLEY x 1.0\nr4 FOREST x 1.0\nr5 ROOM x 1.0",
);
const loadTable = (name) => (name === "reverb" ? reverbTable : null);

test("EFX preset data (MapReverb.h:53–156)", () => {
	assert.equal(EFX_REVERB.GENERIC.flDecayTime ?? EFX_REVERB.GENERIC[5], 1.49);
	assert.equal(EFX_REVERB.ARENA[5], 7.24);
	assert.equal(EFX_REVERB.GENERIC[0], 1.0, "flDensity");
	assert.equal(EFX_REVERB.CAVE[26], 0, "iDecayHFLimit");
});

test("reverbID 0 disables reverb (MapReverb.cpp:16–17)", () => {
	const r = new MapReverb(AREA_TYPE.DUNGEON, 0, { loadTable });
	assert.equal(r.properties.reverbDisabled, true);
});

test("loadProperties selects preset by name + decay override (MapReverb.cpp:37–74)", () => {
	const r = new MapReverb(AREA_TYPE.DUNGEON, 1, { loadTable }); // row 1 = ROOM, decay 2.5
	assert.equal(r.properties.reverbDisabled, false);
	assert.equal(r.properties.reverbData.flDensity, 0.429, "ROOM preset");
	assert.equal(r.properties.reverbData.flDecayTime, 2.5, "decay override");
});

test("invalid profile falls back by area type (MapReverb.cpp:21–28)", () => {
	// reverbID 99 > rowCount → fallback; OUTDOOR → EFX_PROFILE_OUTSIDE (row 4 = FOREST).
	const r = new MapReverb(AREA_TYPE.OUTDOOR, 99, { loadTable });
	assert.equal(r.properties.reverbData.flDiffusion, 0.3, "FOREST preset via outside fallback");
});

test("loadProperties out of range returns EFX_PROFILE_REVERB_INVALID (MapReverb.cpp:45)", () => {
	const r = new MapReverb(AREA_TYPE.DUNGEON, 0, { loadTable });
	assert.equal(r.loadProperties(reverbTable, 999), EFX_PROFILE_REVERB_INVALID);
});

test("obtainProfile maps resref to profile index (MapReverb.cpp:76–100)", () => {
	const mapping = new Table("2DA V1.0\n*\nPROFILE\nAR0100 3\nAR0200 5\nAR0300 99");
	const lt = (name) => (name === "reverbs" ? mapping : null);
	assert.equal(MapReverb.obtainProfile("AR0100", lt), 3);
	assert.equal(MapReverb.obtainProfile("AR0200", lt), 5);
	assert.equal(MapReverb.obtainProfile("AR0300", lt), 0, "profile >= 19 rejected");
	assert.equal(MapReverb.obtainProfile("UNKNOWN", lt), 0);
	assert.equal(
		MapReverb.obtainProfile("AR0100", () => null),
		EFX_PROFILE_REVERB_INVALID,
	);
});
