// SPDX-License-Identifier: GPL-2.0-or-later

import { Worker } from "node:worker_threads";

/**
 * Bind the module that finds ways. Its `createPathFinderWorker` runs in a thread of its own; the scheduler sends one
 * job at a time.
 * @param {string} module its URL: `import.meta.resolve("@gemrb-js/engine/core/PathFinderWorker.js")`
 */
export const pathFinderWorkerFactory = (module) => () => {
	const worker = new Worker(new URL("./pathfinder-worker-entry.js", import.meta.url), {
		workerData: { module },
	});
	let pending;
	let failure;
	const fail = (error) => {
		failure = error;
		pending?.reject(error);
		pending = undefined;
	};
	worker.on("message", (result) => {
		pending?.resolve(result);
		pending = undefined;
	});
	worker.on("error", fail);
	worker.on("messageerror", fail);
	worker.on("exit", (code) => fail(new Error(`Pathfinder worker exited with code ${code}`)));

	return {
		run(job) {
			return new Promise((resolve, reject) => {
				if (failure) {
					reject(failure);
					return;
				}
				pending = { resolve, reject };
				try {
					worker.postMessage(job);
				} catch (error) {
					fail(error);
				}
			});
		},
		stop() {
			fail(new Error("Pathfinder worker stopped"));
			worker.terminate();
		},
	};
};
