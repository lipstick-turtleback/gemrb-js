// Ambient + AmbientMgr port pins — core/Audio/Ambient.cpp, AmbientMgr.cpp:171–343.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import {
	Ambient,
	IE_AMBI_ENABLED,
	IE_AMBI_LOOPING,
	IE_AMBI_MAIN,
} from "../src/core/Audio/Ambient.js";
import { AmbientMgr } from "../src/core/Audio/AmbientMgr.js";
import { setAudioDriver, setAudioSettings } from "../src/core/Interface.js";

function sourceStub() {
	return {
		enqueued: [],
		stopped: false,
		finished: false,
		volume: null,
		pitch: null,
		enqueue(h) {
			this.enqueued.push(h);
		},
		stop() {
			this.stopped = true;
		},
		hasFinishedPlaying() {
			return this.finished;
		},
		setVolume(v) {
			this.volume = v;
		},
		setPitch(p) {
			this.pitch = p;
		},
	};
}

function mgrStub(opts = {}) {
	const game = opts.game ?? {
		gameTime: 12 * 6000 + 3000, // hour 12 (half-hour offset)
		time: { hour_size: 6000, getHour: (t) => Math.trunc(t / 6000) },
	};
	const sources = [];
	setAudioDriver({
		createPlaybackSource: (config) => {
			const s = sourceStub();
			s.config = config;
			sources.push(s);
			return s;
		},
		loadSound: (sound) => ({
			bytes: sound.bytes,
			length: sound.getLengthMs(),
			name: sound.name,
			disposable: () => false,
		}),
		getListenerPosition: () => opts.listener ?? { x: 0, y: 0, z: 0 },
	});
	setAudioSettings({
		getAmbientVolume: () => opts.ambientVolume ?? 100,
		configPresetMainAmbient: (gain, loop) => ({ channelVolume: gain, loop, spatial: false }),
		configPresetPointAmbient: (gain, pos, range, loop) => ({
			channelVolume: gain,
			loop,
			spatial: true,
			position: pos,
			muteDistance: range,
		}),
	});
	const sounds = new Map([
		["AMB01", { bytes: new Uint8Array([1]), getLengthMs: () => 2500, name: "AMB01" }],
		["AMB02", { bytes: new Uint8Array([2]), getLengthMs: () => 3000, name: "AMB02" }],
	]);
	let reads = 0;
	const mgr = new AmbientMgr({
		game: () => game,
		loadSoundResource: (ref) => {
			reads++;
			return sounds.get(ref) ?? null;
		},
		currentAreaName: () => "AR0601",
		spatialMonitor: opts.monitor ?? null,
	});
	return { mgr, sources, reads: () => reads };
}

function mainAmbient(name = "AMB01", flags = IE_AMBI_ENABLED | IE_AMBI_LOOPING | IE_AMBI_MAIN) {
	const a = new Ambient();
	a.name = name;
	a.sounds.push(name);
	a.flags = flags;
	a.gain = 60;
	a.interval = 0; // continuous
	a.appearance = (1 << 25) - 1;
	a.radius = 50;
	return a;
}

test("variance getters clamp at half the base (Ambient.cpp:13–31)", () => {
	seedInstance(1234);
	const a = new Ambient();
	a.gain = 20;
	a.gainVariance = 100; // capped to gain/2 = 10 (:17)
	const g = a.getTotalGain();
	assert.ok(g >= 10 && g <= 30, `gain ${g} within [10, 30]`);

	a.interval = 40;
	a.intervalVariance = 30; // capped to 20 (:27)
	const i = a.getTotalInterval();
	assert.ok(i >= 20 && i <= 60, `interval ${i} within [20, 60]`);

	// pitch: base 100, variance uncapped (:35–38)
	a.pitchVariance = 20;
	const p = a.getTotalPitch();
	assert.ok(p >= 80 && p <= 120, `pitch ${p} within [80, 120]`);
	assert.equal(new Ambient().getTotalPitch(), 100); // no variance (:35)
});

test("inactive manager waits a minute; disabled ambient stops its source (:173–177, :204–211)", () => {
	const { mgr, sources } = mgrStub();
	assert.equal(mgr.tick(1000), 60000, ":173–177 inactive");

	const a = mainAmbient();
	mgr.setAmbients([a]); // activates (:100)
	assert.equal(mgr.isActive("AMB01"), true, ":146");

	const delay = mgr.tick(1000);
	assert.equal(sources.length, 1);
	assert.equal(delay, 2500, "continuous ambient: nextdelay = length (:283)");

	a.setInactive();
	// disabled sources return TICK_MAX (:210); the manager delay clamps to 60000 (:173)
	assert.equal(mgr.tick(2000), 60000, ":210 disabled → max delay, clamped");
	assert.equal(sources[0].stopped, true, ":208 stop while playing");
});

test("day/night schedule gating via appearance × timeslice (:204)", () => {
	const game = {
		gameTime: 0, // hour mask: (0 - 3000) >>> 0 / 6000 → huge → no day bit
		time: { hour_size: 6000, getHour: (t) => Math.trunc(t / 6000) },
	};
	const { mgr, sources } = mgrStub({ game });
	const day = mainAmbient("AMB01");
	day.appearance = ((1 << 18) - 1) ^ ((1 << 6) - 1); // bits 6-18 (AREImporter.cpp:492)
	mgr.setAmbients([day]);

	// hour 0 is outside the day bits → disabled (:204); delay clamps to the minute (:173)
	assert.equal(mgr.tick(1000), 60000, ":204 appearance misses timeslice");
	assert.equal(sources.length, 0, "nothing allocated while unscheduled");

	// hour 12 is inside the day bits → plays
	game.gameTime = 12 * 6000 + 3000; // (gameTime - hour_size/2) → hour 12
	const delay = mgr.tick(2000);
	assert.equal(delay, 2500, "scheduled at hour 12 (:283)");
	assert.equal(sources.length, 1, "enqueued when the timeslice matches");
});

test("point ambient: out of range stops, in range plays; main ignores radius (:241–247)", () => {
	const { mgr, sources } = mgrStub({ listener: { x: 1000, y: 0, z: 0 } });
	const point = new Ambient();
	point.name = "P1";
	point.sounds.push("AMB02");
	point.flags = IE_AMBI_ENABLED; // not MAIN, not LOOPING
	point.gain = 50;
	point.radius = 100; // listener 900 away
	point.interval = 5000;
	point.appearance = (1 << 25) - 1;
	point.origin = new Point(0, 0);
	mgr.setAmbients([point]);

	const d1 = mgr.tick(1000);
	assert.equal(d1, 5000, ":222 first tick just waits (interval initialized :218)");
	assert.equal(sources.length, 0, "no allocation before the interval elapses");

	const d2 = mgr.tick(6000); // past the interval: range check (:241) before allocation (:262)
	assert.equal(d2, 5000, ":246 out of range → nextdelay");
	assert.equal(sources.length, 0, "out of range never allocates a stream (:241–247)");

	// move the listener into range
	const { mgr: mgr3, sources: src3 } = mgrStub({ listener: { x: 10, y: 0, z: 0 } });
	mgr3.setAmbients([point]);
	mgr3.tick(1000); // waits
	mgr3.tick(6000); // enqueues
	assert.equal(src3[0].enqueued.length, 1, "in range → enqueued (:320)");
	assert.equal(src3[0].config.spatial, true, "ConfigPresetPointAmbient (:259)");
});

test("sequential and random sound selection (:228–232)", () => {
	seedInstance(42);
	const { mgr, sources, reads } = mgrStub();
	const a = mainAmbient("AMB01");
	a.sounds = ["AMB01", "AMB02"];
	a.flags |= 8; // IE_AMBI_RANDOM
	mgr.setAmbients([a]);
	mgr.tick(1000);
	assert.equal(reads(), 1); // one sound loaded
	const first = sources[0].enqueued[0].name;
	assert.ok(first === "AMB01" || first === "AMB02", "random pick (:229)");

	// sequential: nextref advances, wraps
	const { mgr: mgr2, sources: src2 } = mgrStub();
	const seq = mainAmbient("AMB01");
	seq.sounds = ["AMB01", "AMB02"];
	seq.flags &= ~8;
	mgr2.setAmbients([seq]);
	mgr2.tick(1000); // initialize + first play: ++nextref=1 → AMB02
	assert.equal(src2[0].enqueued[0].name, "AMB02", ":230 first advance");
	src2[0].finished = true;
	mgr2.tick(1000 + 3000); // AMB02's 3000ms length elapsed; wraps to AMB01 (:231)
	assert.equal(src2.length, 1, "finished source reused (:249 passes when finished)");
	assert.equal(src2[0].enqueued[1]?.name, "AMB01", "wrap to 0");
});

test("ambient volume multiplies the captured gain (:260, :338–343)", () => {
	const { mgr, sources } = mgrStub({ ambientVolume: 80 });
	const a = mainAmbient();
	a.gainVariance = 10; // gain variance path re-sets volume (:273–275)
	mgr.setAmbients([a]);
	mgr.tick(1000); // first cycle: source allocated, gain captured (:260)
	assert.ok(sources[0].volume === null, "while playing, :249 short-circuits before SetVolume");
	sources[0].finished = true;
	mgr.tick(1000 + 2500); // gainVariance path re-sets volume (:273–275)
	assert.ok(sources[0].volume !== null, "volume re-applied (:274)");
	// SetVolume = ambientVolume × gain / 100 (:341), gain = 60 ± 5 (:17 cap)
	assert.ok(
		sources[0].volume >= (80 * 55) / 100 && sources[0].volume <= (80 * 65) / 100,
		`volume ${sources[0].volume}`,
	);
});

/** Collect the engine's log lines while `fn` runs. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("W10-PLG-17: a missing game.time seam names the reason every ambient is disabled", () => {
	// Upstream always has a GameTime, so SCHEDULE_MASK (:184) is never 0; without the
	// DI seam the mask stays 0 and `appearance & 0` disables every ambient at :204.
	// `mgrStub` falls back to a full game on a nullish `game`, so pass a stub with no
	// `time` seam (that is the shape the DI wiring omits).
	const { mgr } = mgrStub({ game: { gameTime: 0 } });
	mgr.setAmbients([mainAmbient()]);
	const { lines } = captureLogs(() => mgr.tick(1000));
	assert.match(
		lines.join("\n"),
		/no game\.time\.getHour seam — SCHEDULE_MASK is 0/,
		"the missing seam is named",
	);
});

test("W10-PLG-18: the ambient log-dedupe cache is bounded (rule 21)", () => {
	// Every message interpolates an ambient name, so an unbounded Set grows with the
	// area. Past the 64-message cap the cache flushes, which is observable: the reset
	// is announced and an earlier message can be reported again.
	const { mgr } = mgrStub();
	const ambients = [];
	for (let i = 0; i < 70; i++) {
		const a = new Ambient();
		a.name = `EMPTY${i}`; // no sounds → the ":199–202" logOnce line
		a.flags = IE_AMBI_ENABLED;
		ambients.push(a);
	}
	mgr.setAmbients(ambients);
	const first = captureLogs(() => mgr.tick(1000));
	assert.match(first.lines.join("\n"), /log-dedupe cache reached its 64-message cap/);
	const second = captureLogs(() => mgr.tick(2000));
	assert.match(
		second.lines.join("\n"),
		/ambient "EMPTY0" has no sounds/,
		"after the flush an earlier message can be logged again instead of being retained forever",
	);
});

test("a script switches one sound by its name, and the others play on (ONESOUND-1, :103–132)", () => {
	const { mgr } = mgrStub();
	const falls = mainAmbient();
	const birds = mainAmbient();
	falls.name = "AM-Waterfall 1";
	birds.name = "Birds";
	mgr.setAmbients([falls, birds]);
	mgr.deactivateName("am-waterfall1");
	assert.equal(mgr.isActive("AM-Waterfall 1"), false);
	assert.equal(mgr.isActive("birds"), true, "capitals do not count");
	assert.equal(mgr.active, true, "the area keeps its sounds");
	mgr.activateName("AM-WATERFALL 1");
	assert.equal(mgr.isActive("AM-Waterfall 1"), true);
	mgr.deactivateName("nobody");
	assert.equal(mgr.isActive("Birds"), true);
});
