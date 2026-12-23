// SPDX-License-Identifier: GPL-2.0-or-later
// Every prepared moment builds, saves and comes back the same. This is also the widest
// save/load round trip in the suite: 26 places and party states through the engine's own writer.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extToType, IE } from "@grb/engine";
import { bootOnSaves, loadDebugSave } from "../../tools/debug-saves.mjs";
import { SAVE_RECIPES } from "./debug-save-recipes.js";
import {
	buildMoment,
	captureSave,
	findDebugSave,
	findRecipe,
	recipeWorldMap,
	snapshotGame,
} from "./debug-saves.js";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("there are 20 to 30 prepared moments, each with its own id and a purpose", () => {
	assert.ok(SAVE_RECIPES.length >= 20 && SAVE_RECIPES.length <= 30, `${SAVE_RECIPES.length}`);
	assert.equal(new Set(SAVE_RECIPES.map((r) => r.id)).size, SAVE_RECIPES.length);
	for (const { id, about, area, party } of SAVE_RECIPES) {
		assert.match(id, /^[a-z-]+$/);
		assert.ok(about && area && party.length > 0 && party.length <= 6, id);
	}
	assert.equal(recipeWorldMap(findRecipe("tob-saradush")), "WORLDM25");
	assert.equal(recipeWorldMap(findRecipe("slums")), "WORLDMAP");
});

test("an unknown moment is refused by name", () => {
	assert.throws(() => findRecipe("nowhere"), /debug save nowhere: unknown; choose one of /);
});

test("BG2:EE: every prepared moment survives save and load unchanged", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-debug-saves-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const eng = await bootOnSaves(root, { logger: quiet });
	t.after(() => eng.close?.());

	for (const recipe of SAVE_RECIPES) {
		await buildMoment(eng, recipe);
		const before = snapshotGame(eng, recipe);
		captureSave(eng, recipe.id);
		assert.ok(findDebugSave(eng, recipe.id), `${recipe.id} is listed`);
		await loadDebugSave(eng, root, recipe.id);
		const after = snapshotGame(eng, recipe);

		// The moment is the one asked for, not merely one that came back.
		assert.equal(before.area, recipe.area, recipe.id);
		assert.equal(before.gold, recipe.gold ?? 1000, recipe.id);
		assert.equal(before.party.length, recipe.party.length, recipe.id);
		for (const pc of eng.game.pcs)
			assert.ok(
				eng.gameData.exists(pc.SmallPortrait, extToType("bmp"), true),
				`${recipe.id}: ${pc.getName()} has the portrait ${pc.SmallPortrait}`,
			);
		assert.deepEqual(before.globals, Object.entries(recipe.globals ?? {}), recipe.id);
		assert.deepEqual(before.areaVars, Object.entries(recipe.areaVars ?? {}), recipe.id);
		for (const [i, pc] of after.party.entries()) {
			// Poison hurts at each refresh on a whole second (FXOpcodes.cpp:2016), and loading
			// refreshes, so a poisoned member comes back a little weaker.
			if (!(pc.state & IE.STATE_POISONED)) continue;
			assert.ok(pc.hp <= before.party[i].hp, `${recipe.id}: ${pc.name}`);
			pc.hp = before.party[i].hp;
		}
		assert.deepEqual(after, before, recipe.id);
	}

	const states = findRecipe("status-effects");
	await buildMoment(eng, states);
	const state = (i) => eng.game.pcs[i].getStat(IE.IE_STATE_ID) >>> 0;
	assert.ok(state(0) & IE.STATE_HASTED, "hasted");
	assert.ok(state(2) & IE.STATE_BLIND, "blind");
	assert.ok(state(3) & IE.STATE_CONFUSED, "confused");
	assert.ok(state(4) & IE.STATE_SLOWED, "slowed");

	const slots = eng.getSaveGames().length;
	captureSave(eng, "slums");
	assert.equal(eng.getSaveGames().length, slots, "the same name replaces its slot");
});
