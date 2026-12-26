/**
 * `npm run examples`: draws some of what the network learns from, each with its shadow and without. With `--readme` it draws the picture of
 * the README instead, only from things that the script draws itself, so it has no game art and needs no icons.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { writeSheet } from "../reports/picture-sheet.js";
import { OUTPUT, readArguments, run, shown } from "../settings.js";

/** `mixed` is what the training gets, the others are its parts. */
const KINDS = ["mixed", "recolored", "drawn", "threads", "left"];

/** Those in the README: well seen, and of different kinds. */
const README = { drawn: [1, 5, 23, 31, 30, 60, 46, 25], threads: [3, 24, 22, 6, 0, 12, 75, 9] };

const toPicture = ({ rgba, label }) => ({ rgba, w: SIDE, h: SIDE, masks: [null, label] });

async function drawReadme() {
	const { example } = createExamples([]);
	const groups = Object.entries(README).map(([kind, numbers]) =>
		numbers.map((number) => toPicture(example([], number, kind))),
	);
	const path = resolve(import.meta.dirname, "../docs/drawn-examples.png");
	await writeSheet(path, groups, 4);
	console.log(shown(path));
}

await run(async (argv) => {
	const args = readArguments(argv, { count: "120", readme: false });
	if (args.readme) return drawReadme();
	const count = Number(args.count);
	if (!(count > 0 && count <= 600)) throw new Error("--count is a number from 1 to 600");
	const { icons, plain } = collectIcons(await readIcons());
	const { toLearn, example } = createExamples(icons, { plain });
	for (const kind of KINDS) {
		const path = resolve(OUTPUT, "examples", `${kind}.png`);
		const made = Array.from({ length: count }, (_, number) => example(toLearn, number, kind));
		await writeSheet(path, [made.map(toPicture)], 6);
		console.log(shown(path));
	}
});
