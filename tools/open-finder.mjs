/** The shadow finder as the game uses it, with the numbers of any file: `(icon) => mask`, null without a shadow. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { readFile } from "node:fs/promises";
import { plausible } from "@gemrb-js/shadow-finder";
import { askFinder, marksOf, readFinder } from "@gemrb-js/shadow-finder/network";

export async function openFinder(path) {
	const finder = readFinder(new Uint8Array(await readFile(path)).buffer);
	return ({ rgba, w, h }) => plausible(marksOf(askFinder(finder, rgba, w, h)), rgba, w, h);
}
