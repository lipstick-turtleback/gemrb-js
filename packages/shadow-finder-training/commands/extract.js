/**
 * `npm run extract`: takes the icons out of the games, once, into the file that all other commands read. What the file has of a game that is
 * not there any more stays in it.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { extractIcons } from "../examples/extract-icons.js";
import { keepOthers, readIcons, writeIcons } from "../examples/icon-file.js";
import { ICONS, readArguments, run, shown } from "../settings.js";

await run(async (argv) => {
	readArguments(argv, {});
	const before = existsSync(ICONS) ? await readIcons() : [];
	const found = await extractIcons();
	const games = keepOthers(found, before);
	for (const { name, items } of games.slice(found.length))
		console.log(`${name}: keeps its ${items.length} items from before`);
	await writeIcons(games);
	console.log(`${shown(ICONS)}: the other commands need no game now`);
});
