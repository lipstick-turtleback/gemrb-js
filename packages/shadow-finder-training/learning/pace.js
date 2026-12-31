// SPDX-License-Identifier: GPL-2.0-or-later
const DEFAULT_HOURS = 8;

/** How many minutes to train: from `--minutes` or `--hours`. */
export function minutesOf({ minutes, hours }) {
	if (minutes !== undefined && hours !== undefined)
		throw new Error("give --minutes or --hours, not both");
	const asked = minutes === undefined ? Number(hours ?? DEFAULT_HOURS) * 60 : Number(minutes);
	if (!(asked > 0 && asked < Infinity))
		throw new Error(`the time is a number above 0, not ${minutes ?? hours}`);
	return asked;
}

/** Resumed training starts each cycle from the best average. Trials keep their original schedule. */
export const resumeRounds = (minutes) => Math.max(1, Math.round(minutes / 60));

export const countRounds = (minutes) => Math.max(1, Math.round(minutes / 120));

/** Give random weights a larger first cosine cycle. Later cycles and resumed runs fine-tune. */
export function stepSize(passed, minutes, isNew = false, rounds = countRounds(minutes)) {
	const at = Math.min(1, passed / minutes) * rounds;
	const round = Math.min(Math.floor(at), rounds - 1);
	const peak = isNew && round === 0 ? 0.0009 : 0.00015;
	const floor = 0.000005;
	return floor + ((peak - floor) * (1 + Math.cos(Math.PI * (at - round)))) / 2;
}
