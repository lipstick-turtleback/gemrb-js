// Wave-1 faithful port pins: core/Calendar + core/GlobalTimer (round 317).
// Calendar day-of-month + token law (single-day-month quirk); GlobalTimer
// fade/shake/viewport state machine with injected host services.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Calendar,
	DF_FREEZE_SCRIPTS,
	GlobalTimer,
	Point,
	Region,
	seedInstance,
} from "../src/index.js";

// months.2da-like: 30-day, 1-day (festival), 31-day months
const monthsTable = [
	{ days: 30, name: 100 },
	{ days: 1, name: 101 },
	{ days: 31, name: 102 },
];
const calServices = {
	loadTable: (name) => (name === "months" ? monthsTable : null),
	getString: (s) => `month${s}`,
	setToken: (k, v) => {
		tokens[k] = v;
	},
};
let tokens = {};

test("Calendar loads months + daysInYear (Calendar.cpp:14–30)", () => {
	const c = new Calendar(calServices);
	assert.equal(c.daysInYear, 62);
	assert.deepEqual(c.days, [30, 1, 31]);
	assert.equal(new Calendar().daysInYear, 0, "no table → empty");
});

test("GetCalendarDay day-of-month (Calendar.cpp:51–62)", () => {
	const c = new Calendar(calServices);
	assert.equal(c.getCalendarDay(0), 1);
	assert.equal(c.getCalendarDay(29), 30);
	assert.equal(c.getCalendarDay(30), 1, "festival day");
	assert.equal(c.getCalendarDay(31), 1, "third month start");
	assert.equal(c.getCalendarDay(61), 31);
	assert.equal(c.getCalendarDay(62), 1, "year wrap");
	assert.equal(new Calendar().getCalendarDay(5), 0, "empty → 0");
});

test("GetMonthName tokens + single-day-month quirk (Calendar.cpp:32–49)", () => {
	const c = new Calendar(calServices);
	tokens = {};
	c.getMonthName(5, calServices);
	assert.equal(tokens.DAY, 6);
	assert.equal(tokens.MONTHNAME, "month100");
	assert.equal(tokens.MONTH, 1);
	// day 30 = festival: month already incremented to 2 by passing month 0;
	// the single-day festival does NOT increment, so day 31 shares MONTH 2.
	tokens = {};
	c.getMonthName(30, calServices);
	assert.equal(tokens.MONTHNAME, "month101");
	assert.equal(tokens.MONTH, 2, "festival borrows the next month number");
	tokens = {};
	c.getMonthName(31, calServices);
	assert.equal(tokens.MONTHNAME, "month102");
	assert.equal(tokens.MONTH, 2, "single-day month skipped in counting");
});

// --- GlobalTimer host mocks ---
function hostMocks() {
	const vp = new Region(0, 0, 640, 480);
	const gc = {
		_vp: vp,
		viewport() {
			return this._vp;
		},
		moveViewportTo(p) {
			this._vp = new Region(p.x, p.y, this._vp.w, this._vp.h);
			return true;
		},
		moveViewportUnlockedTo(p) {
			this._vp = new Region(p.x, p.y, this._vp.w, this._vp.h);
		},
		inDialog: () => false,
		getDialogueFlags: () => 0,
	};
	const wm = { fadeColor: { a: 0 } };
	const calls = [];
	const map = {
		updateFog: () => calls.push("fog"),
		updateEffects: () => calls.push("effects"),
		updateProjectiles: () => calls.push("projectiles"),
	};
	const game = {
		realTime: 0,
		getCurrentArea: () => map,
		advanceTime: (n) => calls.push(`advance${n}`),
		checkPartyBanter: () => false,
		checkAreaComment: () => calls.push("comment"),
		checkBored: () => calls.push("bored"),
	};
	return { gc, wm, game, map, calls };
}

test("GlobalTimer fade setup + 0-duration reuse (GlobalTimer.cpp:229–256)", () => {
	const gt = new GlobalTimer();
	gt.setFadeToColor(10);
	assert.equal(gt.fadeToCounter, 10);
	assert.equal(gt.fadeToMax, 10);
	assert.equal(gt.fadeOutFallback, 150, "fade_reset default");
	assert.ok(gt.isFading());
	gt.setFadeToColor(0); // reuses last duration
	assert.equal(gt.fadeToCounter, 10);
	gt.setFadeFromColor(5);
	assert.equal(gt.fadeFromMax, 5);
	assert.equal(gt.fadeOutFallback, 0);
});

test("GlobalTimer DoFadeStep fade-to alpha + fallback (GlobalTimer.cpp:186–227)", () => {
	const { wm } = hostMocks();
	const gt = new GlobalTimer({ windowManager: wm });
	gt.setFadeToColor(10);
	gt.doFadeStep(5);
	assert.equal(gt.fadeToCounter, 5);
	assert.equal(wm.fadeColor.a, 127, "255 × (10−5)/10 = 127.5 → 127");
	gt.doFadeStep(5);
	assert.equal(gt.fadeToCounter, 0);
	assert.equal(wm.fadeColor.a, 255);
	// fallback clears alpha when no fade-from scheduled
	const gt2 = new GlobalTimer({ windowManager: wm });
	gt2.setFadeToColor(2);
	gt2.fadeOutFallback = 1;
	gt2.doFadeStep(1);
	assert.equal(wm.fadeColor.a, 0, "fallback expiry clears");
});

test("GlobalTimer SetScreenShake + DoStep interpolation (GlobalTimer.cpp:62–104,258–270)", () => {
	const { gc } = hostMocks();
	seedInstance(1);
	const gt = new GlobalTimer({ gameControl: gc });
	gt.setScreenShake(new Point(-3, 4), 5);
	assert.equal(gt.shakeVec.x, 3, "abs");
	assert.equal(gt.shakeVec.y, 4);
	assert.equal(gt.shakeCounter, 6, "count+1");
	assert.ok(gt.viewportIsMoving());
	// viewport pan toward a goal
	gt.shakeCounter = 0;
	gt.currentVP = new Region(0, 0, 640, 480);
	gt.goal = new Point(100, 0);
	gt.speed = 10;
	gt.doStep(5); // magnitude 50 < 100 → lerp halfway
	assert.equal(gc.viewport().origin.x, 50);
	gt.doStep(10); // magnitude 100 >= remaining 50 → snap
	assert.equal(gc.viewport().origin.x, 100);
});

test("GlobalTimer UpdateViewport interval gating (GlobalTimer.cpp:106–117)", () => {
	const { gc, wm } = hostMocks();
	const gt = new GlobalTimer({
		gameControl: gc,
		windowManager: wm,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
	});
	gt.startTime = 0;
	assert.equal(gt.updateViewport(50), false, "50ms < 66ms interval");
	assert.equal(gt.updateViewport(100), true, "100ms >= 66ms");
});

test("GlobalTimer Update orchestration (GlobalTimer.cpp:119–184)", () => {
	const { gc, wm, game, calls } = hostMocks();
	let now = 1000;
	const gt = new GlobalTimer({
		getMilliseconds: () => now,
		gameControl: gc,
		windowManager: wm,
		game,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
	});
	// first call initializes startTime
	assert.equal(gt.update(), true);
	assert.equal(gt.startTime, 1000);
	// advance a tick → full update path
	now = 1100;
	calls.length = 0;
	assert.equal(gt.update(), true);
	assert.ok(calls.includes("fog") && calls.includes("effects") && calls.includes("advance1"));
	assert.ok(calls.includes("comment") && calls.includes("bored"));
	assert.equal(game.realTime, 1);
	// fading blocks scripts
	now = 1200;
	gt.setFadeToColor(10);
	calls.length = 0;
	assert.equal(gt.update(), false, "fading → no script update");
	assert.ok(!calls.includes("advance1"));
	// dialog freeze blocks scripts
	gt.fadeToCounter = 0;
	gt.fadeFromCounter = 0;
	gt.fadeFromMax = 0;
	gc.inDialog = () => true;
	gc.getDialogueFlags = () => DF_FREEZE_SCRIPTS;
	now = 1300;
	calls.length = 0;
	gt.update();
	assert.ok(!calls.includes("advance1"), "DF_FREEZE_SCRIPTS blocks");
	assert.equal(game.realTime, 3, "realTime advanced on both fading and dialog ticks");
});

test("GlobalTimer Freeze (GlobalTimer.cpp:18–31)", () => {
	const { gc, wm, game } = hostMocks();
	let now = 1000;
	const gt = new GlobalTimer({
		getMilliseconds: () => now,
		gameControl: gc,
		windowManager: wm,
		game,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
	});
	gt.startTime = 1000;
	now = 1100;
	gt.freeze();
	assert.equal(game.realTime, 1);
	assert.equal(gt.startTime, 1100);
	assert.equal(DF_FREEZE_SCRIPTS, 8);
});

test("GlobalTimer keeps the tick rate at 15 tps for a 29 ms frame time (no frame-multiple quantisation)", () => {
	const { gc, wm, game, calls } = hostMocks();
	let now = 1000;
	const gt = new GlobalTimer({
		getMilliseconds: () => now,
		gameControl: gc,
		windowManager: wm,
		game,
		time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
	});
	gt.update(); // initialise startTime
	calls.length = 0;
	let ticks = 0;
	for (let t = 0; t < 3000; t += 29) {
		now += 29;
		if (gt.update() && calls.includes("advance1")) ticks++;
		calls.length = 0;
	}
	// 3000 ms at 15 tps = 45 ticks; the old reset-to-now behaviour yielded ≈ 34.
	assert.ok(ticks >= 43 && ticks <= 46, `got ${ticks} ticks`);
});
