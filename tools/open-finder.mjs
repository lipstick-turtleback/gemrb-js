/** The shadow finder of the game with the numbers of any file, for the tools here and in training/. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { readFile } from "node:fs/promises";
import { plausible } from "../apps/game/icon-shadow.js";
import { markShadow, readFinder } from "../apps/game/shadow-network.js";

/** The network with the numbers of `path`, as the game uses it: `(icon) => mask`, or null without a shadow. */
export async function openFinder(path) {
	const file = await readFile(path);
	const finder = readFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
	return ({ rgba, w, h }) => plausible(markShadow(finder, rgba, w, h), rgba, w, h);
}
