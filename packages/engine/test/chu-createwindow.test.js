// Real-disc pin for CHUImporter::createWindowFromChu (CHUImporter.cpp CreateWindow +
// GetButton/GetLabel): GUIINV window 0 instantiates Button/Label controls.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("createWindowFromChu: GUIINV window has Button/Label subviews", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { parseChu, createWindowFromChu } = await import(
		"../src/plugins/CHUImporter/CHUImporter.js"
	);
	const { ControlType } = await import("../src/core/GUI/Control.js");
	const { extToType } = await import("../src/core/Resources/resource-types.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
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
	const bytes = await eng.scheduler.getBytes("GUIINV", extToType("chu"));
	const chu = parseChu(bytes, "GUIINV");
	const win = createWindowFromChu(chu, 0, { getString: () => "X", getFont: () => null });
	assert.ok(win, "window created");
	assert.ok(win.subViews.length > 0, "controls instantiated");
	const types = win.subViews.map((c) => c.ControlType);
	assert.ok(
		types.includes(ControlType.BUTTON) || types.includes(ControlType.LABEL),
		"button/label present",
	);
});
