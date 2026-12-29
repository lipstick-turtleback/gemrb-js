// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/KEYImporter/KEYImporter.cpp plugins/KEYImporter/KEYImporter.h
// Purpose: KEYImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): chitin.key decode moved from @grb/core formats/key.js
// into the engine KEYImporter plugin. BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError } from "../../core/errors.js";
import { ResourceSource, typeExt } from "../../core/ResourceSource.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { FileStream } from "../../core/Streams/FileStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { ExtFilter } from "../../core/System/FileFilters.js";
import { DirectoryIterator, fileExists, PathDelimiter, pathJoin } from "../../core/System/VFS.js";
import { SClassID } from "../../includes/SClassID.js";
import { BIFImporter } from "../BIFImporter/BIFImporter.js";

// BinaryReader->MemoryStream adapters (faithful semantics): checkSignature reads at
// an absolute offset without moving the cursor; readText decodes windows-1252 with no
// NUL handling; slice is a zero-copy bounded window.
const __checkSig = (ms, offset, sig) => {
	if (offset < 0 || offset + sig.length > ms.size) return false;
	for (let i = 0; i < sig.length; i++) if (ms.data[offset + i] !== sig.charCodeAt(i)) return false;
	return true;
};
const __readText = (ms, n) => {
	const b = ms.read(n);
	return b === StreamError ? "" : new TextDecoder("windows-1252").decode(b);
};

/**
 * KEY archive index — port of GemRB `plugins/KEYImporter/KEYImporter.cpp`.
 *
 * A `chitin.key` maps `RESREF:TYPE` locators to `(bif index, entry index)`
 * inside BIF archives. The demo game ships a KEY with zero BIFs whose
 * resources are served from loose override files instead — GemRB supports
 * this "BIFF-less" mode and we keep it.
 *
 * Scope: the oracle accepts exactly one signature — `strncmp(Signature, "KEY V1  ", 8)`
 * (KEYImporter.cpp:102) — and knows no other version, so a foreign prefix is simply an
 * invalid file. r1690 W10-PLG-7: the port had invented an "Enhanced Edition `KEY V1.1`"
 * signature with its own refusal; neither GemRB nor NearInfinity (`KeyFile.java:97,600`)
 * has such a version, and the invented branch hid the real answer (a bad signature).
 */

const KEY_SIGNATURE = "KEY V1  ";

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
 * @param {import("../../core/Resources/contracts.js").RandomAccessFile} file
 * @returns {Promise<ChitinKey>}
 */
export async function parseChitinKey(file) {
	const headerBytes = await file.read(0, Math.min(KEY_HEADER_SIZE, file.size));
	const header = new MemoryStream(file.name, headerBytes);
	if (!__checkSig(header, 0, KEY_SIGNATURE)) {
		// KEYImporter.cpp:102 — one compare, no version dispatch
		throw new BinaryFormatError("File has an invalid signature (expected 'KEY V1  ')", {
			file: file.name,
			offset: 0,
		});
	}
	header.seek(8, GEM_STREAM_START);
	const bifCount = header.readDword();
	const resCount = header.readDword();
	const bifOffset = header.readDword();
	const resOffset = header.readDword();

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
		const bifTable = new MemoryStream(file.name, await file.read(bifOffset, bifTableSize));
		const pending = [];
		let stringsFrom = file.size;
		let stringsTo = 0;
		for (let i = 0; i < bifCount; i++) {
			const fileSize = bifTable.readDword();
			const nameOffset = bifTable.readDword();
			const nameLength = bifTable.readWord();
			const locator = bifTable.readWord();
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
		const strings = new MemoryStream(
			file.name,
			await file.read(stringsFrom, stringsTo - stringsFrom),
		);
		for (const entry of pending) {
			strings.seek(entry.nameOffset - stringsFrom, GEM_STREAM_START);
			let name = strings.readRTrimString(entry.nameLength);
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
		const resTable = new MemoryStream(file.name, await file.read(resOffset, resTableSize));
		for (let i = 0; i < resCount; i++) {
			const resRef = normalizeResRef(resTable.readResRef());
			const type = resTable.readWord();
			const locator = resTable.readDword();
			// A trailing empty sentinel exists in real KEY files; skip it.
			if (resRef === "") continue;
			// KEYImporter.cpp:161–164 — `resources.emplace(key, ResLocator)` keeps the FIRST
			// entry for a duplicate (resref, type); the port's `set` overwrote it, so the two
			// halves of one cache disagreed (open() already kept the first, r1705).
			const key = `${resRef}:${type}`;
			if (!resources.has(key)) resources.set(key, { resRef, type, locator });
		}
	}

	return new ChitinKey(bifs, resources);
}

// --- KEYImporter (KEYImporter.cpp/.h) — the synchronous ResourceSource plugin -----------------

/** MAX_CD (InterfaceConfig.h:24). */
export const MAX_CD = 6;

/**
 * The folders of CD `i + 1` when the settings name none (InterfaceConfig.cpp:345–349): `CD2` beside the key file, or in
 * the data folder. Icewind Dale II keeps 85 of its 133 archives in the first.
 * @param {string} gamePath
 * @param {string} dataPath
 * @param {number} i counts from 0
 * @returns {string[]}
 */
export const defaultCDFolders = (gamePath, dataPath, i) => [
	pathJoin(gamePath, `CD${i + 1}`),
	pathJoin(gamePath, dataPath, `CD${i + 1}`),
];

/** AddCBF (KEYImporter.cpp:16–28) — replaces whatever follows the LAST dot
 * with "cbf" (any extension, not just .bif: foo.txt → foo.cbf); no dot →
 * append. */
function addCBF(file) {
	const dot = file.lastIndexOf(".");
	return dot !== -1 ? `${file.slice(0, dot)}.cbf` : `${file}.cbf`;
}

/** PathExists (KEYImporter.cpp:27–38). */
function pathExistsIn(entry, path) {
	entry.path = pathJoin(path, entry.name);
	if (fileExists(entry.path)) return true;
	entry.path = pathJoin(path, addCBF(entry.name));
	return fileExists(entry.path);
}

/** FindBIF (KEYImporter.cpp:52–77). */
function findBIF(entry, config, log) {
	entry.cd = 0;
	entry.found = pathExistsIn(entry, config.GamePath);
	if (entry.found) return;
	// also check the data/Data path for gog
	entry.found = pathExistsIn(entry, pathJoin(config.GamePath, config.GameDataPath));
	if (entry.found) return;
	for (let i = 0; i < config.CD.length; i++) {
		for (const cdPath of [].concat(config.CD[i] ?? [])) {
			if (pathExistsIn(entry, cdPath)) {
				entry.found = true;
				entry.cd = i;
				return;
			}
		}
	}
	log?.("ERROR", `Cannot find ${entry.name}...`);
}

export const keyMapKey = (ref, type) => `${String(ref).toUpperCase()}\u0000${type}`;

export class KEYImporter extends ResourceSource {
	/**
	 * @param {{GamePath:string, GameDataPath:string, CD:Array<string|string[]>}} config core->config
	 * @param {(level:string, msg:string, owner?:string)=>void} [log]
	 */
	constructor(config, log = null) {
		super();
		this.config = config;
		this.log = log;
		/** @type {{name:string, BIFLocator:number, path:string, cd:number, found:boolean}[]} */
		this.biffiles = [];
		/** @type {Map<string, number>} MapKey(ref,type) → ResLocator */
		this.resources = new Map();
	}

	/** Open (KEYImporter.cpp:77–167). */
	open(resfile, desc = "") {
		this.description = desc;
		const f = FileStream.openFile(resfile);
		if (!f) {
			// Check for backslashes (false escape characters) — KEYImporter.cpp:95–98
			if (resfile.includes("\\ ")) {
				this.log?.(
					"MESSAGE",
					"Escaped space(s) detected in path!. Do not escape spaces in your GamePath!",
				);
			}
			this.log?.("ERROR", "Cannot open Chitin.key");
			// upstream's second/third lines carry the owner "KeyImporter" (sic)
			this.log?.(
				"ERROR",
				"This means you set the GamePath config variable incorrectly.",
				"KeyImporter",
			);
			this.log?.(
				"ERROR",
				"It must point to the directory that holds a readable Chitin.key",
				"KeyImporter",
			);
			return false;
		}
		const sig = f.read(8);
		if (sig === StreamError || String.fromCharCode(...sig) !== KEY_SIGNATURE) {
			this.log?.("ERROR", "File has an Invalid Signature.");
			return false;
		}
		const bifCount = f.readDword();
		const resCount = f.readDword();
		const bifOffset = f.readDword();
		const resOffset = f.readDword();
		for (let i = 0; i < bifCount; i++) {
			f.seek(bifOffset + 12 * i, GEM_STREAM_START);
			f.readDword(); // BifLen
			const asciizOffset = f.readDword();
			let asciizLen = f.readWord();
			const be = { name: "", BIFLocator: f.readWord(), path: "", cd: 0, found: false };
			f.seek(asciizOffset, GEM_STREAM_START);
			const raw = f.read(asciizLen);
			let name = raw === StreamError ? "" : String.fromCharCode(...raw);
			// IWD ToTL: \\data\\zcHMar.bif
			if (name[0] === "\\") {
				name = name.slice(1);
				asciizLen -= 1;
			}
			// some MAC versions use : as delimiter; names keep their trailing NUL like upstream
			be.name = name.replace(/[\\:]/g, PathDelimiter).replace(/\0+$/, "");
			findBIF(be, this.config, this.log);
			this.biffiles.push(be);
		}
		f.seek(resOffset, GEM_STREAM_START);
		const table = f.read(resCount * 14);
		if (table === StreamError) return false;
		const dv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		for (let i = 0, o = 0; i < resCount; i++, o += 14) {
			let ref = "";
			for (let c = 0; c < 8; c++) {
				const b = table[o + c];
				if (!b) break;
				ref += String.fromCharCode(b);
			}
			// KEYImporter.cpp:161–164 reads via ReadResRef = ReadRTrimString(8):
			// NUL-terminate, then rtrim "\n\t\r " (no case change here; the
			// lookup key normalizes case in keyMapKey).
			ref = ref.replace(/[\n\t\r ]+$/, "");
			const type = dv.getUint16(o + 8, true);
			const resLocator = dv.getUint32(o + 10, true);
			// KEYImporter.cpp:161–164 — resources is unordered_map and emplace keeps
			// the FIRST entry for a duplicate (resref,type) key
			const key = keyMapKey(ref, type);
			if (ref !== "" && !this.resources.has(key)) this.resources.set(key, resLocator);
		}
		return true;
	}

	/** MergeBifsFromPath (KEYImporter.cpp:174–197) — language-aware BIF overrides. */
	mergeBifsFromPath(path) {
		const dirIt = new DirectoryIterator(path);
		dirIt.setFilterPredicate(new ExtFilter("bif"));
		for (; dirIt.valid(); dirIt.next()) {
			const name = dirIt.getName();
			const checkName = `data/${name}`;
			const idx = this.biffiles.findIndex(
				(bif) => bif.name.slice(0, checkName.length) === checkName,
			);
			if (idx !== -1) {
				this.biffiles[idx] = {
					name,
					BIFLocator: 0,
					path: pathJoin(path, name),
					cd: 0,
					found: true,
				};
			}
		}
	}

	/** HasResource (KEYImporter.cpp:206–214) — type is SClass_ID or ResourceDesc. */
	hasResource(resname, type) {
		const t = typeof type === "number" ? type : type.getKeyType();
		return this.resources.has(keyMapKey(resname, t));
	}

	/** GetStream (KEYImporter.cpp:211–249). */
	getStream(resname, type) {
		if (type === 0) return null;
		const resLocator = this.resources.get(keyMapKey(resname, type));
		if (resLocator === undefined) return null;
		const ret = this.#archiveOf(resLocator)?.getStream(resLocator, type);
		if (ret) {
			ret.filename = `${resname}.${typeExt(type)}`.toLowerCase();
			return ret;
		}
		return null;
	}

	/** Port addition (READAHEAD-1): the hint for the file GetStream would open. Tiles are read page by page, not whole. */
	willNeed(resname, type) {
		const resLocator = this.resources.get(keyMapKey(resname, type));
		if (resLocator === undefined || type === SClassID.IE_TIS_CLASS_ID) return null;
		return this.#archiveOf(resLocator)?.willNeed(resLocator) ?? null;
	}

	#archiveOf(resLocator) {
		const bifnum = (resLocator & 0xfff00000) >>> 20;
		// supports BIFF-less, KEY'd games (demo)
		if (bifnum >= this.biffiles.length) return null;
		const bif = this.biffiles[bifnum];
		if (!bif.found) {
			this.log?.("ERROR", `Cannot find ${bif.name}... Resource unavailable.`);
			return null;
		}
		// Port addition (ARCHIVE-1): the opened archive stays, one per file of the key. Upstream opens it
		// and reads its directory again for every resource (KEYImporter.cpp:234–240).
		if (!bif.archive) {
			const ai = new BIFImporter();
			if (ai.openArchive(bif.path) === -1) {
				this.log?.("ERROR", `Cannot open archive ${bif.path}`);
				return null;
			}
			bif.archive = ai;
		}
		return bif.archive;
	}

	/** GetResource (KEYImporter.cpp:256–262) — word masking is the bcs==bs synonym hack. */
	getResource(resname, type) {
		const t = typeof type === "number" ? type & 0xffff : type.getKeyType();
		return this.getStream(resname, t);
	}
}
