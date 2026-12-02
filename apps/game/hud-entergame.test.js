// SPDX-License-Identifier: GPL-2.0-or-later
// Interface.cpp:868–874 order: Game.EnterGame runs MessageWindow.OnLoad (bg2
// Game.py:20–24) before ChangeMap loads the protagonist's area, so Game::LoadMap's
// EndLoadScreen (LoadScreen.py:61–64) appends the loading hint into MsgSys.
// Data-gated on the mounted BG2:EE install (GRB_TEST_EE=1).

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, getScriptingView, ScriptEngine } from "@grb/engine";
import { setTimerClock, updateTimers } from "../../packages/engine/src/core/Interface.js";
import { loadHudWindows, prepareHudWindowManager } from "./gui-window.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

test("first map load after the HUD panes appends the load hint to MsgSys", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let swaps = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		// Interface::LoadProgress (Interface.cpp:3116–3133) swaps the video buffers.
		video: { swapBuffers: () => swaps++ },
		logger: quiet,
	});
	let now = 0;
	setTimerClock(() => now);
	const previousLoadMap = eng.game.services.loadMapResource;
	try {
		const prepared = prepareHudWindowManager(eng, { getScreenSize: () => ({ w: 1024, h: 768 }) });
		const [windows, repeat] = await Promise.all([
			loadHudWindows(eng, "GUIW10", prepared),
			loadHudWindows(eng, "guiw10", prepared),
		]);
		assert.ok(repeat === windows, "concurrent loads reuse the fully bound HUD");
		// Node has no video driver: keep the real manager for LoadWindow but let
		// LoadProgress's DrawWindows pass record instead of rasterizing.
		let draws = 0;
		eng.guiHooks.windowManager = {
			setCursorFeedback: () => 0,
			drawWindows: () => draws++,
		};
		assert.ok(windows?.msgWin, "GUIW10 message pane loads");
		const log = getScriptingView("MsgSys", 0);
		assert.equal(log, windows.msgWin.getControl(1), "MessageWindow.OnLoad aliases MsgSys");
		// Record the TextArea::AppendText calls; the markup layout itself needs the
		// BAM fonts, which TextArea tests pin separately.
		const appended = [];
		const append = log.appendText.bind(log);
		log.appendText = (text) => {
			appended.push(text);
			return append(text);
		};

		// Game::LoadMap (Game.cpp:856–902): uncached map → StartLoadScreen/
		// SetLoadScreen, then LoadProgress(100) → EndLoadScreen.
		eng.game.services.loadMapResource = () => ({ getScriptRef: () => "AR0602" });
		assert.equal(eng.game.loadMap("AR0602", true), 0);
		const loadWin = getScriptingView("LOADWIN", 0);
		assert.ok(loadWin, "the guils loading window opened on the HUD manager");
		const hint = loadWin.getControl(2).queryText();
		assert.ok(hint, "the loading window carries a hint");
		// LoadScreen.py:62–63 — the same hint, in the authored markup.
		assert.deepEqual(appended, [`[p][color=f1f28d]${hint}[/color][/p]\n`]);
		assert.deepEqual([draws, swaps], [1, 1], "LoadProgress(100) drew and swapped once");
		assert.equal(loadWin.isVisible(), true, "the window closes on its 500ms timer");
		now = 500;
		updateTimers(now);
		assert.equal(getScriptingView("LOADWIN", 0), null, "the closed window drops its alias");
	} finally {
		eng.game.services.loadMapResource = previousLoadMap;
		now = 10_000;
		setTimerClock(null);
		for (const group of ["LOADWIN", "LOAD_PROG"]) {
			const ref = ScriptEngine.getScriptingRef(group, 0);
			ref?.getObject().removeScriptingRef(ref);
		}
	}
});
