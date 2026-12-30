// SPDX-License-Identifier: GPL-2.0-or-later
// LOADNOTE-1 (owner directive 2026-12-31): a game opens on an empty message log, and the port names
// the moment in one line — `Game started.` for a new game, `Game loaded.` for a save — and only while
// the log has nothing else in it. The games themselves have no strref for this (dialog.tlk carries
// "Loading Game" for the screen that just closed), so the line is the port's own words.

import assert from "node:assert/strict";
import test from "node:test";
import { bindMessageWindow, createWindowFromChu, extToType, parseChu } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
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
}

/** The GUIW13 message pane (window 12), bound as the game binds it. */
function bindPane(eng) {
	const chu = parseChu(eng.scheduler.getBytesSync("GUIW13", extToType("chu")), "GUIW13");
	const index = chu.windows.findIndex((w) => w.windowId === 12);
	assert.ok(index >= 0, "GUIW13 authors the message window");
	const msg = createWindowFromChu(chu, index, {
		getString: eng.getString,
		getFont: eng.cache.peekBamFont,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
	});
	const svc = eng.guiScriptSvc();
	const binding = bindMessageWindow(msg, {
		game: eng.game,
		getWindowPack: () => "GUIW13",
		hasResource: svc.hasResource,
		getImage: svc.getImage,
		getSprite: (...args) => svc.getSprite(...args),
		isAnyEE: true,
	});
	assert.ok(binding, "the pane binds");
	return msg;
}

const logOf = (msg) => String(msg.getControl(1).text ?? "");

test("LOADNOTE-1: an unbound message window refuses the note and says why", async () => {
	const { noteGameStart } = await import("../src/GUIScripts/MessageWindow.js");
	// Before any game binds a pane there is no log to write into: the refusal is logged (rule 12).
	const lines = [];
	const { addLogWriter, toggleLogging } = await import("@gemrb-js/formats/core/Logging/Logging.js");
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (m) => lines.push(String(m?.message ?? m)), flush() {} });
	try {
		assert.equal(noteGameStart(true), false);
	} finally {
		toggleLogging(false);
	}
	assert.ok(
		lines.some((l) => l.includes("noteGameStart: the message window is not bound")),
		`got ${JSON.stringify(lines)}`,
	);
});

test("LOADNOTE-1: a new game says so once, and only into an empty log", { skip }, async () => {
	const eng = await boot();
	const msg = bindPane(eng);
	const { noteGameStart } = await import("../src/GUIScripts/MessageWindow.js");
	assert.equal(logOf(msg), "", "a fresh pane starts empty");
	assert.equal(noteGameStart(false), true);
	assert.equal(logOf(msg), "Game started.\n");
	// A second entry would be the port talking over the game: the line is said once.
	assert.equal(noteGameStart(false), false);
	assert.equal(logOf(msg), "Game started.\n");
});

test("LOADNOTE-1: a loaded save says the other line, and a campaign with words keeps them", {
	skip,
}, async () => {
	const eng = await boot();
	const msg = bindPane(eng);
	const { noteGameStart } = await import("../src/GUIScripts/MessageWindow.js");
	assert.equal(noteGameStart(true), true);
	assert.equal(logOf(msg), "Game loaded.\n");
	// Nothing is written over a log that already holds a line of the game's own.
	assert.equal(noteGameStart(true), false);
	assert.equal(logOf(msg), "Game loaded.\n");
	const second = bindPane(eng);
	second.getControl(1).appendText("Aerie: We should rest.\n");
	assert.equal(noteGameStart(true), false);
	assert.equal(logOf(second), "Aerie: We should rest.\n");
});
