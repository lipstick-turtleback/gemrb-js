/** The shadow finder as the game uses it, with the numbers of any file. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { plausible } from "@gemrb-js/shadow-finder";
import { askFinder, marksOf } from "@gemrb-js/shadow-finder/network";
import { readNetwork } from "../learning/network-file.js";

/** Between these answers it is unsure: less than four to one for either side. */
const UNSURE = Math.log(4);

/**
 * `(icon) => { mask, unsure, marks }`. `mask` is null without a shadow, `unsure` the number of pixels that it could as well have taken for
 * the other thing, and `marks` its answer before the check, which may refuse it.
 */
export async function openDoubtingFinder(path, includeLogits = false) {
	const finder = await readNetwork(path);
	return ({ rgba, w, h }) => {
		const answers = askFinder(finder, rgba, w, h);
		const unsure = answers.reduce((sum, one) => sum + (Math.abs(one) < UNSURE ? 1 : 0), 0);
		const marks = marksOf(answers);
		return {
			mask: plausible(marks, rgba, w, h),
			unsure,
			marks,
			...(includeLogits ? { logits: answers } : {}),
		};
	};
}
