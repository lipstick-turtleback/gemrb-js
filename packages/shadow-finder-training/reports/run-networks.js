/**
 * Runs networks over many pictures with the game's code, in several threads: one alone needs a minute for 2,000 pictures. Each thread
 * has a few megabytes of numbers and its share of the pictures, never the game's data.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { openDoubtingFinder } from "./open-finder.js";

const THREADS = 4;

const runThread = (networks, pictures, includeLogits) =>
	new Promise((done, fail) => {
		const worker = new Worker(new URL(import.meta.url), {
			workerData: { networks, pictures, includeLogits },
		});
		worker.once("message", done);
		worker.once("error", fail);
	});

/**
 * @param {string[]} networks their files
 * @param {{rgba: Uint8Array, w: number, h: number}[]} pictures
 * @param {number} [threads]
 * @param {boolean} [includeLogits]
 * @returns {Promise<{logits?:Float32Array,mask: Uint8Array|null, unsure: number, marks: Uint8Array}[][]>} for each picture the answer of each network; null: it has no shadow
 */
export async function runNetworks(networks, pictures, threads = THREADS, includeLogits = false) {
	const parts = Array.from({ length: threads }, (_, part) =>
		pictures.filter((_, n) => n % threads === part).map(({ rgba, w, h }) => ({ rgba, w, h })),
	);
	const answers = await Promise.all(parts.map((part) => runThread(networks, part, includeLogits)));
	return pictures.map((_, n) => answers[n % threads][Math.floor(n / threads)]);
}

if (!isMainThread && workerData?.networks) {
	const finders = await Promise.all(
		workerData.networks.map((path) => openDoubtingFinder(path, workerData.includeLogits)),
	);
	parentPort.postMessage(workerData.pictures.map((one) => finders.map((find) => find(one))));
}
