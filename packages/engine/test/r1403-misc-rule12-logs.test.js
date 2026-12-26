// r1403 — rule-12 batch: five more upstream logs restored (all were silent early-returns):
//  - AreaAnimation::InitAnimation: "Cannot load animation: {}" (AreaAnimation.cpp:55)
//    and "Will not load empty animation: {}" (:61)
//  - Game::GetXPFromCR: "Cannot find moncrate.2da!" (Game.cpp:1211–1214)
//  - Item::GetCastingDistance: "Cannot retrieve item header!!! required header: {},
//    maximum: {}" (Item.cpp:248–250)
//  - KeyMap::InitializeKeyMap: "There is no '{}' file..." (KeyMap.cpp:32–34) and
//    "Ignoring key {}" (:69–70)
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { AreaAnimation } from "../src/core/AreaAnimation.js";
import { Game } from "../src/core/Game.js";
import { KeyMap } from "../src/core/KeyMap.js";
import { Table } from "../src/index.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1403 InitAnimation: missing BAM / empty cycle list log the upstream ERRORs (AreaAnimation.cpp:55/:61)", () => {
	const missing = capture(() => {
		const a = new AreaAnimation(null, { getFactoryResource: () => null });
		a.BAM = "NOPEBAM";
		a.initAnimation();
		return a;
	});
	assert.ok(
		missing.lines.some(
			(l) => l.startsWith("ERROR [Map]") && l.includes("Cannot load animation: NOPEBAM"),
		),
		`got: ${JSON.stringify(missing.lines)}`,
	);
	const empty = capture(() => {
		const a = new AreaAnimation(null, { getFactoryResource: () => ({ getCycleCount: () => 0 }) });
		a.BAM = "EMPTYBAM";
		a.initAnimation();
		return a;
	});
	assert.ok(
		empty.lines.some(
			(l) => l.startsWith("ERROR [Map]") && l.includes("Will not load empty animation: EMPTYBAM"),
		),
		`got: ${JSON.stringify(empty.lines)}`,
	);
});

test("r1403 GetXPFromCR: missing moncrate.2da logs ERROR (Game.cpp:1211–1214)", () => {
	const { lines, result } = capture(() => Game.prototype.getXPFromCR.call({ crtable: null }, 5));
	assert.equal(result, 0);
	assert.ok(
		lines.some((l) => l.startsWith("ERROR [Game]") && l.includes("Cannot find moncrate.2da!")),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1403 Item::GetCastingDistance: missing ext header logs ERROR (Item.cpp:248–250)", () => {
	const item = new Item();
	item.extHeaders = []; // maximum 0
	const { lines, result } = capture(() => item.getCastingDistance(2));
	assert.equal(result, 0);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [Item]") &&
				l.includes("Cannot retrieve item header!!! required header: 2, maximum: 0"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1403 InitializeKeyMap: missing ini logs 'There is no … file'; bad key logs 'Ignoring key' (KeyMap.cpp:32/:69)", () => {
	const kmtable = new Table(
		"2DA V1.0\n*\nMODULE\tFUNCTION\tGROUP\nDefault\tGUIMAIN\tOnLoad\t0\n",
		"key",
	);
	const noIni = capture(() =>
		new KeyMap({ loadTable: () => kmtable, getIniLines: () => null }).initializeKeyMap(
			"key.ini",
			"key",
		),
	);
	assert.equal(noIni.result, false);
	assert.ok(
		noIni.lines.some(
			(l) => l.startsWith("WARNING [KeyMap]") && l.includes("There is no 'key.ini' file..."),
		),
		`got: ${JSON.stringify(noIni.lines)}`,
	);

	const km = new KeyMap({
		loadTable: () => kmtable,
		getIniLines: () => ["open = win1", "close = x"],
	});
	const bad = capture(() => km.initializeKeyMap("key.ini", "key"));
	assert.equal(bad.result, true);
	assert.ok(
		bad.lines.some((l) => l.startsWith("WARNING [KeyMap]") && l.includes("Ignoring key win1")),
		`got: ${JSON.stringify(bad.lines)}`,
	);
	assert.ok(km.keymap.get("x"), "the valid single-char key still maps");
});
