// SPDX-License-Identifier: GPL-2.0-or-later
// Which zones an install has, read from the install itself (port addition — test tooling, no GemRB
// counterpart).
//
// Nothing here names a game. Every list comes from the mounted KEY, so the same call answers for
// IWD:EE, BG2:EE, BG1:EE, IWD2 or PST:EE without a table to keep up to date.

import { AREA_TYPE } from "@gemrb-js/engine/plugins/AREImporter/AREFormat.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";

/**
 * Every ARE resref an install indexes, sorted and unique.
 *
 * Reads the entry's own `type` and `resRef` fields, never the map key: the key format is the
 * engine's (`keyMapKey` in `core/Resources/game-sources.js`), and parsing it here once silently
 * emptied the host's area picker when it changed from `NAME:TYPE`.
 *
 * @param {{resources?: Map<string, {resRef: string, type: number}>}} key the engine's key index view
 * @param {number} [areType] the ARE class id, so a caller may read another kind of zone as easily
 * @returns {string[]} upper-case resrefs, sorted
 */
export function areaRefs(key, areType = TYPE_BY_EXT.are) {
	if (!key?.resources) return [];
	const refs = [];
	for (const [, entry] of key.resources) {
		if (entry?.type === areType) refs.push(String(entry.resRef).toUpperCase());
	}
	return [...new Set(refs)].sort();
}

/**
 * The zones of `refs` whose header carries `bit` of AREA_TYPE.
 *
 * `EXTENDED_NIGHT` (0x40) is the bit the importer reads before it looks for the `{wed}N` tilemap,
 * so an area without it keeps its day art however late the hour is; `DAYNIGHT` (0x2) is the one
 * that makes the clock change the light at all.
 *
 * @param {(ref: string) => ({areaType?: number} | null | undefined)} areaOf the parsed ARE of a ref
 * @param {string[]} refs
 * @param {number} bit an `AREA_TYPE` value
 * @returns {string[]} the refs whose ARE has the bit
 */
export function zonesWithType(areaOf, refs, bit) {
	return refs.filter((ref) => (areaOf(ref)?.areaType ?? 0) & bit);
}

/** The zones with art of their own for the night. @type {number} */
export const EXTENDED_NIGHT = AREA_TYPE.EXTENDED_NIGHT;
/** The zones whose light the clock changes. @type {number} */
export const DAYNIGHT = AREA_TYPE.DAYNIGHT;
