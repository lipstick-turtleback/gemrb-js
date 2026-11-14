// SPDX-License-Identifier: GPL-2.0-or-later

/** Bind a worker URL published by the host's bundle before injecting the factory. */
export function pathFinderWorkerFactory(url) {
	return () => {
		const worker = new Worker(url, { type: "module" });
		let pending;
		let failure;
		const fail = (error) => {
			failure = error;
			pending?.reject(error);
			pending = undefined;
		};
		worker.addEventListener("message", ({ data }) => {
			pending?.resolve(data);
			pending = undefined;
		});
		worker.addEventListener("error", ({ error, message }) => fail(error ?? new Error(message)));
		worker.addEventListener("messageerror", () => fail(new Error("Invalid pathfinder result")));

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
}
