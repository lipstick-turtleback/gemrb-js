// SPDX-License-Identifier: GPL-2.0-or-later
// The prepared moments of Icewind Dale II. A file of its own, for two games in one process reach the memory ceiling.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { buildMoment, captureSave, findDebugSave, snapshotGame } from "../src/debug-saves.js";
import { IWD2_RECIPES } from "../src/iwd2-recipes.js";
import { bootOnSaves, loadDebugSave } from "../src/node.js";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

const IWD2 = gameFolder("Icewind Dale II");
test("Icewind Dale II: a ready party stands in every prepared moment, in a save of the game's own kind", {
	skip: skip || (!existsSync(IWD2) && "Icewind Dale II is not here"),
}, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-debug-saves-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const eng = await bootOnSaves(root, { game: IWD2, logger: quiet });
	t.after(() => eng.close?.());
	for (const recipe of IWD2_RECIPES) {
		await buildMoment(eng, recipe);
		const before = snapshotGame(eng, recipe);
		captureSave(eng, recipe.id);
		// The page looks for the save in the game's own folder, and found none in `save`.
		assert.match(findDebugSave(eng, recipe.id).getPath(), /^mpsave[/]/, recipe.id);
		await loadDebugSave(eng, root, recipe.id);
		const after = snapshotGame(eng, recipe);
		assert.equal(after.area, recipe.area, recipe.id);
		assert.deepEqual(
			after.party.map(({ name, slot }) => [name, slot]),
			["Sheris", "Geldin", "Khatja", "Laeris", "Vraedna", "Kylie"].map((name, i) => [name, i + 1]),
			recipe.id,
		);
		assert.deepEqual(
			after.party.map(({ items }) => items),
			before.party.map(({ items }) => items),
		);
	}
});
