// SpatialMonitor port pins — core/Audio/SpatialMonitor.cpp:16–103.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { PlaybackHandle } from "../src/core/Audio/Playback.js";
import { SpatialMonitor } from "../src/core/Audio/SpatialMonitor.js";
import { setGameControl } from "../src/core/Interface.js";

function source(opts = {}) {
	return {
		spatial: opts.spatial ?? true,
		position: opts.position ?? { x: 100, y: 100, z: 0 },
		occluded: null,
		finished: false,
		isSpatial() {
			return this.spatial;
		},
		getPosition() {
			return this.position;
		},
		setOccluded(v) {
			this.occluded = v;
		},
		hasFinishedPlaying() {
			return this.finished;
		},
	};
}

function gameStub(mapVisible = true) {
	return {
		currentArea: "AR0601",
		getMap() {
			return { isVisible: (p) => mapVisible && p.x >= 0 };
		},
	};
}

function monitorWith(active = true, game = gameStub()) {
	setGameControl({ viewport: new Region(0, 0, 640, 480) });
	const m = new SpatialMonitor({
		game: () => game,
	});
	// ctor reads getAudioDrv().HasOcclusionFeature (:16); driver store is per-test
	m.active = active;
	return m;
}

test("inactive monitor and non-spatial sources are never tracked (:27–33)", () => {
	const off = monitorWith(false);
	const s = source();
	off.addHandleToMonitor(new PlaybackHandle(s, 0, 0), "AR0601");
	assert.equal(off.monitoredHandles.length, 0, ":27–29 active=false");

	const m = monitorWith(true);
	m.addHandleToMonitor(new PlaybackHandle(source({ spatial: false }), 0, 0), "AR0601");
	assert.equal(m.monitoredHandles.length, 0, ":31–33 IsSpatial false");

	m.addHandleToMonitor(new PlaybackHandle(s, 0, 0), "AR0601");
	assert.equal(m.monitoredHandles.length, 1);
	assert.equal(s.occluded, false, ":40 initial evaluation, on-screen visible");
});

test("occlusion law: other area, off-screen, fog (:78–91)", () => {
	const m = monitorWith(true);
	const s = source();
	m.addHandleToMonitor(new PlaybackHandle(s, 0, 0), "AR0700"); // registered in another area
	assert.equal(s.occluded, true, ":78–81 area mismatch");

	const m2 = monitorWith(true);
	const s2 = source({ position: { x: 900, y: 10, z: 0 } }); // outside 640x480
	m2.addHandleToMonitor(new PlaybackHandle(s2, 0, 0), "AR0601");
	assert.equal(s2.occluded, true, ":85–88 off-screen");

	const m3 = monitorWith(true, gameStub(false)); // fog covers everything
	const s3 = source();
	m3.addHandleToMonitor(new PlaybackHandle(s3, 0, 0), "AR0601");
	assert.equal(s3.occluded, true, ":91 map->IsVisible false");
});

test("UpdateSoundEffects re-evaluates and housekeeping drops finished sources (:43–54, :94–103)", () => {
	const m = monitorWith(true);
	const s1 = source();
	const s2 = source({ position: { x: 900, y: 0, z: 0 } });
	m.addHandleToMonitor(new PlaybackHandle(s1, 0, 0), "AR0601");
	m.addHandleToMonitor(new PlaybackHandle(s2, 0, 0), "AR0601");
	s1.occluded = null;
	s1.position = { x: 900, y: 0, z: 0 };
	m.updateSoundEffects();
	assert.equal(s1.occluded, true, "moved off screen → occluded (:52→:86)");
	assert.equal(m.monitoredHandles.length, 2);

	s1.finished = true;
	m.updateSoundEffects();
	assert.equal(m.monitoredHandles.length, 1, ":97 expired weak ref dropped");
});

test("UpdateSoundForHandle touches only the matching source (:56–65)", () => {
	const m = monitorWith(true);
	const s1 = source({ position: { x: 900, y: 0, z: 0 } });
	const s2 = source({ position: { x: 900, y: 0, z: 0 } });
	m.addHandleToMonitor(new PlaybackHandle(s1, 0, 0), "AR0601"); // occluded now
	m.addHandleToMonitor(new PlaybackHandle(s2, 0, 0), "AR0601");
	s2.occluded = null;
	s1.position = { x: 50, y: 50, z: 0 }; // would become visible
	m.updateSoundForHandle(new PlaybackHandle(s2, 0, 0)); // :60 identity match on s2 only
	assert.equal(s2.occluded, true, ":61 re-evaluated");
	assert.equal(s1.occluded, true, "s1 untouched (break :62)");
});

test("quickload preserves occlusion until game control returns (SpatialMonitor.cpp:69)", () => {
	const m = monitorWith();
	const s = source();
	m.addHandleToMonitor(new PlaybackHandle(s, 0, 0), "AR0601");
	assert.equal(s.occluded, false);
	setGameControl(null);
	s.position.x = 900;
	m.updateSoundEffects();
	assert.equal(s.occluded, false);
	setGameControl({ viewport: new Region(0, 0, 640, 480) });
	m.updateSoundEffects();
	assert.equal(s.occluded, true);
});
