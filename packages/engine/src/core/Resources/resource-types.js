// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: core/ResourceManager.cpp (TypeExt) + includes/SClassID.h — resource type ids
// and extension mapping.
/**
 * Resource type IDs and extension mapping.
 *
 * Direct port of the `TypeExt()` table from GemRB `core/ResourceManager.cpp`
 * and the plugin IDs in `includes/SClassID.h`.
 *
 * The KEY file stores the *file index* type ID in its low 16 bits for some
 * entries; GemRB masks with `& 0xFFFF` when looking up synonyms, which we
 * keep identical.
 */

import { SClassID } from "../../includes/SClassID.js";
import { EXTENSIONS_BY_TYPE } from "../ResourceSource.js";

// The reverse of the ONE canonical table, ResourceManager.cpp:17–70 (TypeExt), which the
// port keeps in core/ResourceSource.js as `EXTENSIONS_BY_TYPE`. Deriving it (instead of
// hand-listing a second copy) is what r1683 W10-SVC-8 fixes: the hand-written list had no
// `chr`, so `extToType("chr")` was undefined and every CHR lookup logged "unknown type"
// even though TypeExt (ResourceManager.cpp:29) carries it.
//
// `bio` and `res` are the same class ID (ResourceManager.cpp:61 picks one per the
// BIOGRAPHY_RES feature), so the reverse map carries both spellings a caller may ask for.
/** Canonical single class ID per extension, derived from TypeExt. */
export const TYPE_BY_EXT = Object.freeze({
	...Object.fromEntries([...EXTENSIONS_BY_TYPE].map(([id, ext]) => [ext, id])),
	// both spellings of the one class id (ResourceManager.cpp:61 picks per feature):
	// `res` is the BIOGRAPHY_RES=true name, `bio` the default — the one a caller may ask
	// for, and the one the reverse map below keeps.
	res: SClassID.IE_BIO_CLASS_ID,
	bio: SClassID.IE_BIO_CLASS_ID,
});

/** Reverse of TYPE_BY_EXT; later entries (res→0x3fe) intentionally do not overwrite bio. */
export const EXT_BY_TYPE = Object.freeze(
	Object.fromEntries(
		Object.entries(TYPE_BY_EXT)
			.reverse()
			.map(([ext, type]) => [type, ext]),
	),
);

/**
 * @param {string} ext extension without dot, any case
 * @returns {number|undefined} SClassID, undefined for unknown extensions
 */
export function extToType(ext) {
	return TYPE_BY_EXT[String(ext).toLowerCase()];
}

/** GemRB treats BCS and BS as synonyms; keep that hack visible and tested. */
export const BCS_SYNONYM_MASK = 0xffff;
