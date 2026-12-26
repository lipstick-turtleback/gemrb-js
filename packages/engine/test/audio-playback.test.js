// AudioPlayback port pins — core/Audio/Playback.cpp:61–220.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AudioPreset, AudioSettings } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { AudioPlayback } from "../src/core/Audio/Playback.js";
import { setAudioDriver, setAudioSettings } from "../src/core/Interface.js";

function fakeDriver() {
	const sources = [];
	const loads = [];
	return {
		sources,
		loads,
		loadSound(sound, config) {
			loads.push({ ref: sound.name, config });
			return {
				bytes: sound.bytes,
				length: sound.getLengthMs(),
				name: sound.name,
				disposable: () => false,
			};
		},
		createPlaybackSource(config, persistent = false) {
			const src = {
				persistent,
				config,
				enqueued: [],
				stopped: false,
				finished: false,
				enqueue(handle) {
					src.enqueued.push(handle);
				},
				reconfigure(next) {
					src.config = { ...src.config, ...next };
				},
				stop() {
					src.stopped = true;
				},
				stopLooping() {},
				setPosition() {},
				hasFinishedPlaying() {
					return src.finished;
				},
			};
			sources.push(src);
			return src;
		},
	};
}

function playbackWith(driver, vars = new Map()) {
	const settings = new AudioSettings({ dictionary: vars });
	setAudioSettings(settings);
	setAudioDriver(driver);
	const sounds = new Map([
		["sw01", { bytes: new Uint8Array([1]), getLengthMs: () => 300, name: "sw01" }],
		["sw02", { bytes: new Uint8Array([2]), getLengthMs: () => 120, name: "sw02" }],
	]);
	let reads = 0;
	const pb = new AudioPlayback(["sw01", ""], {
		loadSoundResource: (ref) => {
			reads++;
			return sounds.get(ref) ?? null;
		},
		currentAreaName: () => "AR0601",
	});
	return { pb, driver, reads: () => reads };
}

test("Play loads once, caches, and enqueues; finished sources are housekept (:94–122)", () => {
	const { pb, driver, reads } = playbackWith(fakeDriver());
	const h1 = pb.play("sw01", undefined);
	assert.ok(h1, "handle created");
	assert.equal(h1.getLengthMs(), 300, ":115 cacheEntry.length");
	assert.equal(driver.loads.length, 1); // :201 first load
	assert.equal(reads(), 1); // :195 gamedata load

	const h2 = pb.play("sw01", undefined);
	assert.equal(driver.loads.length, 1, "buffer cache hit (:190–192)");
	assert.equal(reads(), 1, "no second gamedata read");

	driver.sources[0].finished = true;
	pb.play("sw02", undefined); // housekeeping (:96) drops the finished source
	// s0 finished → dropped; s1 (second sw01 play) and s2 remain live.
	assert.equal(pb.activeSources.size, 2, ":214–215 finished source removed");
	assert.ok(!pb.activeSources.has(driver.sources[0]));

	assert.equal(pb.play("", undefined), null, ":98 empty resource refused");
	assert.equal(pb.play("nope", undefined), null, ":195 missing resource refused");
});

test("spatial config registers the handle with the monitor (:116–119)", () => {
	const driver = fakeDriver();
	const monitor = {
		seen: [],
		addHandleToMonitor(handle, area) {
			monitor.seen.push([handle, area]);
		},
	};
	const { pb } = playbackWith(driver);
	pb.services.spatialMonitor = monitor;
	const settings = new AudioSettings({ dictionary: new Map() });
	settings.setScreenSize({ width: 640, height: 480 });
	const cfg = settings.configPresetByChannel(2, { x: 10, y: 20 });
	pb.play("sw01", cfg);
	assert.equal(monitor.seen.length, 1, "spatial handle monitored (:118)");
	assert.equal(monitor.seen[0][1], "AR0601", "core->GetGame()->CurrentArea DI seam");
	// non-spatial default config does not monitor
	pb.play("sw02", undefined);
	assert.equal(monitor.seen.length, 1);
});

test("preset dispatch maps to the AudioSettings presets (:61–92)", () => {
	const { pb, driver } = playbackWith(fakeDriver(), new Map([["Volume Voices", 70]]));
	pb.playPreset("sw01", AudioPreset.DIALOG, 6);
	assert.equal(driver.sources[0].config.masterVolume, 70, "ConfigPresetDialog (:126)");
	assert.equal(driver.sources[0].config.spatial, false, ":122 not spatial");

	pb.playAt("sw02", AudioPreset.SPATIAL_VOICE, 6, { x: 5, y: 5 });
	assert.equal(driver.sources[1].config.spatial, true, ":85 SpatialVoice");
	pb.playAt("sw02", AudioPreset.SPATIAL, 2, { x: 5, y: 5 });
	assert.equal(
		driver.sources[2].config.masterVolume,
		100,
		"ConfigPresetByChannel → Volume SFX (:191)",
	);

	pb.playDirectional("sw02", 4, { x: 1, y: 2 }, 0);
	assert.equal(driver.sources[3].config.directional, true, ":91→:135");
});

test("PlayDefaultSound uses defsound and refuses bad indices (:124–152)", () => {
	const { pb, driver } = playbackWith(fakeDriver());
	const h = pb.playDefaultSound(0); // defsound[0] = "sw01"
	assert.ok(h);
	assert.equal(driver.loads[0].ref, "sw01");
	// :204 masterVolume = channel volume; the channel array starts all-zero
	// until ReadSoundChannelsTable fills it (:74 ctor, cpp:81).
	assert.equal(driver.loads[0].config.masterVolume, 0);
	assert.equal(pb.playDefaultSound(1), null, "empty '*' ref refused (:98)");
	assert.equal(pb.playDefaultSound(9), null, ":133 index beyond the table");
});

test("PlaySpeech keeps one persistent source, honours interrupt (:154–186)", () => {
	const { pb, driver } = playbackWith(fakeDriver());
	const cfg = { masterVolume: 80, channelVolume: 50 };
	assert.equal(pb.playSpeech("sw01", cfg, false), 300, ":177 length");
	assert.equal(driver.sources.length, 1);
	assert.equal(driver.sources[0].persistent, true, ":159 persistent");
	assert.equal(pb.playSpeech("sw02", cfg, true), 120);
	assert.equal(driver.sources.length, 1, "same speech source reused (:158–160)");
	assert.equal(driver.sources[0].stopped, true, ":171 interrupt stop");
	pb.stopSpeech(); // :180–186
	assert.equal(driver.sources[0].stopped, true);
});

test("Housekeeping walks the LIVE source set, not a snapshot (Playback.cpp:213–219)", () => {
	// Upstream walks `activeSources` and erases from it as it goes. Walking a copy would still
	// drop the finished sources, but silently miss one added during the sweep — and it allocated
	// an array on every play cycle (wave-14 S2-12).
	const { pb, driver } = playbackWith(fakeDriver());
	pb.play("sw01", undefined); // one real source so the set starts non-empty
	const set = pb.activeSources;
	const later = { hasFinishedPlaying: () => true };
	const first = {
		hasFinishedPlaying: () => {
			set.delete(first);
			set.add(later); // appears while the sweep is running
			return true;
		},
	};
	set.add(first);
	pb.housekeeping();
	assert.equal(set.has(first), false, "the finished source is erased");
	assert.equal(set.has(later), false, "the live walk reaches the source added mid-sweep");
	assert.equal(set.size, driver.sources.length, "the real source survives");
});
