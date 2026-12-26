/** `npm run extract`: takes the icons out of the games, once, into the file that all other commands read. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { extractIcons } from "../examples/extract-icons.js";
import { writeIcons } from "../examples/icon-file.js";
import { ICONS, readArguments, run, shown } from "../settings.js";

await run(async (argv) => {
	readArguments(argv, {});
	await writeIcons(await extractIcons());
	console.log(`${shown(ICONS)}: the other commands need no game now`);
});
