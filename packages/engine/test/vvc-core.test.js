// Synthetic pin for CreateVisualEffectCore actor overload (GSUtils.cpp:952–958 via
// GetVVCEffect:933): iterations 1 -> playOnce; iterations >1 -> setDefaultDuration;
// the vvc is added to the target.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { createVisualEffectCore } from "../src/core/GameScript/ActionLinks.js";

function mk() {
	const calls = { playOnce: 0, setDefaultDuration: null, added: [] };
	const vvc = {
		playOnce: () => calls.playOnce++,
		setDefaultDuration: (d) => (calls.setDefaultDuration = d),
		getSequenceDuration: (m) => m * 2,
		setPos: () => {},
	};
	return {
		calls,
		target: { addVVCell: (v) => calls.added.push(v) },
		runtime: {
			gameData: { getScriptedAnimation: () => vvc },
			matching: { game: { time: { defaultTicksPerSec: 15 } } },
		},
	};
}

test("CreateVisualEffectCore: single iteration plays once", () => {
	const t = mk();
	createVisualEffectCore(t.target, "EFF", 1, t.runtime);
	assert.equal(t.calls.playOnce, 1);
	assert.equal(t.calls.setDefaultDuration, null);
	assert.equal(t.calls.added.length, 1);
});

test("CreateVisualEffectCore: multiple iterations set duration", () => {
	const t = mk();
	createVisualEffectCore(t.target, "EFF", 3, t.runtime);
	assert.equal(t.calls.playOnce, 0);
	assert.equal(t.calls.setDefaultDuration, 15 * 3 * 2, "ticks*iterations*sequence");
	assert.equal(t.calls.added.length, 1);
});

test("CreateVisualEffectCore: missing vvc noop", () => {
	const t = mk();
	t.runtime.gameData.getScriptedAnimation = () => null;
	createVisualEffectCore(t.target, "NONE", 1, t.runtime);
	assert.equal(t.calls.added.length, 0);
});

test("CreateVisualEffectCore point overload: VEF on the area, else a VVC at the point (GSUtils.cpp:960–979)", async () => {
	const { createVisualEffectCorePoint } = await import("../src/core/GameScript/ActionLinks.js");
	const t = mk();
	const area = [];
	const sender = { getCurrentArea: () => ({ addVVCell: (v) => area.push(v) }) };
	let pos = null;
	t.runtime.gameData.getScriptedAnimation = () => ({
		playOnce() {},
		setPos: (p) => (pos = p),
	});
	t.runtime.gameData.exists = () => false;
	createVisualEffectCorePoint(sender, { x: 3, y: 4 }, "EFF", 1, t.runtime);
	assert.equal(area.length, 1, "on the area, not attached to an actor");
	assert.deepEqual(pos, { x: 3, y: 4 });
	t.runtime.gameData.exists = () => true;
	t.runtime.gameData.getVEFObject = () => ({ Pos: null });
	createVisualEffectCorePoint(sender, { x: 9, y: 9 }, "VEF1", 1, t.runtime);
	assert.equal(area[1].Pos.x, 9, "the VEF branch was deferred");
});
