// The area picker's list: every ARE resource in the game's KEY, sorted. Host-only (GemRB
// has no area picker; the debug drawer loads any area for testing).
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * List the game's area resrefs from KEY resource keys ("NAME:TYPE" strings), filtered to
 * the ARE resource type and sorted.
 * @param {Iterable<string|number>} resourceKeys
 * @param {number} areType
 * @returns {string[]}
 */
export function listAreaRefs(resourceKeys, areType) {
	return [...resourceKeys]
		.map(String)
		.filter((k) => k.endsWith(`:${areType}`))
		.map((k) => k.split(":")[0])
		.sort();
}
