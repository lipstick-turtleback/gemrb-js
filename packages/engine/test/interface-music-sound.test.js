// SPDX-License-Identifier: GPL-2.0-or-later
// Small Interface members: mouse scroll speed, music playlist table, sound
// channel volumes and the console focus check (Interface.cpp:924–992,3541–3549,4284–4289).

import assert from "node:assert/strict";
import test from "node:test";
import {
	disableMusicPlaylist,
	getMouseScrollSpeed,
	getMusicPlaylist,
	isConsoleWindowOpen,
	readMusicTable,
	readSoundChannelsTable,
	setMouseScrollSpeed,
} from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";

test("SetMouseScrollSpeed stores twice the option value (Interface.cpp:3541–3549)", () => {
	setMouseScrollSpeed(7);
	assert.equal(getMouseScrollSpeed(), 14);
});

test("the music playlist reads one column; out of range or disabled is '*' (Interface.cpp:924–992)", () => {
	const table = new Table("2DA V1.0\n*\nRESREF NAME\nDAY BG2DAY day\nNIGHT BG2NIGHT night\n");
	assert.equal(readMusicTable("songlist", 0, { loadTable: () => table }), true);
	// the list is the Interface member: appended rows follow any loaded earlier
	let first = 0;
	while (getMusicPlaylist(first) !== "BG2DAY") first++;
	assert.equal(getMusicPlaylist(first + 1), "BG2NIGHT");
	assert.equal(getMusicPlaylist(-1), "*", "size_t: a negative index is out of range");
	disableMusicPlaylist(first);
	assert.equal(getMusicPlaylist(first), "*");
	assert.equal(getMusicPlaylist(first + 1), "BG2NIGHT");
	assert.equal(readMusicTable("missing", 0, { loadTable: () => null }), false);
});

test("ReadSoundChannelsTable maps the IWD aliases and the VOLUME column (Interface.cpp:957–978)", () => {
	const table = new Table("2DA V1.0\n100\nVOLUME REVERB\nACTION 80 0\nSWING 70 0\nAMBIENT 60 1\n");
	const updated = [];
	const audioSettings = { updateChannel: (name, volume) => updated.push([name, volume]) };
	assert.equal(readSoundChannelsTable({ loadTable: () => table, audioSettings }), true);
	assert.deepEqual(updated, [
		["ACTIONS", 80],
		["SWINGS", 70],
		["AMBIENT", 60],
	]);
	assert.equal(readSoundChannelsTable({ loadTable: () => null, audioSettings }), false);
});

test("IsConsoleWindowOpen needs the WIN_CON window to hold focus (Interface.cpp:4284–4289)", async () => {
	const { WindowManager } = await import("../src/core/GUI/WindowManager.js");
	const { registerScriptableWindow } = await import("../src/core/GUI/GUIScriptInterface.js");
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	assert.equal(isConsoleWindowOpen(), false, "no console window");
	const manager = new WindowManager();
	const consoleWin = manager.makeWindow(new Region(0, 0, 100, 20));
	registerScriptableWindow(consoleWin, "WIN_CON", 0);
	const other = manager.makeWindow(new Region(0, 0, 50, 50));
	manager.focusWindow(other);
	assert.equal(isConsoleWindowOpen(), false, "open but not focused");
	manager.focusWindow(consoleWin);
	assert.equal(isConsoleWindowOpen(), true);
});
