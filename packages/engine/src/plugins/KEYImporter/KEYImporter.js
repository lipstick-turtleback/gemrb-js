// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/KEYImporter/KEYImporter.cpp plugins/KEYImporter/KEYImporter.h
// Purpose: KEYImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): chitin.key decode moved from @grb/core formats/key.js
// into the engine KEYImporter plugin. BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

/**
 * KEY archive index — port of GemRB `plugins/KEYImporter/KEYImporter.cpp`.
 *
 * A `chitin.key` maps `RESREF:TYPE` locators to `(bif index, entry index)`
 * inside BIF archives. The demo game ships a KEY with zero BIFs whose
 * resources are served from loose override files instead — GemRB supports
 * this "BIFF-less" mode and we keep it.
 *
 * Scope: original `KEY V1  ` (v1.0) only. Enhanced Edition `KEY V1.1` is an
 * explicit non-goal for 1.0 (see _plan_/plan.md §2).
 */

const KEY_SIGNATURE = "KEY V1  ";
const KEY_EE_SIGNATURE = "KEY V1.1";

/** Header = 8 sig + 4 u32. Each BIF table entry = 12 bytes; each RES entry = 14 bytes. */
const KEY_HEADER_SIZE = 24;
const KEY_BIF_ENTRY_SIZE = 12;
const KEY_RES_ENTRY_SIZE = 14;

/** Locator encoding shared with BIFImporter: high 12 bits = archive, low 14 = entry. */
export const KEY_BIF_INDEX_SHIFT = 20;
export const KEY_ENTRY_INDEX_MASK = 0x3fff;

/**
 * @typedef {Object} KeyBifEntry
 * @property {string} name path as stored in KEY (normalized separators, e.g. `DATA/CHITIN.BIF`)
 * @property {number} fileSize declared archive size
 * @property {number} locator archive locator
 * @property {string|null} resolvedPath host path when found on the filesystem
 */

/**
 * @typedef {Object} KeyResourceEntry
 * @property {string} resRef 1-8 chars, upper case
 * @property {number} type SClassID as stored in the KEY file
 * @property {number} locator
 */

/**
 * Split a resource id like `ar0100.bcs` into `{ name, ext }`.
 * @param {string} id
 * @returns {{ name: string, ext: string | undefined }}
 */
export function splitResourceId(id) {
	const dot = id.lastIndexOf(".");
	if (dot === -1) return { name: id, ext: undefined };
	return { name: id.slice(0, dot), ext: id.slice(dot + 1) };
}

/**
 * Normalize a ResRef the way GemRB stores them (upper case).
 * @param {string} resRef
 * @returns {string}
 */
export function normalizeResRef(resRef) {
	return resRef.toUpperCase();
}

/**
 * @param {number} locator
 * @returns {{ bifIndex: number, entryIndex: number }}
 */
export function splitLocator(locator) {
	return {
		bifIndex: (locator & 0xfff00000) >>> KEY_BIF_INDEX_SHIFT,
		entryIndex: locator & KEY_ENTRY_INDEX_MASK,
	};
}

/** In-memory index of one chitin.key. */
export class ChitinKey {
	/**
	 * @param {KeyBifEntry[]} bifs
	 * @param {Map<string, KeyResourceEntry>} resources keyed `RESREF:TYPE`
	 */
	constructor(bifs, resources) {
		/** @type {KeyBifEntry[]} */
		this.bifs = bifs;
		/** @type {Map<string, KeyResourceEntry>} */
		this.resources = resources;
	}

	/** Number of indexed (non-sentinel) resources. */
	get resourceCount() {
		return this.resources.size;
	}

	/**
	 * @param {string} resRef
	 * @param {number} type
	 * @returns {boolean}
	 */
	has(resRef, type) {
		return this.resources.has(`${normalizeResRef(resRef)}:${type}`);
	}

	/**
	 * @param {string} resRef
	 * @param {number} type
	 * @returns {KeyResourceEntry|undefined}
	 */
	lookup(resRef, type) {
		return this.resources.get(`${normalizeResRef(resRef)}:${type}`);
	}
}

/**
 * Parse a chitin.key from random access.
 *
 * @param {import("./contracts.js").RandomAccessFile} file
 * @returns {Promise<ChitinKey>}
 */
export async function parseChitinKey(file) {
	const headerBytes = await file.read(0, Math.min(KEY_HEADER_SIZE, file.size));
	const header = new BinaryReader(headerBytes, file.name);
	if (!header.checkSignature(0, KEY_SIGNATURE)) {
		if (header.checkSignature(0, KEY_EE_SIGNATURE)) {
			throw new UnsupportedFormatError("Enhanced Edition KEY V1.1 is not supported in v1.0", {
				file: file.name,
			});
		}
		throw new BinaryFormatError("File has an invalid signature (expected 'KEY V1  ')", {
			file: file.name,
			offset: 0,
		});
	}
	header.seek(8);
	const bifCount = header.readU32();
	const resCount = header.readU32();
	const bifOffset = header.readU32();
	const resOffset = header.readU32();

	if (bifCount > file.size / KEY_BIF_ENTRY_SIZE) {
		throw new BinaryFormatError(`BIF count ${bifCount} exceeds file size`, { file: file.name });
	}
	if (resCount > file.size / KEY_RES_ENTRY_SIZE) {
		throw new BinaryFormatError(`Resource count ${resCount} exceeds file size`, {
			file: file.name,
		});
	}

	// BIF table: fixed records; the path strings live in a separate region.
	/** @type {KeyBifEntry[]} */
	const bifs = [];
	if (bifCount > 0) {
		const bifTableSize = bifCount * KEY_BIF_ENTRY_SIZE;
		if (bifOffset + bifTableSize > file.size) {
			throw new BinaryFormatError("BIF table extends past end of file", {
				file: file.name,
				offset: bifOffset,
			});
		}
		const bifTable = new BinaryReader(await file.read(bifOffset, bifTableSize), file.name);
		const pending = [];
		let stringsFrom = file.size;
		let stringsTo = 0;
		for (let i = 0; i < bifCount; i++) {
			const fileSize = bifTable.readU32();
			const nameOffset = bifTable.readU32();
			const nameLength = bifTable.readU16();
			const locator = bifTable.readU16();
			if (nameOffset + nameLength > file.size) {
				throw new BinaryFormatError("BIF name extends past end of file", {
					file: file.name,
					offset: nameOffset,
				});
			}
			stringsFrom = Math.min(stringsFrom, nameOffset);
			stringsTo = Math.max(stringsTo, nameOffset + nameLength);
			pending.push({ fileSize, nameOffset, nameLength, locator });
		}
		const strings = new BinaryReader(
			await file.read(stringsFrom, stringsTo - stringsFrom),
			file.name,
		);
		for (const entry of pending) {
			strings.seek(entry.nameOffset - stringsFrom);
			let name = strings.readFixed(entry.nameLength);
			// Port of KEYImporter path normalization (backslashes, IWD leading slash, MAC ':').
			if (name.startsWith("\\")) name = name.slice(1);
			name = name.replaceAll("\\", "/").replaceAll(":", "/");
			bifs.push({ name, fileSize: entry.fileSize, locator: entry.locator, resolvedPath: null });
		}
	}

	// Resource table.
	/** @type {Map<string, KeyResourceEntry>} */
	const resources = new Map();
	if (resCount > 0) {
		const resTableSize = resCount * KEY_RES_ENTRY_SIZE;
		if (resOffset + resTableSize > file.size) {
			throw new BinaryFormatError("Resource table extends past end of file", {
				file: file.name,
				offset: resOffset,
			});
		}
		const resTable = new BinaryReader(await file.read(resOffset, resTableSize), file.name);
		for (let i = 0; i < resCount; i++) {
			const resRef = normalizeResRef(resTable.readResRef());
			const type = resTable.readU16();
			const locator = resTable.readU32();
			// A trailing empty sentinel exists in real KEY files; skip it.
			if (resRef === "") continue;
			resources.set(`${resRef}:${type}`, { resRef, type, locator });
		}
	}

	return new ChitinKey(bifs, resources);
}
