/** `npm run examples`: draws some of what the network learns from, each with its shadow and without. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { writeSheet } from "../reports/picture-sheet.js";
import { OUTPUT, readArguments, run, shown } from "../settings.js";

/** `mixed` is what the training gets, the others are its parts. */
const KINDS = ["mixed", "recolored", "drawn", "left"];

await run(async (argv) => {
	const args = readArguments(argv, { count: "120" });
	const count = Number(args.count);
	if (!(count > 0 && count <= 600)) throw new Error("--count is a number from 1 to 600");
	const { icons, plain } = collectIcons(await readIcons());
	const { toLearn, example } = createExamples(icons, { plain });
	for (const kind of KINDS) {
		const path = resolve(OUTPUT, "examples", `${kind}.png`);
		const made = Array.from({ length: count }, (_, number) => example(toLearn, number, kind));
		await writeSheet(
			path,
			[made.map(({ rgba, label }) => ({ rgba, w: SIDE, h: SIDE, masks: [null, label] }))],
			6,
		);
		console.log(shown(path));
	}
});
