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

test("MissileSound uses the preset channel; firing leaves SOUND2 unset (:327–332)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.missileSound("SND1", true);
	assert.equal(audio.plays.length, 1);
	assert.equal(audio.plays[0].ref, "SND1");
	assert.equal(audio.plays[0].config.channel, 19, "SFXChannel::Missile (AudioSettings.h)");
	assert.equal(audio.plays[0].config.loop, true);
	assert.equal((p.SFlags & PSF.SOUND2) >>> 0, 0, "SOUND2 belongs to the arrival respawn (:547)");
	assert.ok(p.travelData.sound?.isPlaying?.(), "handle held for UpdateSound (:535–553)");
});

test("StopSound stops the handle but keeps the pointer (:528–533)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.missileSound("SND1", false);
	p.stopSound();
	assert.equal(audio.plays.at(-1).playing, false, ":531 Stop()");
	assert.ok(p.travelData.sound, ":533 — the pointer stays; UpdateSound respawns (:540–548)");
});

test("UpdateSound stops the firing sound and respawns arrival once (:535–553)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.missileSound("SND1", false);
	p.updateSound(); // arrival tick: SOUND2 unset → StopSound (:537–538), respawn (:540–548)
	assert.equal(audio.plays.length, 2, "firing stopped, arrival played");
	assert.equal(audio.plays[0].playing, false, "firing handle stopped (:538)");
	assert.equal(audio.plays[1].ref, "ARRIVAL", ":546 ArrivalSound");
	assert.equal((p.SFlags & PSF.SOUND2) >>> 0, PSF.SOUND2, "SOUND2 set on respawn (:547)");
	p.updateSound();
	assert.equal(audio.plays.length, 2, "SOUND2 set and arrival playing: no stop, no respawn");
	audio.plays.at(-1).playing = false;
	p.updateSound();
	assert.equal(audio.plays.length, 3, "ended playback respawns again without stopping (:540)");
});

test("ExplosionSound plays non-looping on the missile channel (:1492, :1787)", () => {
	const audio = audioStub();
	const p = projectile(audio);
	p.explosionSound("BOOM");
	assert.equal(audio.plays[0].ref, "BOOM");
	assert.equal(audio.plays[0].config.loop, false);
});

test("without an audio seam nothing plays and no host fallback is reached (boot's playAreaSound stub removed)", () => {
	const hostCalls = [];
	const p = new Projectile({
		services: {
			playSound: (...a) => hostCalls.push(["playSound", ...a]),
			playAreaSound: (...a) => hostCalls.push(["playAreaSound", ...a]),
		},
	});
	p.Pos = { x: 10, y: 20 };
	p.ArrivalSound = "ARRIVAL";
	p.missileSound("FIRING", false);
	p.updateSound();
	p.explosionSound("BOOM");
	assert.equal(hostCalls.length, 0, "upstream has no fallback: GetAudioPlayback() always exists");
	assert.equal(p.travelData.sound ?? null, null);
	assert.equal(p.audioSeamWarned, true, "rule 12: the absence was logged");
});
