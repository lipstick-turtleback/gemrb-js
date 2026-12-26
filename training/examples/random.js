/** Random numbers that can be had again: the same start gives the same ones (mulberry32, public domain). */
// SPDX-License-Identifier: GPL-2.0-or-later
export function createRandom() {
	let state = 0;
	/** 0 to 1, without 1. */
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
	const between = (low, high) => low + next() * (high - low);
	return {
		/** Begins again, for the example of this number. */
		start: (number) => {
			state = Math.imul(number + 1, 0x9e3779b1);
		},
		next,
		between,
		/** A whole number from `low` to `high`, both included. */
		whole: (low, high) => Math.floor(between(low, high + 1)),
		/** True for this share of the calls. */
		chance: (share) => next() < share,
	};
}
