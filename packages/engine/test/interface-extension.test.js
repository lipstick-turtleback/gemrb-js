// Interface::SavedExtension / ProtectedExtension (Interface.cpp:3044–3081) at the
// canonical home: save priority by the suffix from the FIRST dot (case-
// insensitive), and never-save for executables/libraries.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameData } from "../src/core/GameData.js";
import { protectedExtension, savedExtension } from "../src/core/Interface.js";

test("SavedExtension priorities (:3052–3067)", () => {
	for (const ext of [".are", ".sto", ".wmp", ".blb"]) assert.equal(savedExtension(`file${ext}`), 2);
	for (const ext of [".tot", ".toh"]) assert.equal(savedExtension(`file${ext}`), 1);
	assert.equal(savedExtension("file.txt"), 0);
	assert.equal(savedExtension("noext"), 0);
	assert.equal(savedExtension("FILE.ARE"), 2); // stricmp
	assert.equal(savedExtension("x.are.bak"), 0); // suffix measured from the FIRST dot
});

test("ProtectedExtension refuses executables (:3069–3081)", () => {
	assert.equal(protectedExtension("game.exe"), true);
	assert.equal(protectedExtension("lib.DLL"), true);
	assert.equal(protectedExtension("thing.so"), true);
	assert.equal(protectedExtension("thing.are"), false);
	assert.equal(protectedExtension("noext"), false);
});

test("GameData no longer mirrors the extension law (canonical home: Interface.js, r1148)", () => {
	const gd = new GameData({});
	assert.equal(gd.savedExtension, undefined);
	assert.equal(gd.protectedExtension, undefined);
});
