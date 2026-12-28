/** Reads and packs a network: `{ widths, layers }`, as the game reads it (packages/shadow-finder/src/network.js). */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { readFinder, SIZES } from "@gemrb-js/shadow-finder/network";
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
export async function writeWhole(path, bytes) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(`${path}.new`, bytes);
	await rename(`${path}.new`, path);
}

/**
 * Copies a network into the folder `backup` beside it, named by when it was saved and by its score, as 2026-12-26_17-35_score-0.9311.bin:
 * a training writes over the one it goes on from, and a better score is not always a better picture.
 * @returns {Promise<string|null>} the copy, or null when there is no network yet
 */
export async function backUp(path, score) {
	if (!existsSync(path)) return null;
	const { mtime } = await stat(path);
	const join = (...parts) => parts.map((part) => String(part).padStart(2, "0")).join("-");
	const day = join(mtime.getFullYear(), mtime.getMonth() + 1, mtime.getDate());
	const time = join(mtime.getHours(), mtime.getMinutes());
	const copy = resolve(dirname(path), "backup", `${day}_${time}_score-${score.toFixed(4)}.bin`);
	await mkdir(dirname(copy), { recursive: true });
	await copyFile(path, copy);
	return copy;
}

/**
 * Which network the training begins with: the one it made before, or else the one of the game. null for a new one, which never writes
 * over another.
 */
export function chooseStart(own, isNew, { size = "normal", only, exists = existsSync } = {}) {
	if (!isNew) {
		if (exists(own)) return own;
		const narrower = SIZES[size].some((width, i) => width < SIZES.normal[i]);
		return only || narrower ? null : IN_GAME;
	}
	if (exists(own))
		throw new Error(
			`a new network would replace ${shown(own)}: delete that one, or give a --folder`,
		);
	return null;
}
