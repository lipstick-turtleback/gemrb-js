// SPDX-License-Identifier: GPL-2.0-or-later

/** This many frames in a row may fail, two seconds of them, before the loop stops (UE-HOST-1). */
export const FAULT_LIMIT = 120;

/**
 * Calls `draw` for each picture of the display, but not more often than `maxFps`: a display with 120 or 144 Hz
 * would double the work. A frame that throws is reported and the next one still comes, up to a limit.
 * @param {object} options
 * @param {number} options.maxFps
 * @param {(now: number) => void} options.draw
 * @param {(error: Error, inARow: number, stopped: boolean) => void} options.failed the first failure in a row, and the last
 * @param {(callback: (now: number) => void) => void} [options.request]
 */
export function createFrameLoop({
	maxFps,
	draw,
	failed,
	request = (callback) => requestAnimationFrame(callback),
}) {
	const shortest = 1000 / maxFps - 1; // frames come a little early at times
	let running = false;
	let waiting = false; // a frame is asked for
	let paused = false;
	let steps = 0;
	let last = 0;
	let inARow = 0;

	function ask() {
		if (waiting) return;
		waiting = true;
		request(frame);
	}
	function frame(now) {
		waiting = false;
		if (!running) return;
		ask(); // before the work, so that a failure does not end the loop
		if (paused) {
			if (!steps) return;
			steps--;
		} else if (now - last < shortest) return;
		last = now;
		try {
			draw(now);
			inARow = 0;
		} catch (error) {
			inARow++;
			if (inARow >= FAULT_LIMIT) running = false;
			if (inARow === 1 || !running) failed(error, inARow, !running);
		}
	}
	return {
		start() {
			running = true;
			paused = false;
			ask();
		},
		stop() {
			running = false;
		},
		pause() {
			paused = true;
		},
		/** Draws `count` frames and pauses again. */
		step(count = 1) {
			steps += count;
			running = true;
			paused = true;
			ask();
		},
	};
}
