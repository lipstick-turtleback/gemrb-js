/**
 * Lays an expansion over a game that is open, as the original game does with Siege of Dragonspear: what its own key names comes from
 * its archives, all else from the game.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { keyIndexView } from "@gemrb-js/engine/core/Resources/game-sources.js";

/**
 * @param {object} engine of `openHarness`
 * @param {string} folder with `mod.key` and the archives below it, as the key names them
 * @returns {object} the engine, but its `key` lists only what the expansion brings
 */
export function openExpansion(engine, folder) {
	const config = { GamePath: folder, GameDataPath: "data", CD: [] };
	const { searchPath } = engine.scheduler.rm;
	const KeyReader = searchPath.find((one) => one.getDescription() === "chitin.key").constructor;
	const source = new KeyReader(config, () => {}); // it misses each archive that was not unpacked: a read of one says so below
	if (!source.open(`${folder}/mod.key`, "mod.key"))
		throw new Error(`${folder}/mod.key cannot be read`);
	source.log = (level, text) => console.log(`${level}: ${text}`);
	searchPath.unshift(source);
	return { ...engine, key: keyIndexView(source) };
}
