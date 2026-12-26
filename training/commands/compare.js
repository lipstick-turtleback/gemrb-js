/** `npm run compare`: what would the new network change on the real icons? Each tile: as it is, by the game's network, by the new one. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { itemIcons } from "../../tools/icon-shadow-sheet.mjs";
import { openGame } from "../examples/collect-icons.js";
import { SIDE } from "../examples/make-example.js";
import { difference, sizeOf, sortChanges } from "../reports/changes.js";
import { writeSheet } from "../reports/picture-sheet.js";
import { runNetworks } from "../reports/run-networks.js";
import { filesOf, IN_GAME, networkToMeasure, readArguments, run, shown } from "../settings.js";

await run(async (argv) => {
	const args = readArguments(argv, { size: undefined, folder: undefined, icons: undefined });
	const network = networkToMeasure(args);
	if (network === IN_GAME) throw new Error("there is no new network yet: run the training first");
	const icons = itemIcons(await openGame());
	const answers = await runNetworks([IN_GAME, network], icons);
	const rows = icons.map((icon, n) => {
		const [before, after] = answers[n].map(({ mask }) => mask);
		return { icon, before, after, ...difference(before, after) };
	});
	const count = (test) => rows.filter(test).length;
	console.table({
		icons: rows.length,
		"with a shadow, by the game's": count(({ before }) => sizeOf(before)),
		"with a shadow, by the new one": count(({ after }) => sizeOf(after)),
		"any pixel changed": count(({ more, less }) => more + less),
		"more than 20 pixels changed": count(({ more, less }) => more + less > 20),
		"pixels only the new one takes": rows.reduce((sum, { more }) => sum + more, 0),
		"pixels only the game's takes": rows.reduce((sum, { less }) => sum + less, 0),
	});
	const asked = args.icons?.split(",");
	const pictures = {
		...sortChanges(rows.filter(({ icon }) => icon.w <= SIDE && icon.h <= SIDE)),
		...(asked && { asked: rows.filter(({ icon }) => asked.includes(icon.name.split("#")[0])) }),
	};
	for (const [name, list] of Object.entries(pictures)) {
		if (!list.length) continue;
		const path = resolve(filesOf(args).compared, `${name}.png`);
		await writeSheet(path, [
			list.map(({ icon, before, after }) => ({ ...icon, masks: [null, before, after] })),
		]);
		console.log(`${shown(path)}: ${list.map(({ icon }) => icon.name).join(" ")}`);
	}
});
