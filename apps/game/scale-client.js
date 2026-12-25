// The page's side of enlarging pictures: a worker does it, so that the game never waits for the graphics card
// (docs/engine/mechanics/presentation/rendering.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later

/** The build puts the worker beside the page's script. */
const startWorker = () =>
	new Worker(new URL("./scale-worker.js", import.meta.url), { type: "module" });

/** Talks to one worker for all kinds of pictures. */
export function createScaleClient(start = startWorker) {
	const asked = new Map(); // id → { answer }, until the worker has answered
	const logs = new Map(); // kind → where its lines go
	let worker = null;
	let nextId = 0;
	let broken = false;
	const stop = (why) => {
		if (broken) return;
		broken = true;
		worker?.terminate();
		for (const picture of asked.values()) picture.answer = undefined;
		asked.clear();
		for (const log of logs.values()) log(`the worker that enlarges pictures stopped: ${why}`);
	};
	const heard = ({ data: { kind, log, id, out } }) => {
		if (log) return logs.get(kind)?.(log);
		const picture = asked.get(id);
		asked.delete(id);
		if (picture) picture.answer = out;
	};
	const send = (message) => {
		if (broken) return false;
		try {
			if (!worker) {
				worker = start();
				worker.addEventListener("message", heard);
				worker.addEventListener("error", ({ message: why }) =>
					stop(why || "it could not be loaded"),
				);
				worker.addEventListener("messageerror", () => stop("its answer could not be read"));
			}
			worker.postMessage(message);
			return true;
		} catch (error) {
			// rule 12: `stop` logs it for every kind of picture
			stop(error.message);
			return false;
		}
	};
	/**
	 * @param {string} kind one of scale-worker.js
	 * @param {(why: string) => void} log
	 * @returns {(rgba: Uint8Array, w: number, h: number, ...rest: any[]) => () => Uint8Array|null|undefined} starts a
	 *   picture and gives a function to ask for it. null: later; undefined: never
	 */
	return (kind, log) => {
		logs.set(kind, log);
		const scale = (...args) => {
			const picture = { answer: null };
			const id = nextId++;
			asked.set(id, picture);
			if (!send({ kind, id, args })) {
				asked.delete(id);
				picture.answer = undefined;
			}
			return () => picture.answer;
		};
		/** Get it ready before the first picture. @returns {true} no need to ask again */
		scale.prepare = () => {
			send({ kind, prepare: true });
			return true;
		};
		return scale;
	};
}

export const createWorkerScale = createScaleClient();
