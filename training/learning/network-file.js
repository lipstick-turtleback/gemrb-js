/** Reads and writes a network: `{ widths, layers }`, as the game reads it (packages/shadow-finder/src/network.js). */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { readFinder } from "@gemrb-js/shadow-finder/network";
import { IN_GAME, shown } from "../settings.js";

export async function readNetwork(path) {
	return readFinder(new Uint8Array(await readFile(path)).buffer);
}

/** All its numbers one after the other as half floats: what is in the file. */
export function packNetwork({ layers }) {
	const numbers = layers.flatMap(({ weights, bias }) => [...weights, ...bias]);
	return new Uint8Array(globalThis.Float16Array.from(numbers).buffer);
}

/** First beside the old one, so that a stop in between leaves no half of a file. */
export async function writeNetwork(path, bytes) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(`${path}.new`, bytes);
	await rename(`${path}.new`, path);
}

/**
 * Which network the training begins with: the one it made before, or else the one of the game. null for a new one, which never writes
 * over another.
 */
export function chooseStart(own, isNew, exists = existsSync) {
	if (!isNew) return exists(own) ? own : IN_GAME;
	if (exists(own))
		throw new Error(
			`a new network would replace ${shown(own)}: delete that one, or give a --folder`,
		);
	return null;
}
