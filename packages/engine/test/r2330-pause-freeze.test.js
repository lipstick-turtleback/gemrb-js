// r2330 — the soft pause reaches every game animation (audit-pause-2026-12-12, mechanics/runtime/pause.md).
// Animation.cpp:55–124 reads core->IsFreezed(); Interface.js installs its IsFreezed
// (Interface.cpp:1887–1890) as the one engine-wide probe, so an Animation built without
// an explicit option follows GameLoop's update_scripts (Interface.cpp:1892–1898).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Animation, setAnimationFreezeProbe } from "@gemrb-js/formats/core/Animation.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ControllerButton } from "../src/core/GUI/EventMgr.js";
import { DF } from "../src/core/GUI/GameControl.js";
import { View } from "../src/core/GUI/View.js";
import { gameLoop, isFreezed, setUpdateScripts } from "../src/core/Interface.js";

const frame = () => ({ Frame: new Region(0, 0, 4, 4), renderFlags: 0 });

/** fps 10 → 100 ms per frame; a hand clock so the test owns time. */
function mkAnim({ game = true } = {}) {
	const clock = { now: 0 };
	const anim = new Animation([frame(), frame(), frame(), frame(), frame()], 10, {
		getMilliseconds: () => clock.now,
	});
	anim.gameAnimation = game;
	anim.setFrame(0);
	return { anim, clock };
}

const gc = (frozen) => ({
	getDialogueFlags: () => (frozen ? DF.FREEZE_SCRIPTS : 0),
	changeMap: () => {},
});

test("Animation follows Interface.isFreezed without an explicit option (PAU-1)", () => {
	setUpdateScripts(true);
	const { anim, clock } = mkAnim();
	clock.now = 1000;
	anim.nextFrame(); // starttime = 1000
	clock.now = 1100;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1);

	setUpdateScripts(false); // paused
	assert.equal(isFreezed(), true);
	for (const t of [1250, 2000, 4000, 5000]) {
		clock.now = t;
		anim.nextFrame();
		assert.equal(anim.frameIdx, 1, `frame held at ${t} ms while paused`);
	}
	assert.equal(anim.paused, true);

	setUpdateScripts(true); // resume: Animation.cpp:94–99 shifts starttime by the gap
	clock.now = 5010;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "no frame skip on resume");
	clock.now = 5110;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 2, "playback continues at the authored rate");
});

test("a non-game Animation keeps running through the pause", () => {
	setUpdateScripts(false);
	const { anim, clock } = mkAnim({ game: false });
	clock.now = 1000;
	anim.nextFrame();
	clock.now = 1200;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 2);
	setUpdateScripts(true);
});

test("GameLoop's DF_FREEZE_SCRIPTS drives the animation freeze", () => {
	const { anim, clock } = mkAnim();
	gameLoop({ gameControl: gc(false), timer: { update: () => false, freeze: () => {} } });
	clock.now = 1000;
	anim.nextFrame();
	gameLoop({ gameControl: gc(true), timer: { update: () => false, freeze: () => {} } });
	clock.now = 1300;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 0, "paused GameControl freezes game animations");
	gameLoop({ gameControl: gc(false), timer: { update: () => false, freeze: () => {} } });
	clock.now = 1310;
	anim.nextFrame();
	clock.now = 1410;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1);
	setUpdateScripts(true);
});

test("an explicit isFreezed option still overrides the engine probe", () => {
	setUpdateScripts(false);
	const clock = { now: 0 };
	const anim = new Animation([frame(), frame(), frame()], 10, {
		getMilliseconds: () => clock.now,
		isFreezed: () => false,
	});
	anim.gameAnimation = true;
	anim.setFrame(0);
	clock.now = 1000;
	anim.nextFrame();
	clock.now = 1100;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1);
	setUpdateScripts(true);
});

test("setAnimationFreezeProbe(null) restores never-frozen, reinstall restores IsFreezed", () => {
	setUpdateScripts(false);
	setAnimationFreezeProbe(null);
	const { anim, clock } = mkAnim();
	clock.now = 1000;
	anim.nextFrame();
	clock.now = 1100;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1);
	setAnimationFreezeProbe(isFreezed);
	clock.now = 1300;
	anim.nextFrame();
	assert.equal(anim.frameIdx, 1, "reinstalled probe freezes again");
	setUpdateScripts(true);
});

test("controller START calls the manager's TogglePause seam (View.cpp:854–857, PAU-3)", () => {
	let toggles = 0;
	const view = new View(new Region(0, 0, 10, 10));
	view.window = { manager: { services: { togglePause: () => toggles++ } } };
	assert.equal(view.onControllerButtonDown({ button: ControllerButton.START }), true);
	assert.equal(toggles, 1);
	// a missing seam is logged, not thrown (rule 12)
	view.window = { manager: { services: {} } };
	assert.equal(view.onControllerButtonDown({ button: ControllerButton.START }), true);
});
