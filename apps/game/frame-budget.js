// The time a drawn picture may spend on making creature pictures (docs/engine/mechanics/
// presentation/rendering.md § Creature edges). What is on the screen now goes first; frames made
// ahead for the next moments only get what is left.
// SPDX-License-Identifier: GPL-2.0-or-later

/** Milliseconds of each drawn picture for what it shows itself, and the part work ahead may use. */
const NEEDED_MS = 5;
const AHEAD_MS = 2.5;
/** Draw calls further apart than this belong to different pictures (one takes 16.7 ms). */
const PICTURE_MS = 12;

export function createFrameBudget(now = () => performance.now()) {
	let since = Number.NEGATIVE_INFINITY;
	let spent = 0;
	let picture = 0;
	const roll = () => {
		const time = now();
		if (time - since > PICTURE_MS) [since, spent, picture] = [time, 0, picture + 1];
	};
	return {
		/** A number that is new for each drawn picture. */
		get picture() {
			roll();
			return picture;
		},
		/** Is there time left? */
		allows(ahead = false) {
			roll();
			return spent < (ahead ? AHEAD_MS : NEEDED_MS);
		},
		/** Do `work` and count its time. */
		run(work) {
			const start = now();
			try {
				return work();
			} finally {
				spent += now() - start;
			}
		},
	};
}
