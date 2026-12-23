// SPDX-License-Identifier: GPL-2.0-or-later
// The engine gallery: its scene list, its page and its pictures say the same thing.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SAVE_RECIPES } from "../../../apps/game/debug-save-recipes.js";
import { GALLERY, picturesOf, readScenes, writePictures } from "../../../tools/engine-gallery.mjs";

const all = readScenes(readFileSync(join(GALLERY, "scenes.json"), "utf8"));
const scenes = all.filter((scene) => !scene.film);

test("every scene starts from a prepared save and has its picture", () => {
	const saves = new Set(SAVE_RECIPES.map(({ id }) => id));
	for (const { id, scenario } of all) assert.ok(saves.has(scenario), `${id}: no save ${scenario}`);
	for (const { id } of picturesOf(scenes)) {
		assert.ok(existsSync(join(GALLERY, `${id}.webp`)), `${id}: no picture`);
	}
});

test("no picture is left without its scene", () => {
	const ids = new Set(picturesOf(scenes).map(({ id }) => id));
	const pictures = readdirSync(GALLERY).filter((name) => name.endsWith(".webp"));
	assert.deepEqual(
		pictures.filter((name) => !ids.has(name.slice(0, -5))),
		[],
	);
});

test("the page lists the scenes as they are now", () => {
	const readme = readFileSync(join(GALLERY, "README.md"), "utf8");
	assert.equal(writePictures(readme, scenes), readme);
});

test("a scene the runner cannot take is refused with its reason", () => {
	const scene = { id: "a", group: "g", title: "t", scenario: "s", shader: "fsr", window: [1, 1] };
	const read = (...list) => readScenes(JSON.stringify({ scenes: list }));
	assert.equal(read(scene).length, 1);
	assert.throws(() => read(scene, scene), /listed twice/);
	assert.throws(() => read({ ...scene, steps: [{ dance: 1 }] }), /unknown step/);
	assert.throws(() => read({ ...scene, steps: [{ wait: 1, key: "i" }] }), /unknown step/);
	assert.throws(() => read({ ...scene, window: undefined }), /no window/);
	assert.throws(() => read({ ...scene, id: "../a" }), /bad scene id/);
	assert.throws(() => read({ ...scene, film: { seconds: 600 } }), /not 1 to 30/);
	const film = { seconds: 5, steps: [{ dance: 1 }] };
	assert.throws(() => read({ ...scene, film }), /unknown step/);
	const shots = [{ id: "b", title: "t" }];
	const steps = [{ shoot: "b" }];
	assert.deepEqual(
		picturesOf(read({ ...scene, shots, steps })).map(({ id }) => id),
		["b", "a"],
	);
	assert.throws(() => read({ ...scene, shots }), /never shoots 'b'/);
	assert.throws(() => read({ ...scene, steps }), /no shot 'b'/);
	assert.throws(() => read({ ...scene, shots: [{ id: "a", title: "t" }], steps }), /listed twice/);
});
