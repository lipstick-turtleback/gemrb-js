// Prepared moments in Node.js. The recipes are committed; the saves they make hold game data, so they are built from the
// local install and stay out of git (rule 2).
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { ArchiveFilesystem, bootEngine } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { buildMoment, captureSave, findDebugSave, findRecipe } from "./debug-saves.js";

export const BG2EE = gameFolder("Baldur's Gate II Enhanced Edition");

/** Links the files of an install into `root`, which gets a save folder of its own. */
export function linkInstall(root, game) {
	if (existsSync(join(root, "save"))) return;
	// Icewind Dale II keeps its saves in `mpsave`
	for (const own of ["save", "mpsave"]) mkdirSync(join(root, own), { recursive: true });
	for (const name of readdirSync(game))
		if (!/^(mp)?save$/i.test(name)) symlinkSync(join(game, name), join(root, name));
}

/**
 * An engine on the install with a save folder of its own: the install's files are linked, never
 * written, and the player's own saves are not visible.
 * @param {string} root where the links and the `save` folder go; reused when it exists
 * @param {{ game?: string }} [options] the install; the others go to `bootEngine`
 */
export async function bootOnSaves(root, { game = BG2EE, ...options } = {}) {
	linkInstall(root, game);
	return bootEngine({
		filesystem: new ArchiveFilesystem(new NodeFilesystem(root)), // with its expansion, as in the page
		compression: nodeCompression,
		config: { gamePath: root },
		userProfilePath: "", // the player's own portraits and overrides stay out as well (OWNFOLDER-1)
		...options,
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
		return file && new Uint8Array(readFileSync(join(dir, file)));
	};
	// Only the original games have the world map beside the save.
	await eng.loadSavedGame({ gam: read(".gam"), sav: read(".sav"), wmp: read(".wmp") });
	return recipe;
}
