/** Reads the icons out of the games, with the engine. Only `extract` does; the other commands read the file it writes (icon-file.js). */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { openHarness } from "../../tools/chu-harness.mjs";
import { itemIcons, slotSigns, spellIcons } from "../../tools/icon-shadow-sheet.mjs";
import { openExpansion } from "../../tools/open-expansion.mjs";
import { FIRST_GAME, MORE_GAMES } from "../settings.js";
import { unpack } from "./unpack.js";

const plainOf = (icons) =>
	icons.map(({ name, w, h, rgba }) => ({ name, w, h, rgba: Uint8Array.from(rgba) }));

const iconsOf = (name, engine) => ({
	name,
	items: plainOf(itemIcons(engine)),
	spells: plainOf(spellIcons(engine)),
	signs: plainOf(slotSigns(engine)),
});

/** Siege of Dragonspear is a zip inside the folder of Baldur's Gate, of 2 GB. Its items, spells, their icons and the signs are in these files. */
const EXPANSION = {
	name: "Siege of Dragonspear",
	zip: "dlc/sod-dlc.zip",
	files: [
		"mod.key",
		"data/SoDITM.bif",
		"data/SoDSPL.bif",
		"data/SoDBAMs.bif",
		"data/SoDUI.bif",
		"data/SODOVR.bif",
	],
};

async function readExpansion(engine, zip) {
	const folder = await mkdtemp(join(tmpdir(), "expansion-"));
	try {
		await unpack(zip, EXPANSION.files, folder);
		return iconsOf(EXPANSION.name, openExpansion(engine, folder));
	} finally {
		await rm(folder, { recursive: true });
	}
}

/** @returns {Promise<import("./icon-file.js").GameIcons[]>} the game, and its expansion if it has one */
async function readGame(root) {
	const { engine } = await openHarness({ root });
	const game = iconsOf(basename(root), engine);
	const zip = resolve(root, EXPANSION.zip);
	return existsSync(zip) ? [game, await readExpansion(engine, zip)] : [game];
}

/** The first game has to be there: the test is made from its icons. One of the others that is not there is left out. */
export async function extractIcons(
	log = console.log,
	{ first = FIRST_GAME, more = MORE_GAMES, read = readGame } = {},
) {
	const games = [];
	for (const root of [first, ...more]) {
		const name = basename(root);
		if (!existsSync(resolve(root, "chitin.key"))) {
			if (root === first) throw new Error(`${name} is not in ${root}`);
			log(`without the icons of ${name}: it is not in ${root}`);
			continue;
		}
		for (const game of await read(root)) {
			log(`${game.name}: ${game.items.length} items, ${game.spells.length} spells`);
			games.push(game);
		}
	}
	return games;
}
