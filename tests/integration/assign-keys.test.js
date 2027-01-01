// SPDX-License-Identifier: GPL-2.0-or-later
// ASSIGNKEYS-1: the Assign Keys page over the real BG2:EE files, from the click to the next boot.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, isBindableKey, KEY_TABS, keySetting } from "@gemrb-js/engine";
import { resolveGUIScriptFunction } from "@gemrb-js/engine/plugins/GUIScript/ScriptModules.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const path = gameFolder("Baldur's Gate II Enhanced Edition/");
const code = (key) => key.charCodeAt(0);
const boot = (iniText = null) =>
	bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path, iniText },
		logger: quiet,
	});

test("every row of the page runs a function of the port", { skip }, async () => {
	const { keyMap, gameData } = await boot();
	const table = gameData.loadTable("keymap", true);
	for (const row of KEY_TABS.flat()) {
		assert.equal(keyMap.assign(row, 0), true, row);
		const [module, name] = [table.queryField(row, "MODULE"), table.queryField(row, "FUNCTION")];
		if (row === "Quick_Save" || row === "Quick_Load") continue; // boot runs these itself
		assert.ok(resolveGUIScriptFunction(module, name, "bg2ee"), `${row}: ${module}.${name}`);
	}
	assert.ok(KEY_TABS.every((tab) => tab.length <= 12));
});

test("changed keys are bound at once and at the next start", { skip }, async () => {
	const first = await boot();
	assert.equal(first.keyMap.lookupFunction("map").key, code("m"));
	first.guiScriptSvc().bindKeys(
		new Map([
			["Map", code("i")],
			["Inventory", code("m")],
			["Journal", 0],
		]),
	);
	assert.equal(first.keyMap.lookupFunction("map").key, code("i"), "two rows can trade keys");
	assert.equal(first.keyMap.lookupFunction("inventory").key, code("m"));
	const text = first.getConfigText();
	assert.match(text, /^\[Keys\]\nkey map = 105\n/imu);

	first.dictionary.clear(); // it belongs to the page, so a reload starts with an empty one
	const second = await boot(text);
	assert.equal(second.dictionary.get(keySetting("Map")), code("i"));
	assert.equal(second.keyMap.lookupFunction("i").function, "ToggleMapWindow");
	assert.equal(second.keyMap.lookupFunction("m").function, "ToggleInventoryWindow");
	assert.equal(second.keyMap.lookupFunction("j"), null);
	assert.equal(second.keyMap.lookupFunction("quick_save").key, code("q"), "the rest stays");
	second.dictionary.clear();
});

test("only keys the game reads through the keymap can be bound", () => {
	for (const key of ["a", ";", "/"]) assert.equal(isBindableKey(code(key)), true, key);
	for (const key of ["1", "0", "-", "=", " "]) assert.equal(isBindableKey(code(key)), false, key);
	assert.equal(isBindableKey(0x90), false, "a function key");
});
