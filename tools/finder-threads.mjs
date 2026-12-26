/**
 * Runs shadow finders over many pictures, in several threads: one alone needs a minute for 2,000 pictures. Each thread has a few
 * megabytes of numbers and its share of the pictures, never the game's data.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { readFile } from "node:fs/promises";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { plausible } from "../apps/game/icon-shadow.js";
import { markShadow, readFinder } from "../apps/game/shadow-network.js";

const THREADS = 4;

/** The network with the numbers of `path`, as the game uses it: `(icon) => mask`, or null without a shadow. */
export async function openFinder(path) {
	const file = await readFile(path);
	const finder = readFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
	return ({ rgba, w, h }) => plausible(markShadow(finder, rgba, w, h), rgba, w, h);
}

/**
 * @param {string[]} paths networks
 * @param {{rgba: Uint8Array, w: number, h: number}[]} pictures
 * @returns {Promise<(Uint8Array|null)[][]>} for each picture the answer of each network
 */
export async function answersOf(paths, pictures, threads = THREADS) {
	const parts = Array.from({ length: threads }, (_, part) =>
		pictures.filter((_, n) => n % threads === part).map(({ rgba, w, h }) => ({ rgba, w, h })),
	);
	const answers = await Promise.all(
		parts.map(
			(part) =>
				new Promise((done, fail) => {
					const worker = new Worker(new URL(import.meta.url), {
						workerData: { finders: paths, pictures: part },
					});
					worker.once("message", done);
					worker.once("error", fail);
				}),
		),
	);
	return pictures.map((_, n) => answers[n % threads][Math.floor(n / threads)]);
}

if (!isMainThread && workerData?.finders) {
	const finders = await Promise.all(workerData.finders.map(openFinder));
	parentPort.postMessage(workerData.pictures.map((one) => finders.map((find) => find(one))));
}
