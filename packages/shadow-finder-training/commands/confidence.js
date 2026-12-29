// SPDX-License-Identifier: GPL-2.0-or-later
/** Read the weights once, even when a training is replacing the file. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { plausible } from "@gemrb-js/shadow-finder";
import { askFinder, marksOf, readFinder } from "@gemrb-js/shadow-finder/network";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { pictures, splitPlain } from "../learning/trials.js";
import { confidenceReport } from "../reports/confidence.js";
import { IN_GAME, networkToMeasure, readArguments, run, shown } from "../settings.js";

await run(async (argv) => {
	const args = readArguments(argv, { size: undefined, folder: undefined });
	const path = args.size || args.folder ? networkToMeasure(args) : IN_GAME;
	const bytes = await readFile(path);
	const finder = readFinder(new Uint8Array(bytes).buffer);
	const hash = createHash("sha256").update(bytes).digest("hex");
	const { icons, plain } = collectIcons(await readIcons(), (line) => console.error(line));
	const examples = createExamples(icons, { fineTune: true });
	const report = confidenceReport();
	let images = 0;
	for (const { rgba, label } of pictures(examples, splitPlain(plain).held, 8300000, 3)) {
		const logits = askFinder(finder, rgba, SIDE, SIDE);
		report.record(logits, plausible(marksOf(logits), rgba, SIDE, SIDE), label);
		images++;
	}
	console.log(JSON.stringify({ network: shown(path), hash, images, ...report.summary() }, null, 2));
});
