// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-26 — a game whose own MessageWindow.OnLoad builds the HUD keeps it. pst/MessageWindow.py:25–60
// lays windows 0, 1, 2 and 7 along the bottom; the web host used to reload 0 and 1 and move them to
// BG2's places. Data-gated on the mounted PST:EE install (GRB_TEST_EE=1).

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { bootEngine, getNextScript } from "@gemrb-js/engine";
import { enterGame } from "@gemrb-js/engine/GUIScripts/pst/Game.js";
import { resetPstMessageWindow } from "@gemrb-js/engine/GUIScripts/pst/MessageWindow.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { loadHudWindows, openHudCanvas, prepareHudWindowManager } from "../src/windows.js";

const path = gameFolder("Planescape Torment Enhanced Edition/");
const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

test("PSTEE-26: the host keeps the HUD pst/MessageWindow.OnLoad laid out", {
	skip:
		(process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`)) &&
		"needs GRB_TEST_EE=1 and the PST:EE install",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	try {
		const services = { hud: {}, getScreenSize: () => ({ w: 1024, h: 768 }) };
		const prepared = prepareHudWindowManager(eng, services);
		const pack = eng.getWindowPack();
		eng.guiHooks.windowPack = () => pack;
		enterGame(eng.guiScriptSvc()); // Interface.cpp:868–869, before the host's own HUD step

		const windows = await loadHudWindows(eng, pack, prepared);
		const hud = await openHudCanvas(eng, pack, services, prepared);
		assert.ok(hud, "the HUD opens");
		const { actWin, partyWin, menuWin, msgWin } = windows;
		for (const win of [actWin, partyWin, menuWin, msgWin])
			assert.equal(win.frame.y + win.frame.h, 768, "every pane stands on the bottom edge");
		assert.equal(actWin.windowId, 0);
		assert.equal(actWin.frame.x, 0, "the clock pane is bottom-left (:32)");
		assert.equal(menuWin.windowId, 2);
		assert.equal(menuWin.frame.x + menuWin.frame.w, 1024, "the wheel is bottom-right (:38)");
		assert.equal(
			partyWin.frame.x,
			Math.trunc((1024 - partyWin.frame.w) / 2) - 16,
			"the portraits are centred, then 16 px left (:50–56)",
		);

		hud.resize();
		hud.refresh();
		assert.equal(actWin.frame.x, 0, "a refresh or resize does not move them");
		assert.equal(hud.appendMessage("hello"), true, "the log still takes messages");
	} finally {
		resetPstMessageWindow();
		eng.close?.();
	}
});

const iwd2 = gameFolder("Icewind Dale II");

test("the page's Load button runs IWD2's own GUILOAD (IWD2LOAD-1)", {
	skip:
		(process.env.GRB_TEST_EE !== "1" || !existsSync(join(iwd2, "chitin.key"))) &&
		"needs GRB_TEST_EE=1 and Icewind Dale II",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(iwd2),
		compression: nodeCompression,
		config: { gamePath: iwd2 },
		logger: quiet,
	});
	try {
		const services = { hud: {}, getScreenSize: () => ({ w: 1024, h: 768 }) };
		const prepared = prepareHudWindowManager(eng, services);
		const pack = eng.getWindowPack();
		eng.guiHooks.windowPack = () => pack;
		enterGame(eng.guiScriptSvc());
		await loadHudWindows(eng, pack, prepared);
		const hud = await openHudCanvas(eng, pack, services, prepared);
		hud.openLoadWindow();
		assert.equal(getNextScript(), "GUILOAD", "as GUIOPT.py:455 does");
		eng.clearNextScript();
	} finally {
		eng.close?.();
	}
});
