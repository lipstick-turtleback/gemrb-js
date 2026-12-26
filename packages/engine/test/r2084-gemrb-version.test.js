// r2084 pins: FA-45 — the version label's law, and the upstream name that does not exist.
//
// The GUIScript module publishes exactly one version constant: `GEMRB_VERSION`
// (`PyModule_AddStringConstant(pGemRB, "GEMRB_VERSION", GEMRB_STRING)`, GUIScript.cpp:13204), whose
// value is `GEMRB_STRING` = `"GemRB v" VERSION_GEMRB` (InterfaceConfig.h:18–20). Every script that
// shows the engine version reads `GemRB.Version` instead — `bg2/Start.py:46,82,148`, `Start2.py:43`,
// `StartOpt.py:26`, `GUIOPT.py:75`, `pst/Start.py:33`, `iwd2/Start.py:56`, `iwd2/Options.py:26` — a
// name the module never defines, so upstream raises AttributeError there and its version labels stay
// empty. The port had invented a `svc.version` to paper over it; r2084 publishes the constant that
// exists and all eight sites read it.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Window, WindowManager } from "@gemrb-js/engine";
import {
	GEMRB_STRING,
	GEMRB_VERSION,
	VERSION,
	VERSION_GEMRB,
} from "../src/core/InterfaceConfig.js";
import { Region } from "../src/core/Region.js";
import { addVersionLabel } from "../src/GUIScripts/Start2.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

test("VER-1: InterfaceConfig carries the pinned upstream's version stamp", () => {
	// InterfaceConfig.h:18 — `#define VERSION_GEMRB "0.9.5-git"` in the oracle checkout the port
	// mirrors; :20 builds GEMRB_STRING from it. The port keeps the bare GEMRB_STRING (the window
	// title compares against it, Interface.cpp:1546–1553) and derives the version constant.
	assert.equal(VERSION_GEMRB, "0.9.5-git");
	// VERNAME-1: the port's own name and version, never upstream's.
	assert.equal(GEMRB_STRING, "GemRB.js", "the title prefix stays the bare name");
	assert.equal(GEMRB_VERSION, `GemRB.js v${VERSION}`);
});

test("VER-4: every package carries the version the game shows (VERNAME-1)", () => {
	const root = new URL("../../../", import.meta.url);
	const read = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8")).version;
	for (const path of [
		"package.json",
		"package-lock.json",
		"apps/cli/package.json",
		...["engine", "sdl", "platform-node", "platform-web"].map((n) => `packages/${n}/package.json`),
	])
		assert.equal(read(path), VERSION, path);
});

test("VER-2: the booted facade publishes GEMRB_VERSION and no invented `version`", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	const svc = eng.guiScriptSvc();
	// GUIScript.cpp:13204 — the one constant the module registers.
	assert.equal(svc.GEMRB_VERSION, GEMRB_VERSION);
	assert.ok(svc.GEMRB_VERSION.startsWith("GemRB.js v"));
	// The port's own spelling is gone; a script reading `GemRB.Version` now finds nothing, which is
	// what upstream does (its AttributeError is recorded as FA-45, not silently papered over).
	assert.equal(svc.version, undefined);
});

test("VER-3: addVersionLabel writes the constant into the label it creates", () => {
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(0, 0, 640, 480));
	addVersionLabel(win, { GEMRB_VERSION }, 400, 640);
	const label = win.getControl(0x0fff0000);
	assert.ok(label, "Start2.py:43's version label is created at 0x0fff0000");
	assert.equal(label.text, GEMRB_VERSION);
	// A facade without the constant leaves the label empty rather than writing "undefined".
	const other = new Window(new Region(0, 0, 640, 480));
	addVersionLabel(other, {}, 400, 640);
	assert.equal(other.getControl(0x0fff0000).text, "");
});
