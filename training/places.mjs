/** Where things are. The commands run in this folder, the games and the network of the game are in the project around it. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { DEFAULT_GAME_ROOT, openHarness } from "../tools/chu-harness.mjs";

const PROJECT = resolve(import.meta.dirname, "..");
/** What the training reads and writes, and TensorFlow.js. Made from the games' art, so not in git. */
export const DATA = resolve(import.meta.dirname, "_data_");
/** The network that the game uses. */
export const IN_GAME = resolve(PROJECT, "apps/game/networks/shadow-finder.bin");
/**
 * More games to learn from, painted in the same style, each in a folder of its own. Others need a look first: do the rules find their
 * shadows? One that is not there is left out.
 */
export const MORE_GAMES = ["_blobs_/Icewind Dale Enhanced Edition"].map((path) =>
	resolve(PROJECT, path),
);
/** The engine with the files of Baldur's Gate II, or of the game in the folder `root`. */
export const openGame = (root = resolve(PROJECT, DEFAULT_GAME_ROOT)) => openHarness({ root });
