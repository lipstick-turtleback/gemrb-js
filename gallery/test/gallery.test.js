// SPDX-License-Identifier: GPL-2.0-or-later
// The engine gallery: its scene list, its page and its pictures say the same thing.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BG1_RECIPES, IWD2_RECIPES, IWDEE_RECIPES, SAVE_RECIPES } from "@gemrb-js/scenarios";
import {
	GALLERY,
	pictureFile,
	picturesOf,
	readGallery,
	readScenes,
	writePictures,
} from "../src/scenes.js";

const all = readGallery();
const scenes = all.filter((scene) => !scene.film);

test("every scene starts from a prepared save of its own game and has its picture", () => {
	const saves = {
		"Baldur's Gate II Enhanced Edition": new Set(SAVE_RECIPES.map(({ id }) => id)),
		"Baldur's Gate Enhanced Edition": new Set(BG1_RECIPES.map(({ id }) => id)),
		"Icewind Dale Enhanced Edition": new Set(IWDEE_RECIPES.map(({ id }) => id)),
		"Icewind Dale II": new Set(IWD2_RECIPES.map(({ id }) => id)),
	};
	for (const { id, game, scenario } of all)
		assert.ok(saves[game]?.has(scenario), `${id}: no save ${scenario} of ${game}`);
	for (const picture of picturesOf(scenes))
		assert.ok(
			existsSync(join(GALLERY, "pictures", pictureFile(picture))),
			`${picture.id}: no picture`,
		);
});

test("no picture is left without its scene", () => {
	const files = new Set(picturesOf(scenes).map(pictureFile));
	const pictures = readdirSync(join(GALLERY, "pictures"), { recursive: true })
		.map((name) => name.replaceAll("\\", "/"))
		.filter((name) => name.endsWith(".webp"));
	assert.deepEqual(
		pictures.filter((name) => !files.has(name)),
		[],
	);
});

test("the page lists the scenes as they are now", () => {
	const readme = readFileSync(join(GALLERY, "README.md"), "utf8");
	assert.equal(writePictures(readme, scenes), readme);
});

test("a scene the runner cannot take is refused with its reason", () => {
	const scene = { id: "a", group: "g", title: "t", scenario: "s", shader: "fsr", window: [1, 1] };
	const read = (...list) => readScenes(JSON.stringify({ game: "G", scenes: list }));
	assert.equal(read(scene).length, 1);
	assert.equal(read(scene)[0].game, "G");
	assert.throws(() => readScenes(JSON.stringify({ scenes: [scene] })), /names no game/);
	const taken = new Set(["a"]);
	const other = JSON.stringify({ game: "G", scenes: [scene] });
	assert.throws(() => readScenes(other, taken), /listed twice/, "in the file of another game");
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
