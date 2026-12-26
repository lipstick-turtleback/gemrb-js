// r1373 — ieDword wrap on TimerData / Duration / sparkle-ttl / VEF schedule arithmetic:
// Actor.h TimerData fields, Effect.Duration, Particles.timetolive and
// VEFObject ScheduleEntry start/length are ieDword — C++ adds wrap mod 2^32,
// JS floats must not grow past 2^32.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { VEFObject, VEFTypes } from "../src/core/VEFObject.js";

test("r1373 VEFObject single-sca ctor wraps Duration + start (VEFObject.cpp:32)", () => {
	const sca = { Pos: new Point(3, 4), ResName: "SPWI000", Duration: 0xf0000000 };
	const vef = new VEFObject(sca, { game: { gameTime: 0x20000000 } });
	assert.equal(vef.entries.length, 1);
	assert.equal(vef.entries[0].start, 0x20000000);
	// 0xf0000000 + 0x20000000 = 0x110000000 -> wraps to 0x10000000
	assert.equal(vef.entries[0].length, 0x10000000, "wraps mod 2^32, not 0x110000000");
});

test("r1373 VEFObject keeps 0xffffffff length sentinel (VEFObject.cpp:29-30)", () => {
	const sca = { Pos: new Point(0, 0), ResName: "SPARKLE", Duration: 0xffffffff };
	const vef = new VEFObject(sca, { game: { gameTime: 0x1234 } });
	assert.equal(vef.entries[0].length, 0xffffffff);
});

test("r1373 VEFObject::AddEntry wraps start and length (VEFObject.cpp:63-64)", () => {
	const vef = new VEFObject(null, { game: { gameTime: 0 } });
	// gtime + st = 0xffffff00 + 0x200 = 0x100000100 -> 0x100
	vef.addEntry("RES", 0x200, 0xf0000000, new Point(0, 0), VEFTypes.BAM, 0xffffff00);
	const e = vef.entries[0];
	assert.equal(e.start, 0x100, "start wraps mod 2^32");
	// len + start = 0xf0000000 + 0x100 = 0xf0000100 (no wrap here)
	assert.equal(e.length, 0xf0000100);
	// len + start wraps: len = 0xffffff00, start = 0x200 -> 0x100
	vef.addEntry("RES2", 0x100, 0xffffff00, new Point(0, 0), VEFTypes.VVC, 0x100);
	assert.equal(vef.entries[1].start, 0x200);
	assert.equal(vef.entries[1].length, 0x100, "length wraps mod 2^32");
	// len == 0xffffffff stays sentinel
	vef.addEntry("RES3", 0, 0xffffffff, new Point(0, 0), VEFTypes.VEF, 0xdeadbeef);
	assert.equal(vef.entries[2].length, 0xffffffff);
});

test("r1373 Actor::ResetCommentTime wraps nextComment (Actor.cpp:11363)", () => {
	const actor = new Actor({ game: { gameTime: 0xfffffff0, nextBored: 0 }, roll: () => 0x20 });
	actor.resetCommentTime();
	// 0xfffffff0 + 0x20 = 0x100000010 -> wraps to 0x10
	assert.equal(actor.Timers.nextComment, 0x10, "wraps mod 2^32, not 0x100000010");
});

test("r1373 Actor::PlayExistenceSounds wraps nextComment += time and time + RAND(delay*7/4) (Actor.cpp:3889, 3907)", () => {
	const actor = new Actor({
		game: { gameTime: 0xfffffff0 },
		getListenerPosition: () => ({ x: 0, y: 0 }),
		withinAudibleRange: () => true,
	});
	actor.Timers.nextComment = 0x20; // 0x20 + 0xfffffff0 wraps to 0x10 (< time, so we proceed)
	actor.Modified[IE.IE_EXISTANCEDELAY] = 0x30000000; // delay*7 = 0x150000000 -> wraps to 0x50000000, /4 = 0x14000000
	actor.playExistenceSounds();
	const nc = actor.Timers.nextComment;
	// nextDelay() = time + RAND(delay/4, (delay*7>>>0)/4) = 0xfffffff0 + RAND(0xc000000, 0x14000000)
	// raw sum is in [0x10bfffff0, 0x113fffff0] — always past 2^32, so the stored value must have wrapped
	assert.ok(nc <= 0xffffffff, `wrapped mod 2^32, got 0x${nc.toString(16)}`);
	assert.ok(nc >= 0xbfffff0 && nc <= 0x13fffff0, `in wrapped range, got 0x${nc.toString(16)}`);
});
