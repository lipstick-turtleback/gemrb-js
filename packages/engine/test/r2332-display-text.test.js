// r2332 — GameControl::SetDisplayText reaches every caller (audit-pause-2026-12-12 PAU-6).
// The HCStrings overload resolves through core->GetString (GameControl.cpp:2882–2885), and
// SetPause writes the "Paused" line with time 0 (Interface.cpp:4068) through the boot bag.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { Region } from "../src/core/Region.js";
import { HCStrings } from "../src/includes/strrefs.js";

test("SetDisplayText: a string is stored, an HCStrings id resolves through getHCString", () => {
	const asked = [];
	const gc = new GameControl(new Region(0, 0, 10, 10), {
		getHCString: (idx) => {
			asked.push(idx);
			return `text#${idx}`;
		},
	});
	gc.setDisplayText("plain", 120);
	assert.equal(gc.DisplayText, "plain");
	assert.equal(gc.DisplayTextTime, 120);
	gc.setDisplayText(HCStrings.Paused, 0);
	assert.deepEqual(asked, [HCStrings.Paused]);
	assert.equal(gc.DisplayText, `text#${HCStrings.Paused}`);
	assert.equal(gc.DisplayTextTime, 0, "time 0 = removed on unpause (Interface.cpp:4068)");
});

test("SetDisplayText without the seam logs and stores an empty line (rule 12)", () => {
	const gc = new GameControl(new Region(0, 0, 10, 10), {});
	gc.setDisplayText(HCStrings.Paused, 0);
	assert.equal(gc.DisplayText, "");
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("SetPause writes the on-screen Paused line through the boot facade (real disc)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { getGameControl } = await import("../src/core/Interface.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	const gc = getGameControl();
	eng.setPause(false, { quiet: true, forced: true });
	gc.setDisplayText("", 0);
	eng.setPause(true);
	assert.equal(typeof gc.DisplayText, "string");
	assert.ok(gc.DisplayText.length > 0, "the Paused line reached the real GameControl");
	assert.equal(gc.DisplayTextTime, 0);
	eng.setPause(false, { quiet: true });
});

test("DrawTargetReticle(Movable) reads Selectable::Over (GameControl.cpp:397–404, GCF-4)", () => {
	const gc = new GameControl(new Region(0, 0, 10, 10), {});
	const seen = [];
	gc.drawTargetReticle = (size, color) => seen.push({ size, color });
	const green = { r: 0, g: 255, b: 0, a: 255 };
	const target = {
		circleSize2Radius: () => 7,
		selectedColor: green,
		overColor: { r: 0, g: 127, b: 0, a: 255 },
		Over: false,
	};
	gc.drawTargetReticleForActor(target, { x: 0, y: 0 }, 5);
	assert.equal(seen[0].size, 7);
	assert.equal(seen[0].color, green, "not hovered: the selected colour itself");
	target.Over = true;
	gc.drawTargetReticleForActor(target, { x: 0, y: 0 }, 5);
	assert.notEqual(seen[1].color, green, "hovered: blended through GlobalColorCycle");
});

test("the boot GameControl facade answers every call the actor/map/script bags make (GCF-1…3)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const f = eng.gameControl;
	for (const name of [
		"setDisplayText",
		"drawTargetReticleForActor",
		"drawTargetReticles",
		"getTargetMode",
		"setTargetMode",
	]) {
		assert.equal(typeof f[name], "function", `facade.${name}`);
	}
	f.setTargetMode(2);
	assert.equal(f.getTargetMode(), 2, "the facade reaches the real control's target mode");
	f.setTargetMode(0);
});
