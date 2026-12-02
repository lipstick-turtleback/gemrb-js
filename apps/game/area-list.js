// The area picker's list: every ARE resource in the game's KEY, sorted. Host-only (GemRB
// has no area picker; the debug drawer loads any area for testing).
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * List the game's area resrefs from the KEY index entries (`keyIndexView().resources`
 * values: `{resRef, type}`), filtered to the ARE resource type, de-duplicated and sorted.
 * Reads the entry fields, never the map key: the key format is the engine's own
 * (`keyMapKey`, NUL-separated since r1693), and parsing it here once silently emptied
 * the picker when it changed from `NAME:TYPE`.
 * @param {Iterable<{resRef: string, type: number}>} entries
 * @param {number} areType
 * @returns {string[]}
 */
export function listAreaRefs(entries, areType) {
	const refs = new Set();
	for (const entry of entries)
		if (entry?.type === areType) refs.add(String(entry.resRef).toUpperCase());
	return [...refs].sort();
}
