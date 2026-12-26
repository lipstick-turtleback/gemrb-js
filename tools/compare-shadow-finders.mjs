/**
 * What a newly trained shadow finder changes on the real icons of the game, beside the one in the game. There is no known answer for
 * these, so look at the pictures before the new one goes in: each tile has the icon as it is, by the game's network, by the new one.
 *
 *   npm run shadows:compare -- [--finder FILE.bin] [--names IBOW26,OHDISMS] [--out DIR]
 *
 * It writes `most.png`, the icons with the most changed pixels, `more.png` and `less.png`, those where the new one takes the most
 * more and the most less for shadow, `new.png` and `gone.png`, where only the new or only the old one finds a shadow, and with
 * `--names` those icons as `named.png`. The sheets are game art: keep them out of git.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { openHarness, parseArgs } from "./chu-harness.mjs";
import { answersOf } from "./finder-threads.mjs";
import { itemIcons } from "./icon-shadow-sheet.mjs";
import { SIDE, sheetOf, TRAINING } from "./shadow-examples.mjs";

const SHOWN = 40;
const IN_GAME = "apps/game/networks/shadow-finder.bin";

const size = (mask) => mask?.reduce((sum, one) => sum + one, 0) ?? 0;

/** How two answers differ: pixels only the new one marks, and pixels only the old one marks. Null is an answer without a shadow. */
export function difference(before, after) {
	let [more, less] = [0, 0];
	for (let i = 0; i < (before ?? after ?? []).length; i++) {
		if (after?.[i] && !before?.[i]) more++;
		if (before?.[i] && !after?.[i]) less++;
	}
	return { more, less };
}

/** The sheets by name: each a list of `rows` (`{ before, after, more, less }`), the largest change first. */
export function sortOut(rows, shown = SHOWN) {
	const by = (list, amount) =>
		list
			.filter((row) => amount(row) > 0)
			.sort((a, b) => amount(b) - amount(a))
			.slice(0, shown);
	const both = rows.filter(({ before, after }) => size(before) && size(after));
	return {
		most: by(both, ({ more, less }) => more + less),
		more: by(both, ({ more, less }) => more - less),
		less: by(both, ({ more, less }) => less - more),
		new: by(
			rows.filter(({ before }) => !size(before)),
			({ after }) => size(after),
		),
		gone: by(
			rows.filter(({ after }) => !size(after)),
			({ before }) => size(before),
		),
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2), {
		finder: `${TRAINING}/shadow-finder.bin`,
		out: `${TRAINING}/compare`,
	});
	const { engine } = await openHarness();
	const icons = itemIcons(engine);
	const start = performance.now();
	const answers = await answersOf([IN_GAME, args.finder], icons);
	const rows = icons.map((icon, n) => {
		const [before, after] = answers[n];
		return { icon, before, after, ...difference(before, after) };
	});
	const count = (test) => rows.filter(test).length;
	console.table({
		icons: rows.length,
		"with a shadow, game": count(({ before }) => size(before)),
		"with a shadow, new": count(({ after }) => size(after)),
		"any pixel changed": count(({ more, less }) => more + less),
		"more than 20 pixels changed": count(({ more, less }) => more + less > 20),
		"pixels only the new one takes": rows.reduce((sum, { more }) => sum + more, 0),
		"pixels only the game's takes": rows.reduce((sum, { less }) => sum + less, 0),
	});
	const names = args.names?.split(",");
	const sheets = {
		...sortOut(rows.filter(({ icon }) => icon.w <= SIDE && icon.h <= SIDE)),
		...(names && {
			named: rows.filter(({ icon }) => names.includes(icon.name.split("#")[0])),
		}),
	};
	await mkdir(args.out, { recursive: true });
	for (const [name, list] of Object.entries(sheets)) {
		if (!list.length) continue;
		const file = resolve(args.out, `${name}.png`);
		await writeFile(
			file,
			sheetOf(
				list.map(({ icon, before, after }) => ({ ...icon, masks: [null, before, after] })),
				5,
			),
		);
		console.log(`${file}: ${list.map(({ icon }) => icon.name).join(" ")}`);
	}
	console.log(`${Math.round((performance.now() - start) / 1000)} s`);
	process.exit(0);
}
if (import.meta.main) await main();
