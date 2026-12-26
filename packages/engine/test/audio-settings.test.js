// AudioSettings port pins — core/Audio/AudioSettings.cpp:11–234.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { AudioSettings, getChannelByName, SFXChannel } from "../src/index.js";

function settingsWith(vars, size = { width: 800, height: 600 }) {
	const s = new AudioSettings({ dictionary: vars });
	s.setScreenSize(size);
	return s;
}

test("channel names map to the enum; unknown returns count (:39–47)", () => {
	assert.equal(getChannelByName("AREA_AMB"), SFXChannel.MAIN_AMBIENT);
	assert.equal(getChannelByName("CHARACT4"), SFXChannel.CHAR4);
	assert.equal(getChannelByName("WALKINGM"), SFXChannel.WALK_MONSTER);
	assert.equal(getChannelByName("NOPE"), SFXChannel.COUNT);
});

test("UpdateChannel clamps 0..100 and refuses unknown rows (:54–65)", () => {
	const s = settingsWith(new Map());
	s.updateChannel("ACTIONS", 150);
	assert.equal(s.getVolumeByChannel(SFXChannel.ACTIONS), 100); // :63
	s.updateChannel("GUI", -5);
	assert.equal(s.getVolumeByChannel(SFXChannel.GUI), 0);
	s.updateChannel("BOGUS", 50); // refused (:58–60, logged DEBUG)
	assert.equal(s.getVolumeByChannel(SFXChannel.COUNT), 100, "count → 100 (:78–79)");
});

test("channel heights: only Actions sits off the ground (:67–74)", () => {
	const s = settingsWith(new Map());
	assert.equal(s.getChannelHeight(SFXChannel.ACTIONS), 100);
	assert.equal(s.getChannelHeight(SFXChannel.DIALOG), 0);
});

test("dictionary settings drive presets (:85–103)", () => {
	const vars = new Map([
		["Volume Voices", 80],
		["Environmental Audio", 1],
	]);
	const s = settingsWith(vars);
	s.updateChannel("CHARACT0", 50);
	const env = s.configPresetEnvVoice(SFXChannel.CHAR0);
	assert.equal(env.channelVolume, 50, ":214");
	assert.equal(env.masterVolume, 80, ":215");
	assert.equal(env.efx, true, ":213");
	assert.equal(env.spatial, false);

	const sp = s.configPresetSpatialVoice(SFXChannel.DIALOG, { x: 100, y: 200 });
	assert.equal(sp.spatial, true, ":227");
	assert.equal(sp.muteDistance, 600, "min(w,h) (:223,228)");
	assert.equal(sp.position.x, 100);
	assert.equal(sp.position.y, 200);
	assert.equal(sp.position.z, 0, ":229 height");

	const amb = s.configPresetPointAmbient(30, { x: 40, y: 50 }, 120, false);
	// :157 — gain floors at 45; channel AMBIENTN volume 0 ⇒ channelVolume 0
	assert.equal(amb.channelVolume, 0);
	s.updateChannel("AMBIENTN", 80);
	const amb2 = s.configPresetPointAmbient(30, { x: 40, y: 50 }, 120, false);
	assert.equal(amb2.channelVolume, Math.trunc((45 * 80) / 100) * 2, ":157");
	assert.equal(amb2.loop, false);
	assert.equal(amb2.muteDistance, 120, ":160");

	const walk = s.configPresetByChannel(SFXChannel.WALK_CHAR, { x: 1, y: 2 });
	assert.equal(walk.muteDistance, Math.trunc((600 * 3) / 2), ":193–195");

	assert.equal(s.configPresetMusic().masterVolume, 100, "missing dict default (:87)");
	assert.equal(s.configPresetMainAmbient(60, true).channelVolume, 0, "AREA_AMB unset (:175)");
	s.updateChannel("AREA_AMB", 50);
	assert.equal(s.configPresetMainAmbient(60, true).channelVolume, 30);
	assert.equal(s.getMusicVolume(), 100);
	assert.equal(s.getAmbientVolume(), 100);
	assert.equal(s.useEnvironmentalAudio(), true);
});

test("directional preset aims by orientation (:132–147)", () => {
	const s = settingsWith(new Map());
	const cfg = s.configPresetDirectional(SFXChannel.CASTING, { x: 5, y: 6 }, Orient.S);
	assert.equal(cfg.directional, true); // :135
	assert.equal(cfg.cone, 120); // :136
	// orientation 0 (south): rot = -90° ⇒ direction (0, -1) on the math plane
	assert.ok(Math.abs(cfg.direction[0]) < 1e-6, "cos(-90°) ~ 0");
	assert.equal(cfg.direction[1], -1);
	const w = s.configPresetDirectional(SFXChannel.CASTING, { x: 5, y: 6 }, Orient.W);
	// 4/16 turns = 90° ⇒ rot = -180° ⇒ (-1, 0)
	assert.equal(Math.round(w.direction[0]), -1);
	assert.equal(Math.abs(Math.round(w.direction[1])), 0, "sin(-π) is -0 in JS (:143)");
});
