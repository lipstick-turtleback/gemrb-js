/**
 * `npm run icons`: every icon of all games, marked as one with a shadow or without, on pages to look through and in a table. Where the
 * network in the game and the rules disagree, the icon is on pages of its own. The pages hold the games' art, so they never go into git.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { readIcons } from "../examples/icon-file.js";
import { folderOf, gamePages, iconTable, isDoubtful, markIcons } from "../reports/game-icons.js";
import { writeAnew } from "../reports/numbered-pages.js";
import { IN_GAME, OUTPUT, readArguments, run, shown } from "../settings.js";

await run(async (argv) => {
	readArguments(argv, {});
	const marked = await markIcons(await readIcons(), IN_GAME);
	const games = [...new Set(marked.map(({ game }) => game))];
	const pages = Object.fromEntries(
		games.flatMap((game) =>
			Object.entries(gamePages(marked, game)).map(([name, page]) => [
				`${folderOf(game)}/${name}`,
				page,
			]),
		),
	);
	const folder = resolve(OUTPUT, "icons");
	const files = await writeAnew(folder, pages);
	const table = resolve(folder, "icons.csv");
	await writeFile(table, iconTable(marked));
	const own = (game) =>
		marked.filter((one) => (!game || one.game === game) && !one.sameAs && !one.isEmpty);
	const row = (game) => {
		const [sure, doubtful] = [false, true].map((is) =>
			own(game).filter((one) => isDoubtful(one) === is),
		);
		return {
			"with a shadow": sure.filter(({ mask }) => mask).length,
			"without one": sure.filter(({ mask }) => !mask).length,
			"in doubt": doubtful.length,
		};
	};
	console.table({ ...Object.fromEntries(games.map((game) => [game, row(game)])), all: row() });
	console.log(
		"A picture that is there several times is counted once, for the first game that has it.",
	);
	console.log(`${files.length} pages in ${shown(folder)}, and all in a table: ${shown(table)}`);
});
