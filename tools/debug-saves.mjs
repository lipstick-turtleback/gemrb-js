// SPDX-License-Identifier: GPL-2.0-or-later
// Debug saves on the command line and for Node tests. The recipes are committed; the saves they
// make hold game data, so they are built from the local install and stay under grb-tmp/ (rule 2).
//
//   npm run saves -- list
//   npm run saves -- build [id…]     every recipe when no id is given
//   npm run saves -- show <id>       load the save (built when missing) and print what is in it

import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bootEngine } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { SAVE_RECIPES } from "../apps/game/debug-save-recipes.js";
import {
	buildMoment,
	captureSave,
	findDebugSave,
	findRecipe,
	snapshotGame,
} from "../apps/game/debug-saves.js";

const repo = fileURLToPath(new URL("..", import.meta.url));
export const BG2EE = gameFolder("Baldur's Gate II Enhanced Edition");

/**
 * An engine on the install with a save folder of its own: the install's files are linked, never
 * written, and the player's own saves are not visible.
 * @param {string} root where the links and the `save` folder go; reused when it exists
 */
export async function bootOnSaves(root, { game = BG2EE, logger, getMilliseconds } = {}) {
	if (!existsSync(join(root, "save"))) {
		mkdirSync(join(root, "save"), { recursive: true });
		for (const name of readdirSync(game))
			if (name.toLowerCase() !== "save") symlinkSync(join(game, name), join(root, name));
	}
	return bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		...(logger ? { logger } : {}),
		...(getMilliseconds ? { getMilliseconds } : {}),
	});
}

/** Build a prepared moment and write its save. */
export async function writeDebugSave(eng, id) {
	const recipe = findRecipe(id);
	await buildMoment(eng, recipe);
	return captureSave(eng, recipe.id);
}

/** Load a prepared save through the engine's own load path, building it first when it is missing. */
export async function loadDebugSave(eng, root, id) {
	const recipe = findRecipe(id);
	if (!findDebugSave(eng, recipe.id)) await writeDebugSave(eng, recipe.id);
	const dir = join(root, findDebugSave(eng, recipe.id).getPath());
	const read = (extension) => {
		const file = readdirSync(dir).find((name) => name.toLowerCase().endsWith(extension));
		return new Uint8Array(readFileSync(join(dir, file)));
	};
	await eng.loadSavedGame({ gam: read(".gam"), sav: read(".sav") });
	return recipe;
}

async function main([command = "list", ...ids]) {
	if (command === "list") {
		for (const { id, about } of SAVE_RECIPES) console.log(`${id.padEnd(18)} ${about}`);
		return;
	}
	if (command !== "build" && !(command === "show" && ids.length === 1))
		throw new Error("usage: npm run saves -- list | build [id…] | show <id>");
	for (const id of ids) findRecipe(id);
	const root = join(repo, "grb-tmp/debug-saves");
	const eng = await bootOnSaves(root, { game: resolve(process.env.GRB_DEV_GAME ?? BG2EE) });
	if (command === "show") {
		const recipe = await loadDebugSave(eng, root, ids[0]);
		console.log(JSON.stringify(snapshotGame(eng, recipe), null, "\t"));
		return;
	}
	for (const id of ids.length ? ids : SAVE_RECIPES.map((recipe) => recipe.id)) {
		await writeDebugSave(eng, id);
		console.log(`saved ${id} in ${join(root, findDebugSave(eng, id).getPath())}`);
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		await main(process.argv.slice(2));
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
