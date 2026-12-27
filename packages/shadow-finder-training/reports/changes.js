/** Finds the icons on which two networks differ. */
// SPDX-License-Identifier: GPL-2.0-or-later

/** How many pixels a mask marks; null is an answer without a shadow. */
export const sizeOf = (mask) => mask?.reduce((sum, one) => sum + one, 0) ?? 0;

/** Pixels that only the new answer marks, and pixels that only the old one marks. */
export function difference(before, after) {
	let [more, less] = [0, 0];
	for (let i = 0; i < (before ?? after ?? []).length; i++) {
		if (after?.[i] && !before?.[i]) more++;
		if (before?.[i] && !after?.[i]) less++;
	}
	return { more, less };
}

/**
 * The icons of each picture, the largest change first.
 * @param {{before: Uint8Array|null, after: Uint8Array|null, more: number, less: number}[]} rows
 */
export function sortChanges(rows, most = 40) {
	const largest = (list, amount) =>
		list
			.filter((row) => amount(row) > 0)
			.sort((a, b) => amount(b) - amount(a))
			.slice(0, most);
	const both = rows.filter(({ before, after }) => sizeOf(before) && sizeOf(after));
	return {
		"most-changed": largest(both, ({ more, less }) => more + less),
		"takes-more": largest(both, ({ more, less }) => more - less),
		"takes-less": largest(both, ({ more, less }) => less - more),
		"only-new-finds": largest(
			rows.filter(({ before }) => !sizeOf(before)),
			({ after }) => sizeOf(after),
		),
		"only-game-finds": largest(
			rows.filter(({ after }) => !sizeOf(after)),
			({ before }) => sizeOf(before),
		),
	};
}
