/**
 * `npm run generated`: 1,000 icons that the scripts draw, of all kinds and other ones each time, without a shadow and with a painted one.
 * No game is needed for it, and no game art is on the pages. With `--readme` it draws those of the docs, always the same ones.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { generatedPages } from "../reports/generated-icons.js";
import { writeAnew } from "../reports/numbered-pages.js";
import { OUTPUT, readArguments, run, shown } from "../settings.js";

const MOST = 10_000;
/** Those in docs/generated/. */
const IN_DOCS = [1000, 928_598];

await run(async (argv) => {
	const any = String(1 + Math.floor(Math.random() * 1_000_000));
	const args = readArguments(argv, { count: "1000", first: any, readme: false });
	const [count, first] = args.readme ? IN_DOCS : [args.count, args.first].map(Number);
	if (!(Number.isInteger(count) && count > 0 && count <= MOST))
		throw new Error(`--count is a whole number from 1 to ${MOST}`);
	if (!(Number.isInteger(first) && first > 0 && first < 2 ** 31 - MOST))
		throw new Error("--first is a whole number above 0");
	const folder = args.readme
		? resolve(import.meta.dirname, "../docs/generated")
		: resolve(OUTPUT, "examples/generated");
	const files = await writeAnew(folder, generatedPages(count, first));
	for (const file of files) console.log(shown(file));
	console.log(`\nThe same ones again: node --run generated -- --count ${count} --first ${first}`);
});
