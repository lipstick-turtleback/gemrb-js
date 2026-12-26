// Interface::InitVideo (Interface.cpp:1083–1092) and InitAudio (:1095–1149):
// driver selection, throw-on-missing/failed-init, music list dispatch on
// HAS_SONGLIST, and the audio member construction.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import {
	getAudioDrv,
	getAudioSpatialMonitor,
	getMusicLoop,
	getMusicMgr,
	getVideoDriver,
	initAudio,
	initAudioDriver,
	initAudioMusicList,
	initVideo,
	setAudioSettings,
	setGameFeatures,
} from "../src/core/Interface.js";
import { setVideoDriver, Video } from "../src/core/Video/Video.js";

test("InitVideo throws without a driver (:1087–1089)", () => {
	setVideoDriver(null);
	assert.throws(
		() => initVideo({ config: { VideoDriverName: "none" }, getDriver: () => null }),
		/No Video Driver Available/,
	);
});

test("InitVideo keeps a driver that initializes (:1090–1092)", () => {
	const driver = { init: () => 0 };
	initVideo({ config: { VideoDriverName: "opengl" }, getDriver: () => driver });
	assert.equal(getVideoDriver(), driver);
	setVideoDriver(null);
});

test("InitVideo rejects missing or failed driver initialization", () => {
	for (const driver of [
		{},
		{ init: () => undefined },
		new Video(),
		new Video({ init: () => -1 }),
	]) {
		assert.throws(
			() => initVideo({ config: { VideoDriverName: "test" }, getDriver: () => driver }),
			/Cannot Initialize Video Driver/,
		);
	}
});

test("InitAudio throws on a missing sound driver (:1101–1106)", () => {
	assert.throws(
		() => initAudio({ config: {}, getAudioDriverImpl: () => null }),
		/Failed to load sound driver/,
	);
	assert.throws(
		() => initAudio({ config: {}, getAudioDriverImpl: () => ({ init: () => false }) }),
		/Failed to initialize sound driver/,
	);
});

test("music list dispatch follows HAS_SONGLIST (:1110–1122)", () => {
	const tables = [];
	setGameFeatures([GFFlags.HAS_SONGLIST]);
	initAudio({
		config: {},
		getAudioDriverImpl: () => ({ init: () => true }),
		makeMusicMgr: () => ({ name: "music" }),
		loadTable: (name) => {
			tables.push(name);
			return null;
		},
	});
	assert.deepEqual(tables, ["songlist", "sndchann"]); // music (:1115) then the SFX channel table (:1137)
	assert.equal(getMusicMgr().name, "music");

	tables.length = 0;
	setGameFeatures([]);
	initAudio({
		config: {},
		getAudioDriverImpl: () => ({ init: () => true }),
		makeMusicMgr: () => ({}),
		loadTable: (name) => {
			tables.push(name);
			return null;
		},
	});
	assert.deepEqual(tables, ["music", "sndchann"]); // bg1/pst override table (:1118)
});

test("audio members are constructed (:1144–1148)", () => {
	const settings = {
		sizes: null,
		setScreenSize(s) {
			this.sizes = s;
		},
	};
	setAudioSettings(settings);
	initAudio({
		config: { Width: 800, Height: 600 },
		getAudioDriverImpl: () => ({ init: () => true }),
		makeMusicMgr: () => ({}),
		loadTable: () => null,
		makeAmbientManager: () => ({ kind: "ambient" }),
		makeAudioPlayback: () => ({ kind: "playback" }),
		makeSpatialMonitor: () => ({ kind: "spatial" }),
		makeMusicLoop: () => ({ kind: "loop" }),
	});
	assert.deepEqual(settings.sizes, { width: 800, height: 600 }); // :1142
	assert.equal(getAudioSpatialMonitor().kind, "spatial");
	assert.equal(getMusicLoop().kind, "loop");
	setAudioSettings(null);
});

test("the split InitAudio steps are the live law: boot runs them, not a hand-rolled copy", () => {
	// r1736 (wave-13 S1-15): InitVideo/InitAudio were dead code while boot hand-rolled a
	// weaker version. The driver/music-list steps are now shared, and boot must call them.
	const src = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	for (const call of [
		"initVideo({ config, getDriver: () => video })",
		"initAudioDriver({",
		"initAudioMusicList({",
	]) {
		assert.ok(src.includes(call), `boot.js must run the ported law: ${call}`);
	}
	assert.ok(
		!/readMusicTable\(\s*hf\(GFFlags/.test(src),
		"boot must not hand-roll the music-list read",
	);
	// the driver step publishes the Interface AudioDriver and returns it (:1097–1106)
	const driver = { init: () => true };
	assert.equal(initAudioDriver({ config: {}, getAudioDriverImpl: () => driver }), driver);
	assert.equal(getAudioDrv(), driver);
	assert.throws(
		() => initAudioDriver({ config: {}, getAudioDriverImpl: () => ({ init: () => false }) }),
		/Failed to initialize sound driver/,
	);
	// the music-list step dispatches on HAS_SONGLIST (:1114–1122), through the seam
	const reads = [];
	const table = {
		loadTable: (ref) => {
			reads.push(ref);
			return null;
		},
	};
	setGameFeatures(new Set());
	initAudioMusicList({ ...table, hasFeature: () => false });
	assert.deepEqual(reads, ["music"], "no songlist feature reads the music table col 0");
	reads.length = 0;
	initAudioMusicList({ ...table, hasFeature: (flag) => flag === GFFlags.HAS_SONGLIST });
	assert.deepEqual(reads, ["songlist"]);
});
