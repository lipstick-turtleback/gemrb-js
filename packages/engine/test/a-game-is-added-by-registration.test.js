// SPDX-License-Identifier: GPL-2.0-or-later
// A game is its entry in the installation registry, its scripts folder and its profile, and the shared engine
// names none (mechanics/runtime/per-game-corrections.md#to-add-a-game).
import assert from "node:assert/strict";
import test from "node:test";
import { profileFor } from "@gemrb-js/game-profiles";
import {
	GUI_SCRIPT_GAME_DIR,
	OVERRIDE_BY_TYPE,
	UNHARDCODED_BY_TYPE,
} from "../src/data/installations.js";
import { GAME_MODULES, SHARED_MODULES } from "../src/GUIScripts/modules.js";
import {
	hasOwnGuiScript,
	resolveGUIScriptFunction,
	resolveGuiScriptModule,
} from "../src/plugins/GUIScript/ScriptModules.js";

const TYPES = Object.keys(UNHARDCODED_BY_TYPE);

test("every registered game has its tables, its overrides and a Start script", () => {
	assert.deepEqual(TYPES, Object.keys(OVERRIDE_BY_TYPE));
	for (const type of TYPES) {
		assert.ok(UNHARDCODED_BY_TYPE[type]["gemrb.ini"], `${type} has a gemrb.ini`);
		assert.equal(typeof resolveGUIScriptFunction("Start", "OnLoad", type), "function", type);
		assert.ok(profileFor(type).corrections instanceof Set, type);
	}
});

test("a folder of scripts belongs to a registered game", () => {
	const folders = new Set(TYPES.map((type) => GUI_SCRIPT_GAME_DIR[type] ?? type));
	for (const folder of Object.keys(GAME_MODULES)) assert.ok(folders.has(folder), folder);
});

test("a game of its own folder replaces the shared script, and keeps the others", () => {
	const Start = { onLoad: () => "new" };
	const overlay = { newgame: { Start } };
	assert.equal(resolveGuiScriptModule("newgame", "Start", overlay), Start);
	assert.equal(resolveGuiScriptModule("newgame", "GUIINV", overlay), SHARED_MODULES.GUIINV);
	assert.equal(resolveGuiScriptModule("bg2", "Start", overlay), SHARED_MODULES.Start);
});

test("IWD:EE has its own start and party windows, shares the others, and has none of IWD2", () => {
	assert.deepEqual(Object.keys(GAME_MODULES.iwdee).sort(), ["PartyFormation", "Start"]);
	for (const name of Object.keys(SHARED_MODULES))
		assert.equal(hasOwnGuiScript("iwdee", name), name in GAME_MODULES.iwdee, name);
});

test("fonts of a game come from its profile", () => {
	for (const type of ["bg2ee", "bgee", "iwdee"]) {
		assert.deepEqual(profileFor(type).faceSizes, { REALMS: 28 }, type);
		assert.deepEqual(
			profileFor(type).extraFonts.map((font) => font.resref),
			["LOGTEXT", "LOGNAME", "LABEL", "QUESTION"],
			type,
		);
	}
	assert.equal(profileFor("iwd2").smoothLetters, true);
	assert.equal(profileFor("bg2").extraFonts, undefined);
	for (const type of ["bg2ee", "bgee", "iwdee", "pstee"])
		for (const id of ["PALTURN-1", "LOGOPEN-1"])
			assert.ok(profileFor(type).corrections.has(id), `${type} ${id}`);
});
