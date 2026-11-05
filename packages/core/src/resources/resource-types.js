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

import { BinaryFormatError } from "../binary/errors.js";

/** Canonical single class ID per extension, in GemRB table order. */
export const TYPE_BY_EXT = Object.freeze({
	"2da": 0x03f4,
	acm: 0x0fff,
	are: 0x03f2,
	bam: 0x03e8,
	bcs: 0x03ef,
	bs: 0x100003ef,
	bif: 0x00020000,
	bio: 0x03fe,
	bmp: 0x00000001,
	chu: 0x03ea,
	cre: 0x03f1,
	dlg: 0x03f3,
	eff: 0x03f8,
	fnt: 0x0400,
	gam: 0x03f5,
	ids: 0x03f0,
	ini: 0x0802,
	itm: 0x03ed,
	mos: 0x03ec,
	mus: 0x0ffe,
	mve: 0x00000002,
	ogg: 0x00000007,
	png: 0x040b,
	plt: 0x00000006,
	pro: 0x03fd,
	pvrz: 0x0404,
	res: 0x03fe,
	sav: 0x00050000,
	spl: 0x03ee,
	src: 0x0803,
	sto: 0x03f6,
	tis: 0x03eb,
	tlk: 0x00060000,
	toh: 0x00070000,
	tot: 0x00080000,
	ttf: 0x040a,
	var: 0x00090000,
	vef: 0x03fc,
	vvc: 0x03fb,
	wav: 0x00000004,
	wed: 0x03e9,
	wfx: 0x00000005,
	wmp: 0x03f7,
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
 * @param {number} type SClassID
 * @returns {string} file extension without dot
 */
export function typeExt(type) {
	const ext = EXT_BY_TYPE[type];
	if (ext === undefined) {
		throw new BinaryFormatError(`No extension associated to class ID: 0x${type.toString(16)}`);
	}
	return ext;
}

/**
 * @param {string} ext extension without dot, any case
 * @returns {number|undefined} SClassID, undefined for unknown extensions
 */
export function extToType(ext) {
	return TYPE_BY_EXT[String(ext).toLowerCase()];
}

/** GemRB treats BCS and BS as synonyms; keep that hack visible and tested. */
export const BCS_SYNONYM_MASK = 0xffff;
