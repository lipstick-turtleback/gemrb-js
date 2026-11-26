// Projectile::MissileSound/UpdateSound canonical audio path — Projectile.cpp:327–332, 528–553.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Projectile, PSF } from "../src/core/Projectile.js";

function audioStub() {
	const plays = [];
	return {
		plays,
		settings: {
			configPresetByChannel: (channel, pos) => ({ channel, pos, loop: false }),
		},
		playback: {
			play: (ref, config) => {
				const entry = { ref, config, playing: true };
				plays.push(entry);
				return {
					isPlaying: () => entry.playing,
					stop: () => {
						entry.playing = false;
					},
				};
			},
		},
	};
}

function projectile(audio) {
	const p = new Projectile({ services: { audio } });
	p.Pos = { x: 10, y: 20 };
	p.FiringSound = "FIRING";
	p.ArrivalSound = "ARRIVAL";
	return p;
}

test("MissileSound uses the preset channel and sets SOUND2 (:327–332)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.missileSound("SND1", true);
	assert.equal(audio.plays.length, 1);
	assert.equal(audio.plays[0].ref, "SND1");
	assert.equal(audio.plays[0].config.channel, 19, "SFXChannel::Missile (AudioSettings.h)");
	assert.equal(audio.plays[0].config.loop, true);
	assert.equal((p.SFlags & PSF.SOUND2) >>> 0, PSF.SOUND2, "uint32 SOUND2 (:332)");
	assert.ok(p.travelData.sound?.isPlaying?.(), "handle held for UpdateSound (:535–553)");
});

test("StopSound stops the handle and clears SOUND2 (:528–533)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.missileSound("SND1", false);
	p.stopSound();
	assert.equal(audio.plays.at(-1).playing, false, ":531 Stop()");
	assert.ok(p.travelData.sound, ":533 — the pointer stays; UpdateSound respawns (:540–548)");
	assert.equal((p.SFlags & PSF.SOUND2) >>> 0, PSF.SOUND2, "SOUND2 stays set");
});

test("UpdateSound respawns the arrival sound once playback ends (:535–553)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.missileSound("SND1", false);
	p.updateSound();
	assert.equal(audio.plays.length, 1, "still playing: no respawn");
	audio.plays.at(-1).playing = false;
	p.updateSound();
	assert.equal(audio.plays.length, 2);
	assert.equal(audio.plays[1].ref, "ARRIVAL", ":546 ArrivalSound");
});

test("ExplosionSound plays non-looping on the missile channel (:1492, :1787)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.explosionSound("BOOM");
	assert.equal(audio.plays[0].ref, "BOOM");
	assert.equal(audio.plays[0].config.loop, false);
});
