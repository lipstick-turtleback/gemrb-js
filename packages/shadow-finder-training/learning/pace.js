/**
 * How large the steps are. Large ones find better ways, small ones finish what was found. So the training goes in rounds of about 20
 * minutes, each from large steps to small ones: at the end of every round the network is at its best, and one may stop.
 */
// SPDX-License-Identifier: GPL-2.0-or-later

const ROUND = 20;
const DEFAULT_HOURS = 8;
const SMALLEST = 0.0001;
/** At the start of a round. Only a new network can take the larger ones, in its first round. */
const [LARGE, LARGEST] = [0.0009, 0.0026];

/** How many minutes to train: from `--minutes` or `--hours`. */
export function minutesOf({ minutes, hours }) {
	if (minutes !== undefined && hours !== undefined)
		throw new Error("give --minutes or --hours, not both");
	const asked = minutes === undefined ? Number(hours ?? DEFAULT_HOURS) * 60 : Number(minutes);
	if (!(asked > 0 && asked < Infinity))
		throw new Error(`the time is a number above 0, not ${minutes ?? hours}`);
	return asked;
}

export const countRounds = (minutes) => Math.max(1, Math.round(minutes / ROUND));

/** @returns {number} the size of a step after `passed` of all `minutes` */
export function stepSize(passed, minutes, isNew) {
	const rounds = countRounds(minutes);
	const at = Math.min(passed / minutes, 1) * rounds;
	const round = Math.min(Math.floor(at), rounds - 1);
	const largest = isNew && round === 0 ? LARGEST : LARGE;
	return SMALLEST + (largest - SMALLEST) * (round + 1 - at);
}

/** One cosine decay for a short trial, two for the four-hour continuation. */
export function fineRate(passed, minutes) {
	const rounds = Math.max(1, Math.round(minutes / 120));
	const at = Math.min(1, passed / minutes) * rounds;
	const phase = at - Math.min(Math.floor(at), rounds - 1);
	return 0.000005 + (0.000145 * (1 + Math.cos(Math.PI * phase))) / 2;
}
