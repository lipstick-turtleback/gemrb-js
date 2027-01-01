/**
 * `npm run examples`: draws some of what the network learns from, each with its shadow and without, and a page with every kind of thing
 * that the scripts can draw. With `--readme` it draws the pictures of the README instead, which need no icons.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { splitPlain } from "../learning/trials.js";
import { emojiIcons } from "../reports/emoji-icons.js";
import { writeSheet } from "../reports/picture-sheet.js";
import { drawAllKinds, drawReadmePictures } from "../reports/readme-pictures.js";
import { OUTPUT, readArguments, run, shown } from "../settings.js";

/** `mixed` is what the training gets, the others are its parts. */
const KINDS = ["mixed", "recolored", "drawn", "threads", "openwork", "models", "left"];

const toPicture = ({ rgba, label }) => ({ rgba, w: SIDE, h: SIDE, masks: [null, label] });

await run(async (argv) => {
	const args = readArguments(argv, { count: "100", readme: false });
	if (args.readme) {
		const files = await drawReadmePictures(resolve(import.meta.dirname, "../docs"));
		for (const file of files) console.log(shown(file));
		return;
	}
	const count = Number(args.count);
	if (!(Number.isInteger(count) && count > 0 && count <= 600))
		throw new Error("--count is a number from 1 to 600");
	for (const file of await drawAllKinds(resolve(OUTPUT, "examples"))) console.log(shown(file));
	const { icons, plain } = collectIcons(await readIcons());
	const { train } = splitPlain(plain);
	const { local: glyphs, noto, twitter, fluent } = await emojiIcons(false);
	const mixed = createExamples(icons, {
		plain: train,
		glyphs,
		noto,
		twitter,
		fluent,
		fineTune: true,
		augmentReal: true,
	});
	const parts = createExamples(icons);
	for (const kind of KINDS) {
		const { toLearn, example } = kind === "mixed" ? mixed : parts;
		const path = resolve(OUTPUT, "examples", `${kind}.png`);
		const seed = Date.now() % 1e9;
		const made =
			kind === "mixed"
				? Array.from({ length: Math.ceil(count / 100) }, (_, i) =>
						mixed.hundred(toLearn, seed + 100 * i),
					)
						.flat()
						.slice(0, count)
				: Array.from({ length: count }, (_, number) => example(toLearn, number, kind));
		if (kind === "mixed") {
			await copyFile(
				new URL("../docs/emoji-credits.txt", import.meta.url),
				resolve(OUTPUT, "examples", "emoji-credits.txt"),
			);
			const preview = resolve(OUTPUT, "examples", "training-mix.png");
			await writeSheet(
				preview,
				[made.map(({ rgba }) => ({ rgba, w: SIDE, h: SIDE, masks: [null] }))],
				10,
			);
			console.log(
				shown(preview),
				"seed",
				seed,
				Object.fromEntries(
					Object.entries(Object.groupBy(made, (one) => one.source)).map(([k, v]) => [k, v.length]),
				),
			);
		}
		await writeSheet(path, [made.map(toPicture)], kind === "mixed" ? 5 : 6);
		console.log(shown(path));
	}
});
