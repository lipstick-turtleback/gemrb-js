// SPDX-License-Identifier: GPL-2.0-or-later
// Random fights: a number gives the same fight every time, and the game can build, save and load it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bootOnSaves, loadDebugSave } from "../../tools/debug-saves.mjs";
import { buildMoment, captureSave, findRecipe } from "./debug-saves.js";
import { BANDS, randomFight } from "./random-fights.js";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("a number is the same fight every time, and different numbers differ", () => {
	assert.deepEqual(randomFight(17), randomFight(17));
	assert.deepEqual(findRecipe("fight-17"), randomFight(17));
	const many = Array.from({ length: 300 }, (_, seed) => randomFight(seed));
	assert.ok(new Set(many.map(({ about }) => about)).size > 150);
	assert.equal(new Set(many.map(({ area }) => area)).size, 7, "every ground is used");
	const met = new Set(many.flatMap(({ enemies }) => enemies.map(({ ref }) => ref)));
	assert.deepEqual(
		BANDS.flatMap(({ of }) => of).filter((ref) => !met.has(ref)),
		[],
		"every enemy turns up",
	);
	const worn = new Set(
		many.flatMap(({ party }) => party.flatMap((m) => m.items.map((i) => i.ref))),
	);
	assert.ok(worn.size >= 90, `${worn.size} different items`);
});

test("BG2:EE: a fight keeps its people, their gear and its enemies through save and load", {
	skip,
}, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-fights-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const eng = await bootOnSaves(root, { logger: quiet });
	t.after(() => eng.close?.());
	for (const seed of [25, 29]) {
		const recipe = randomFight(seed);
		await buildMoment(eng, recipe);
		captureSave(eng, recipe.id);
		await loadDebugSave(eng, root, recipe.id);
		const { pcs } = eng.game;
		assert.equal(pcs.length, recipe.party.length);
		for (const [i, { items }] of recipe.party.entries())
			for (const { ref } of items)
				assert.ok(pcs[i].inventory.hasItem(ref, 0), `${recipe.id}: member ${i} has ${ref}`);
		const area = eng.game.getMap(recipe.area, true);
		const others = area.actors.filter((actor) => !actor.InParty);
		assert.equal(others.length, recipe.enemies.length, `${recipe.id}: nobody but its enemies`);
	}
});
