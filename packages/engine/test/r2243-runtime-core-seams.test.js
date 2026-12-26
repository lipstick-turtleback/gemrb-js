// SPDX-License-Identifier: GPL-2.0-or-later
// CHU-96: GameScript bodies that reach `core->` services — PlayMovie, GetAmbientManager,
// GetWindowManager — read them through seams the engine actually fills.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { getAmbientManager, setAmbientManager, setWindowManager } from "../src/core/Interface.js";

const actions = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));
const triggers = Object.fromEntries(statTriggerLinks.map(([n, fn]) => [n, fn]));
const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

function zoomRuntime(scales) {
	return {
		dictionary: new Map(),
		gameControl: { setScalePercent: (s) => scales.push(s) },
		log() {},
	};
}

test("CHU-96: SetZoomViewport scales against the real game window (Actions.cpp:7910–7911)", () => {
	const scales = [];
	const action = { pointParameter: { x: 500, y: 0 } };
	setWindowManager(null);
	actions.setzoomviewport({}, action, zoomRuntime(scales));
	assert.deepEqual(scales, [], "no window manager: a logged refusal, not a 640 guess");

	let framed = 0;
	const gameWin = {
		Frame: () => {
			framed++;
			return { x: 0, y: 0, w: 1000, h: 600 };
		},
	};
	setWindowManager({ getGameWindow: () => gameWin });
	try {
		actions.setzoomviewport({}, action, zoomRuntime(scales));
	} finally {
		setWindowManager(null);
	}
	assert.equal(framed, 1, "Frame() is a method, called once");
	assert.equal(scales.length, 1, "the scale was applied");
});

test("CHU-96: IsActive falls back to the Interface ambient manager (Triggers.cpp:380–384)", () => {
	const runtime = { matching: { getScriptableFromObject: () => null } };
	const trigger = { objectParameter: { objectName: "sound_portal" } };
	setAmbientManager({ isActive: (name) => name === "sound_portal" });
	try {
		assert.equal(triggers.isactive({}, trigger, runtime), 1);
	} finally {
		setAmbientManager(null);
	}
	assert.equal(triggers.isactive({}, trigger, runtime), 0, "no manager reads inactive");
});

test("CHU-96: a booted runtime carries core->PlayMovie and the ambient manager", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const runtime = eng.game.services.scriptRuntime;
	assert.ok(runtime, "the script runtime is installed");
	assert.equal(typeof runtime.playMovie, "function", "StartMovie's core->PlayMovie (:3672)");
	assert.ok(getAmbientManager(), "core->GetAmbientManager() is filled by boot");
});
