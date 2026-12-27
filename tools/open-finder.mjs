/** The shadow finder of the game with the numbers of any file, for the tools here and in training/. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { readFile } from "node:fs/promises";
import { plausible } from "@gemrb-js/shadow-finder";
import { askFinder, marksOf, readFinder } from "@gemrb-js/shadow-finder/network";

/** Between these answers it is unsure: less than four to one for either side. */
const UNSURE = Math.log(4);

/**
 * The network with the numbers of `path`, as the game uses it: `(icon) => { mask, unsure, marks }`. `mask` is null without a shadow, `unsure` the
 * number of pixels that it could as well have taken for the other thing, and `marks` its answer before the check, which may refuse it.
 */
export async function openDoubtingFinder(path) {
	const file = await readFile(path);
	const finder = readFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
	return ({ rgba, w, h }) => {
		const answers = askFinder(finder, rgba, w, h);
		const unsure = answers.reduce((sum, one) => sum + (Math.abs(one) < UNSURE ? 1 : 0), 0);
		const marks = marksOf(answers);
		return { mask: plausible(marks, rgba, w, h), unsure, marks };
	};
}

/** The same, only the mask: `(icon) => mask`. */
export async function openFinder(path) {
	const find = await openDoubtingFinder(path);
	return (icon) => find(icon).mask;
}
