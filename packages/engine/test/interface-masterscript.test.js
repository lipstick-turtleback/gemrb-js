// Interface::UpdateMasterScript (Interface.cpp:2653–2674) + GlobalScript /
// WorldMapName stores (Interface.h:370–371) + GemRB.SetMasterScript
// (GUIScript.cpp:1506–1516): the master script lands on scratch OVERRIDE (0),
// the worldmap pair reloads through the injected loader.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	getGlobalScript,
	getWorldMap,
	getWorldMapNames,
	setMasterScript,
	updateMasterScript,
} from "../src/core/Interface.js";
import { addLogWriter, toggleLogging } from "../src/core/Logging/Logging.js";
import { SCR } from "../src/core/Scriptable/Scriptable.js";

test("UpdateMasterScript arms the game script on SCR_OVERRIDE (:2655, Game.cpp:72)", () => {
	const calls = [];
	const game = { setScript: (name, scratch) => calls.push({ name, scratch }) };
	updateMasterScript({ game, loadWorldMap: () => null });
	assert.equal(calls[0].name, "BALDUR"); // Interface.h:370 default
	assert.equal(calls[0].scratch, SCR.OVERRIDE); // 0 — not SCR_DEFAULT!
});

test("SetMasterScript stores the script and both worldmap refs (:1510–1515)", () => {
	const calls = [];
	const game = { setScript: (name, scratch) => calls.push({ name, scratch }) };
	setMasterScript("WTASIGHT", "WM1", "WM2", { game, loadWorldMap: () => ({ tag: "wmp" }) });
	assert.equal(getGlobalScript(), "WTASIGHT");
	assert.deepEqual(getWorldMapNames(), ["WM1", "WM2"]);
	assert.equal(calls[0].name, "WTASIGHT");
	assert.equal(getWorldMap().tag, "wmp"); // the loader's array became the live map
});

test("a failed worldmap reload is logged, the live map stays (:2662–2668)", () => {
	toggleLogging(true);
	const logs = [];
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	const before = getWorldMap();
	setMasterScript("BALDUR", "WMX", "", { loadWorldMap: () => null });
	assert.ok(logs.some((l) => l.includes("could not load world map")));
	assert.equal(getWorldMap(), before);
});

test("no loader injected logs a debug refusal (rule 12)", () => {
	toggleLogging(true);
	const logs = [];
	addLogWriter({
		writeLogMessage: (m) => logs.push(typeof m === "string" ? m : (m.message ?? "")),
		flush: () => {},
	});
	updateMasterScript({ game: null });
	assert.ok(logs.some((l) => l.includes("no worldmap loader")));
});
