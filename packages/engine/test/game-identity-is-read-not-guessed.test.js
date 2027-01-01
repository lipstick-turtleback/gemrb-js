// SPDX-License-Identifier: GPL-2.0-or-later
// A game's identity is read, or it is a guess — and a guess must not mount another game's data
// (AGENTS.md rule 15; COREGAME-3).
//
// Game-type detection falls back to `bg2` or `bg2ee` when an install carries no readable
// `engine.lua`: upstream leaves `auto` there and fails its module lookups loudly, while the port
// must keep booting to be useful. What it must not do is treat the placeholder as a fact, because
// the type then chooses the `override/<type>` and `unhardcoded/<type>` packs that sit above the
// game's own files (Interface.cpp:388–399). A classic IWD2 install has no `engine.lua` at all, so
// a guess would feed it BG2's tables as if they were its own.

import assert from "node:assert/strict";
import test from "node:test";
import { loadGemRBINI } from "../src/boot.js";
import {
	detectGameType,
	OVERRIDE_BY_TYPE,
	UNHARDCODED_BY_TYPE,
} from "../src/core/Resources/game-sources.js";
import { GUI_ART_SCALE_BY_TYPE, GUI_SCRIPT_GAME_DIR } from "../src/data/installations.js";
import {
	IWDEE_GUI_ART_SCALE,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
	UNHARDCODED_IWDEE,
} from "../src/data/unhardcoded/index.js";

/** A filesystem that holds exactly these names. */
const files = (...names) => ({ existsSync: (name) => names.includes(name) });

test("a type read from the config is not a guess", () => {
	const report = {};
	assert.equal(detectGameType(files("chitin.key"), { gameType: "iwd2" }, null, report), "iwd2");
	assert.equal(report.guessed, false);
});

test("a type read from engine.lua is not a guess", () => {
	for (const [lua, type] of [
		["engine_mode = 0", "bgee"],
		["engine_mode = 1", "bg2ee"],
		["engine_mode = 2", "iwdee"],
		["engine_mode = 3", "pstee"],
	]) {
		const report = {};
		const fs = {
			existsSync: (name) => ["engine.lua", "chitin.key"].includes(name),
			openSync: () => ({
				readSync: () => new TextEncoder().encode(lua),
				close() {},
				size: lua.length,
			}),
		};
		assert.equal(detectGameType(fs, {}, null, report), type, lua);
		assert.equal(report.guessed, false, `${type} was read`);
	}
});

test("a type with neither config nor engine.lua is a guess", () => {
	const report = {};
	assert.equal(detectGameType(files("chitin.key"), {}, null, report), "bg2");
	assert.equal(report.guessed, true, "nothing named it");
});

test("an engine.lua naming no known mode is a guess too", () => {
	const report = {};
	const lua = "engine_mode = 9";
	const fs = {
		existsSync: (name) => ["engine.lua", "chitin.key"].includes(name),
		openSync: () => ({
			readSync: () => new TextEncoder().encode(lua),
			close() {},
			size: lua.length,
		}),
	};
	assert.equal(detectGameType(fs, {}, null, report), "bg2ee");
	assert.equal(report.guessed, true, "a mode this heuristic does not know is no better than none");
});

test("an autodetect runner that answers is a read, not a guess", () => {
	const report = {};
	assert.equal(
		detectGameType(files("chitin.key"), {}, () => "how", report),
		"how",
	);
	assert.equal(report.guessed, false);
});

test("a caller that asks for no report still gets the type", () => {
	// The flag is an addition; every existing caller passes three arguments and must be unaffected.
	assert.equal(detectGameType(files("chitin.key")), "bg2");
	assert.equal(detectGameType(files("engine.lua"), { gameType: "bg2" }), "bg2");
});

test("the three EE installs share scripts but keep their own tables and art sizes", () => {
	for (const [mode, tables, scale] of [
		[0, UNHARDCODED_BGEE, undefined],
		[1, UNHARDCODED_BG2EE, undefined],
		[2, UNHARDCODED_IWDEE, IWDEE_GUI_ART_SCALE],
	]) {
		const bytes = new TextEncoder().encode(`engine_mode = ${mode}`);
		const type = detectGameType({
			...files("engine.lua"),
			openSync: () => ({ size: bytes.length, readSync: () => bytes, close() {} }),
		});
		assert.equal(GUI_SCRIPT_GAME_DIR[type], type === "iwdee" ? undefined : "bg2");
		assert.ok(UNHARDCODED_BY_TYPE[type] === tables, type);
		assert.ok(GUI_ART_SCALE_BY_TYPE[type] === scale, type);
		assert.ok(OVERRIDE_BY_TYPE[type]["itemtype.2da"], type);
	}
});

test("unknown game names cannot inherit a resource pack or script alias", () => {
	for (const type of ["constructor", "__proto__", "toString"]) {
		for (const index of [
			OVERRIDE_BY_TYPE,
			UNHARDCODED_BY_TYPE,
			GUI_SCRIPT_GAME_DIR,
			GUI_ART_SCALE_BY_TYPE,
		])
			assert.equal(index[type], undefined);
		const warnings = [];
		const ini = loadGemRBINI(type, {
			warning: (message) => warnings.push(message),
			message() {},
			getLevel: () => 0,
		});
		assert.ok(ini);
		assert.ok(warnings.length);
	}
});
