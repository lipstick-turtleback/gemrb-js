/** The network that is kept is an average over the latest steps: what is learned swings, and the average is better than any single step. */
// SPDX-License-Identifier: GPL-2.0-or-later

/** Over so many steps. */
const STEPS = 2000;

/**
 * How much the last `steps` count in the average. A network that began at nothing `age` steps ago was much worse then, so only the last
 * tenth of its steps counts. `Infinity` for one that goes on.
 */
export const shareOf = (steps, age) =>
	Math.min(1, Math.max(1 - (1 - 1 / STEPS) ** steps, (10 * steps) / (age + steps)));
