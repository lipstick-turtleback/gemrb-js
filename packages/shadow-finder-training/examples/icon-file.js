/** The file with the icons of all games: once it is there, no command needs the games any more. It holds their art, so it stays out of git. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { deserialize, serialize } from "node:v8";
import { gunzipSync, gzipSync } from "node:zlib";
import { writeWhole } from "../learning/network-file.js";
import { ICONS, shown } from "../settings.js";

/**
 * @typedef {{name: string, w: number, h: number, rgba: Uint8Array}} Icon
 * @typedef {{name: string, items: Icon[], spells: Icon[], signs: Icon[]}} GameIcons
 */

/** @param {GameIcons[]} games the first one is the game that is tested on */
export const writeIcons = (games, path = ICONS) => writeWhole(path, gzipSync(serialize(games)));

/** Those of `games`, and after them the ones that only `before` has: a game that was deleted keeps its icons. */
export const keepOthers = (games, before) => {
	const names = new Set(games.map(({ name }) => name));
	return [...games, ...before.filter(({ name }) => !names.has(name))];
};

/**
 * The signs that are carved into empty slots and buttons: an amulet, boots, a helmet. The files of the same group also hold the gears and the
 * dial of the clock, empty slots, text cursors and formations. These are no icons, and nothing is to be learned from them.
 */
const SIGN =
	/^STON(AMUL|ARM|BELT|BOOT|CLOK|FORM|GLET|HELM|ITEM|QUIV|RING|SHIL|SONG|SPEC|SPEL|WEAP)(#|$)/i;
/** @param {string} name of a file, or of a picture in one: "STONHELM#0" */
export const isSign = (name) => SIGN.test(name);
export const onlySigns = (pictures) => pictures.filter(({ name }) => isSign(name));

/** @returns {Promise<GameIcons[]>} */
export async function readIcons(path = ICONS) {
	if (!existsSync(path))
		throw new Error(`there is no ${shown(path)}: run "node --run extract" first`);
	const games = deserialize(gunzipSync(await readFile(path)));
	// what is read shares one large buffer: each picture gets its own, or one would keep all of them
	const own = (icons) => icons.map((icon) => ({ ...icon, rgba: Uint8Array.from(icon.rgba) }));
	return games.map(({ name, items, spells, signs }) => ({
		name,
		items: own(items),
		spells: own(spells),
		signs: own(onlySigns(signs)),
	}));
}
