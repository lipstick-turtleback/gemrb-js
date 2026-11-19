// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TLKImporter/TLKImporter.cpp plugins/TLKImporter/TLKImporter.h
// Purpose: TLKImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): TLK byte decode folded into this engine plugin ---
// Moved from @grb/core formats/tlk.js (GemRB single-file importer location).
// Core primitives (BinaryReader/ByteWriter/errors) imported transitionally; transport
// conversion to core/Streams DataStream follows. Record shape unchanged.

import { BinaryFormatError } from "./../../core/errors.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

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
 * TLK dialog strings — port of GemRB `plugins/TLKImporter/TLKImporter.cpp`.
 *
 * Layout (original v1.0):
 *   0:  "TLK V1  "
 *   8:  u16 language flags, 10: u32 entry count, 14: u32 string data offset
 *   18: entries, 26 bytes each:
 *       u16 flags, 8-byte sound ResRef, u32 volume, u32 pitch,
 *       u32 text offset (relative to string data), u32 text length
 * Text encoding: Windows-1252.
 *
 * Tag resolution ([CHARNAME], [PLAYER1], …) is a dialog-layer feature and
 * deliberately not implemented here yet; raw strings are returned.
 */

const TLK_SIGNATURE = "TLK V1  ";
const TLK_HEADER_SIZE = 18;
const TLK_ENTRY_SIZE = 26;

/** TLK entry flags. */
export const TLK_FLAG_PRESENT = 1;
export const TLK_FLAG_SOUND = 2;
export const TLK_FLAG_WILD_SURROUND = 4;

export class Tlk {
	/**
	 * @param {import("../../../../core/src/resources/contracts.js").RandomAccessFile} file
	 * @param {{ count: number, stringsOffset: number, language: number }} header
	 */
	constructor(file, header) {
		this.file = file;
		this.count = header.count;
		this.stringsOffset = header.stringsOffset;
		this.language = header.language;
		// GemRB LoadEncoding (Interface.cpp:1606–1612): EEs ship UTF-8 TLKs; the
		// classic games use the windows-1252 codepage. The caller selects it.
		this.encoding = header.encoding ?? "windows-1252";
	}

	/**
	 * Decode the fixed entry at `strref` — a synchronous read, like TLKImporter's FileStream.
	 * @param {number} strref
	 * @returns {{ flags: number, soundRef: string, offset: number, length: number } | null}
	 *   null when the strref is out of range
	 */
	getEntrySync(strref) {
		if (strref < 0 || strref >= this.count) return null;
		const at = TLK_HEADER_SIZE + strref * TLK_ENTRY_SIZE;
		const raw = this.file.readSync(at, TLK_ENTRY_SIZE);
		const r = new MemoryStream(this.file.name, raw);
		const flags = r.readWord();
		const soundRef = r.readResRef();
		r.seek(r.Pos + 8, GEM_STREAM_START); // volume + pitch variance, unused by BG2
		const offset = r.readDword();
		const length = r.readDword();
		return { flags, soundRef, offset, length };
	}

	/**
	 * @param {number} strref
	 * @returns {string} empty string for missing/unset entries
	 */
	getStringSync(strref) {
		const entry = this.getEntrySync(strref);
		if (!entry || entry.length === 0 || !(entry.flags & TLK_FLAG_PRESENT)) return "";
		const text = this.file.readSync(this.stringsOffset + entry.offset, entry.length);
		return new TextDecoder(this.encoding).decode(text);
	}

	async getEntry(strref) {
		return this.getEntrySync(strref);
	}

	async getString(strref) {
		return this.getStringSync(strref);
	}
}

/**
 * Open a TLK synchronously (TLKImporter::Open reads the header from its FileStream).
 * @param {import("../../core/Resources/contracts.js").RandomAccessFile} file
 * @returns {Tlk}
 */
export function parseTlkSync(file, { encoding = "windows-1252" } = {}) {
	const head = new MemoryStream(file.name, file.readSync(0, Math.min(TLK_HEADER_SIZE, file.size)));
	if (!__checkSig(head, 0, TLK_SIGNATURE)) {
		throw new BinaryFormatError("Not a valid TLK file (missing 'TLK V1  ')", {
			file: file.name,
			offset: 0,
		});
	}
	head.seek(8, GEM_STREAM_START);
	const language = head.readWord();
	const count = head.readDword();
	const stringsOffset = head.readDword();
	if (TLK_HEADER_SIZE + count * TLK_ENTRY_SIZE > file.size) {
		throw new BinaryFormatError(`TLK entry table (${count} entries) exceeds file size`, {
			file: file.name,
		});
	}
	if (stringsOffset > file.size) {
		throw new BinaryFormatError("TLK string data offset exceeds file size", {
			file: file.name,
		});
	}
	return new Tlk(file, { count, stringsOffset, language, encoding });
}

/**
 * @param {import("../../../../core/src/resources/contracts.js").RandomAccessFile} file
 * @returns {Promise<Tlk>}
 */
export async function parseTlk(file, { encoding = "windows-1252" } = {}) {
	return parseTlkSync(file, { encoding });
}
