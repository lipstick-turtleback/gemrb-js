// The page's side of enlarging pictures: a worker does it, so that the game never waits for the graphics card
// (packages/finer-pictures/docs/how-it-works.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later

import { workerMeter } from "../render-stats.js";

/** The build puts the worker beside the page's script. */
const startWorker = () =>
	new Worker(new URL("./scale-worker.js", import.meta.url), { type: "module" });

/** Talks to one worker for all kinds of pictures. */
export function createScaleClient(start = startWorker) {
	const meter = workerMeter();
	const asked = new Map(); // id → { answer }, until the worker has answered
	const logs = new Map(); // kind → where its lines go
	let worker = null;
	let nextId = 0;
	let broken = false;
	let game = "";
	const fail = (why) => {
		if (broken) return;
		client.close();
		for (const log of logs.values()) log(`the worker that enlarges pictures stopped: ${why}`);
	};
	const heard = ({ data: { kind, log, id, out, kept } }) => {
		if (log) return logs.get(kind)?.(log);
		const picture = asked.get(id);
		asked.delete(id);
		if (picture) {
			if (out) meter.finish(picture.start);
			picture.answer = out;
			picture.settle?.(kept && { ...kept, out });
		}
	};
	const send = (message) => {
		if (broken) return false;
		try {
			if (!worker) {
				worker = start();
				worker.addEventListener("message", heard);
				worker.addEventListener("error", ({ message: why }) =>
					fail(why || "it could not be loaded"),
				);
				worker.addEventListener("messageerror", () => fail("its answer could not be read"));
				if (game) worker.postMessage({ game });
			}
			worker.postMessage(message);
			return true;
		} catch (error) {
			fail(error.message);
			return false;
		}
	};
	/**
	 * @param {string} kind one of scale-worker.js
	 * @param {(why: string) => void} log
	 * @returns {(rgba: Uint8Array, w: number, h: number, ...rest: any[]) => () => Uint8Array|null|undefined} starts a
	 *   picture and gives a function to ask for it. null: later; undefined: never
	 */
	const client = (kind, log) => {
		logs.set(kind, log);
		const scale = (...args) => {
			const picture = { answer: null, start: meter.start(asked.size + 1) };
			const id = nextId++;
			asked.set(id, picture);
			if (!send({ kind, id, args })) {
				asked.delete(id);
				picture.answer = undefined;
			}
			const finish = () => picture.answer;
			finish.ready = () => picture.answer != null;
			return finish;
		};
		/** Have it made and written for later, under the name `about`, by the slower network for the quality "super". @returns {Promise<{size: number, fresh: boolean, out?: Uint8Array}|undefined>} */
		scale.keep = ({ show, about, quality }, ...args) =>
			new Promise((settle) => {
				const id = nextId++;
				asked.set(id, { answer: null, start: meter.start(asked.size + 1), settle });
				if (!send({ kind, id, args, keep: true, show, about, quality })) {
					asked.delete(id);
					settle(undefined);
				}
			});
		/** Get it ready before the first picture. @returns {true} no need to ask again */
		scale.prepare = () => {
			send({ kind, prepare: true });
			return true;
		};
		return scale;
	};
	/** Whose pictures these are, before the first one is asked for. The store writes it beside each. */
	client.playing = (id) => {
		game = id;
	};
	/** Not needed any more: what it still works on is never answered. */
	client.close = () => {
		broken = true;
		worker?.terminate();
		for (const picture of asked.values()) {
			picture.answer = undefined;
			picture.settle?.(undefined);
		}
		asked.clear();
	};
	client.stats = () => meter.stats(worker, broken, nextId, asked.size);
	return client;
}

export const createWorkerScale = createScaleClient();
