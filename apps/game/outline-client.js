// One dedicated worker for the creature, paperdoll and icon lines (rendering.md § Creature edges).
// SPDX-License-Identifier: GPL-2.0-or-later
import { workerMeter } from "./render-stats.js";

const startWorker = () =>
	new Worker(new URL("./outline-worker.js", import.meta.url), { type: "module" });

/** Leave half the queue for pictures already on screen. */
const LIMIT = 32;

export function createOutlineClient(log, start = startWorker) {
	const meter = workerMeter();
	const waiting = new Map();
	let worker = null;
	let next = 0;
	let retryWindow = null;
	let stopped = false;
	// Undefined cancels at teardown. Null asks for another draw using the fallback.
	const close = (retry = false) => {
		stopped = true;
		worker?.terminate();
		worker = null;
		for (const { done } of waiting.values()) done(retry ? null : undefined);
		if (retry) retryWindow?.();
		waiting.clear();
		retryWindow = null;
	};
	const fail = (why) => {
		if (stopped) return;
		log(`drawing outlines locally because the worker stopped: ${why}`);
		close(true);
	};
	const heard = ({ data }) => {
		if (stopped) return;
		if (data.log) return log(data.log);
		if (data.error) return fail(data.error);
		const job = waiting.get(data.id);
		if (!job) return fail(`unexpected outline ${data.id}`);
		waiting.delete(data.id);
		meter.finish(job.start);
		job.done(data);
		retryWindow?.();
		retryWindow = null;
	};
	return {
		close,
		stats: () => meter.stats(worker, stopped, next, waiting.size),
		get active() {
			return !stopped;
		},
		available(ahead, redraw) {
			if (waiting.size < (ahead ? LIMIT / 2 : LIMIT)) return true;
			// A button can miss the last slot even when all jobs belong to creatures.
			retryWindow ??= redraw;
			return false;
		},
		send({ mask, w, h, line }, done) {
			const id = next++;
			waiting.set(id, { done, start: meter.start(waiting.size + 1) });
			try {
				if (!worker) {
					worker = start();
					worker.addEventListener("message", heard);
					worker.addEventListener("error", (e) => fail(e.message || "could not load"));
					worker.addEventListener("messageerror", () => fail("could not read the answer"));
				}
				// Only the freshly stamped mask is transferred. The engine keeps its original pixels.
				worker.postMessage({ id, mask, w, h, line }, [mask.buffer]);
			} catch (error) {
				fail(error.message);
			}
		},
	};
}
