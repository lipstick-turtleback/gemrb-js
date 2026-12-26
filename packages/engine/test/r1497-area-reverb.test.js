// SPDX-License-Identifier: GPL-2.0-or-later
// The area on the screen hands its EFX reverb profile to the audio driver. Upstream does so where
// an area loads (Game.cpp:899), the port where the area changes (ECHO-1). It once read a
// `services.audioDrv` object that nothing ever supplied, so the profile never
// reached the mixer; the driver now comes from Interface's canonical store.
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { setAudioDriver } from "../src/core/Interface.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

async function booted() {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	return bootEngine({ filesystem, logger: quiet });
}

/** The Map surface Game::LoadMap touches besides the reverb read. */
function stubMap(properties, ref = "AR9999") {
	return {
		getScriptRef: () => ref,
		getReverbProperties: () => properties,
		addActor() {},
		initActors() {},
		updateFog() {},
		loadIniSpawn() {},
		getCurrentArea() {
			return this;
		},
		changeMap() {},
		setupAmbients() {},
	};
}

test("entering an area passes its reverb profile to the audio driver, also when it was in memory", async (t) => {
	const eng = await booted();
	const properties = { type: 5, enabled: true }; // EFX_REVERB_CAVE
	const seen = [];
	const previousDriver = eng.getAudioDriver?.() ?? null;
	t.after(() => setAudioDriver(previousDriver));
	setAudioDriver({ setReverbProperties: (p) => seen.push(p) });
	const loadMapResource = eng.game.services.loadMapResource;
	t.after(() => {
		eng.game.services.loadMapResource = loadMapResource;
	});
	eng.game.services.loadMapResource = () => stubMap(properties);
	assert.notEqual(eng.game.loadMap("AR9999", false), -1, "the map loaded");
	assert.deepEqual(seen, [], "an area nobody stands in does not change the echo");
	eng.game.getMap("AR9999", true);
	eng.game.getMap("AR9999", true);
	assert.deepEqual(seen, [properties, properties], "ECHO-1: with each change of area");
});

test("the old phantom services.audioDrv object is not the path any more", async (t) => {
	const eng = await booted();
	const decoy = [];
	const canonical = [];
	const properties = { type: 3, enabled: false };
	const previousDriver = eng.getAudioDriver?.() ?? null;
	const loadMapResource = eng.game.services.loadMapResource;
	t.after(() => {
		setAudioDriver(previousDriver);
		eng.game.services.loadMapResource = loadMapResource;
	});
	// A `services.audioDrv` recorder — what the pre-r1497 code read.
	eng.game.services.audioDrv = { setReverbProperties: (p) => decoy.push(p) };
	setAudioDriver({ setReverbProperties: (p) => canonical.push(p) });
	eng.game.services.loadMapResource = () => stubMap(properties, "AR9998");
	eng.game.getMap("AR9998", true);
	assert.deepEqual(canonical, [properties], "the Interface store is the driver");
	assert.deepEqual(decoy, [], "the phantom seam is dead");
});

test("a headless boot has no audio driver and entering an area stays quiet", async (t) => {
	const eng = await booted();
	const loadMapResource = eng.game.services.loadMapResource;
	t.after(() => {
		eng.game.services.loadMapResource = loadMapResource;
	});
	setAudioDriver(null);
	eng.game.services.loadMapResource = () => stubMap({ type: 0, enabled: true }, "AR9997");
	assert.ok(eng.game.getMap("AR9997", true));
});
