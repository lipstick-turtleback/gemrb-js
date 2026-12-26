// Enlarges pictures with a network, a step at a time, so that whatever else the graphics card draws keeps its pace.
// SPDX-License-Identifier: MIT

import { anime4k } from "./anime4k.js";
import { isOpaque, join, opacity, spread } from "./pixels.js";
import { isHard, smoothEdge } from "./smooth-edge.js";

/** Milliseconds between two looks at what the graphics card has finished. */
const PAUSE = 4;
/** For programs that do not count their own pictures: about sixty in a second. */
const OWN_CLOCK = {
	get picture() {
		return Math.floor(performance.now() / 16);
	},
};

/**
 * @typedef {object} Network
 * @property {number} times how much larger its pictures are
 * @property {number} reach how many pixels it looks to each side
 * @property {number} pixels that it may take through one layer for one drawn picture
 * @property {() => Runner} create starts it; throws when it cannot run here
 */

/**
 * @typedef {object} Runner
 * @property {() => boolean} ready can it begin? Throws when it never will
 * @property {(rgba: Uint8Array, w: number, h: number) => Job} begin
 */

/**
 * @typedef {object} Job one opaque picture on its way
 * @property {number} pixels of one step
 * @property {boolean} drawn is there nothing left but to ask for the result?
 * @property {boolean} [waiting] for other pictures to go with it
 * @property {() => void} step
 * @property {() => Uint8Array|null} result
 */

/**
 * @param {object} [options]
 * @param {Network} [options.network]
 * @param {{ picture: number }} [options.clock] a number that is new for each picture that the program draws
 * @param {(why: string) => void} [options.log] hears once why the network cannot run
 */
export function createUpscaler({
	network: { times, reach, pixels: share, create } = anime4k,
	clock = OWN_CLOCK,
	log = console.error,
} = {}) {
	let runner = null;
	let failure = null;
	let picture = -1;
	let left = 0;
	const attempt = (work) => {
		if (failure) return undefined;
		try {
			return work();
		} catch (error) {
			failure = error;
			log(error.message);
			return undefined;
		}
	};
	const may = (pixels) => {
		if (clock.picture !== picture) [picture, left] = [clock.picture, share];
		if (left < share && left < pixels) return false; // one that is larger goes alone
		left -= pixels;
		return true;
	};
	/**
	 * Starts a picture and gives a function to ask for it, which goes on with the work as far as this drawn picture's share allows.
	 * @param {Uint8Array|Uint8ClampedArray} rgba
	 * @param {boolean} [smooth] a hard edge becomes a smooth line (smooth-edge.js)
	 * @returns {() => Uint8Array|null|undefined} null: later; undefined: never
	 */
	const start = (rgba, w, h, smooth = false) => {
		const line = smooth && !isOpaque(rgba) && isHard(rgba);
		const jobs = attempt(() => {
			runner ??= create();
			if (isOpaque(rgba)) return [runner.begin(rgba, w, h)];
			const ground = spread(rgba, w, h, reach);
			return (line ? [ground] : [ground, opacity(rgba)]).map((one) => runner.begin(one, w, h));
		});
		/** Is every step of it done? */
		const work = () => {
			if (!runner.ready()) return false;
			// bound: each step takes the job one of its few layers further
			for (const job of jobs)
				while (!job.drawn) {
					if (job.waiting) return false; // for others to go with it
					if (!may(job.pixels)) return false;
					job.step();
				}
			return true;
		};
		attempt(work);
		const done = [];
		return () =>
			attempt(() => {
				if (!work()) return null;
				for (const [i, job] of jobs.entries()) {
					done[i] ??= job.result();
					if (!done[i]) return null;
				}
				if (line) return join(done[0], smoothEdge(rgba, w, h, times));
				return jobs.length === 1 ? done[0] : join(done[0], done[1]);
			});
	};
	return {
		times,
		start,
		/** Gets the network ready before the first picture. @returns {boolean} no need to ask again */
		prepare: () =>
			attempt(() => {
				runner ??= create();
				return runner.ready();
			}) !== false,
		/**
		 * The enlarged picture as a promise, for programs without a loop of their own.
		 * @param {Uint8Array|Uint8ClampedArray} rgba @param {number} w @param {number} h
		 * @param {{ smooth?: boolean }} [options] `smooth`: a hard edge becomes a smooth line
		 */
		async upscale(rgba, w, h, { smooth = false } = {}) {
			const finish = start(rgba, w, h, smooth);
			// bound: every look takes the work further, and a network that fails ends it
			for (;;) {
				const out = finish();
				if (out) return out;
				if (out === undefined) throw failure;
				await new Promise((done) => setTimeout(done, PAUSE));
			}
		},
	};
}
