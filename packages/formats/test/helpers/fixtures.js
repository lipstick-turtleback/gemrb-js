// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Binary fixture builders for parser tests (mirrors the formats as written
 * by BioWare tools / GemRB writers).
 */

export function bufferWriter() {
	const parts = [];
	return {
		/** @param {Uint8Array|number[]|string} data */
		push(data) {
			if (typeof data === "string") parts.push(new TextEncoder().encode(data));
			else parts.push(Uint8Array.from(data));
			return this;
		},
		u8(v) {
			return this.push([v & 0xff]);
		},
		u16(v) {
			return this.push([v & 0xff, (v >>> 8) & 0xff]);
		},
		u32(v) {
			return this.push([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);
		},
		get size() {
			return parts.reduce((n, p) => n + p.length, 0);
		},
		build() {
			const out = new Uint8Array(this.size);
			let at = 0;
			for (const p of parts) {
				out.set(p, at);
				at += p.length;
			}
			return out;
		},
	};
}

/** ResRef field: 8 bytes, padded with NUL. */
export function resRef(name) {
	const bytes = new Uint8Array(8);
	bytes.set(new TextEncoder().encode(name.slice(0, 8)));
	return bytes;
}

/** @returns {import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile} */
export function memoryRandomAccess(name, bytes) {
	return {
		name,
		size: bytes.length,
		readSync(offset, length) {
			if (offset < 0 || offset + length > bytes.length) throw new RangeError("out of bounds");
			return bytes.subarray(offset, offset + length);
		},
		async read(offset, length) {
			return this.readSync(offset, length);
		},
		async close() {},
	};
}

/**
 * Synthetic chitin.key.
 * @param {{ bifs?: { name: string, locator?: number }[], resources: { ref: string, type: number, locator: number }[], sentinel?: boolean }} spec
 */
export function buildKey({ bifs = [], resources = [], sentinel = true }) {
	const header = bufferWriter();
	const bifTable = bufferWriter();
	const names = bufferWriter();
	const resTable = bufferWriter();

	const headerSize = 24;
	const bifEntrySize = 12;
	// Names region lives directly after the fixed BIF table in GemRB KEY files.
	let namesCursor = headerSize + bifs.length * bifEntrySize;
	for (const bif of bifs) {
		const nameBytes = new TextEncoder().encode(bif.name);
		bifTable
			.u32(1024) // declared file size (unused by parser logic beyond storage)
			.u32(namesCursor)
			.u16(nameBytes.length)
			.u16(bif.locator ?? 0);
		names.push(nameBytes);
		namesCursor += nameBytes.length;
	}

	for (const res of resources) {
		resTable.push(resRef(res.ref)).u16(res.type).u32(res.locator);
	}
	if (sentinel) resTable.push(new Uint8Array(14)); // trailing empty sentinel

	const bifTableBytes = bifTable.build();
	const namesBytes = names.build();
	const resTableBytes = resTable.build();

	header
		.push("KEY V1  ")
		.u32(bifs.length)
		.u32(resources.length + (sentinel ? 1 : 0))
		.u32(headerSize)
		.u32(headerSize + bifTableBytes.length + namesBytes.length);

	const out = new Uint8Array(
		header.size + bifTableBytes.length + namesBytes.length + resTableBytes.length,
	);
	let at = 0;
	for (const part of [header.build(), bifTableBytes, namesBytes, resTableBytes]) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/**
 * Synthetic uncompressed BIFFV1 archive with file entries.
 * @param {{ files: { locator: number, type: number, data: Uint8Array|string }[] }} spec
 */
export function buildBif({ files }) {
	const headerSize = 20; // 8 sig + 3 u32 (file count, tile count, data offset)
	const entryTable = bufferWriter();
	const dataOffset = headerSize + files.length * 16;
	let cursor = dataOffset;
	for (const f of files) {
		const size =
			typeof f.data === "string" ? new TextEncoder().encode(f.data).length : f.data.length;
		entryTable.u32(f.locator).u32(cursor).u32(size).u16(f.type).u16(0);
		cursor += size;
	}
	const head = bufferWriter().push("BIFFV1  ").u32(files.length).u32(0).u32(headerSize);
	const out = new Uint8Array(cursor);
	let at = 0;
	const headBytes = head.build();
	const tableBytes = entryTable.build();
	out.set(headBytes, at);
	at += headBytes.length;
	out.set(tableBytes, at);
	at += tableBytes.length;
	for (const f of files) {
		const bytes = typeof f.data === "string" ? new TextEncoder().encode(f.data) : f.data;
		out.set(bytes, at);
		at += bytes.length;
	}
	return out;
}

/**
 * Synthetic TLK with present-string entries.
 * `language` is the header's language id (8 = German, …): TLKImporter::HasAltTLK
 * (TLKImporter.cpp:426–430) is "id is not 0", so a non-zero id marks an install
 * that also ships dialogf.tlk.
 * @param {{ strings: { text: string, flags?: number, sound?: string }[], language?: number,
 *   encode?: (text: string) => Uint8Array }} spec
 */
export function buildTlk({
	strings,
	language = 0,
	// UTF-8 by default; a test that pins a charset passes its own encoder (r2055).
	encode = (text) => new TextEncoder().encode(text),
}) {
	const headerSize = 18;
	const tableSize = strings.length * 26;
	const stringsRegionOffset = headerSize + tableSize;
	const table = bufferWriter();
	const textRegion = bufferWriter();
	let textCursor = 0;
	for (const s of strings) {
		const textBytes = encode(s.text);
		table
			.u16(s.flags ?? 1)
			.push(resRef(s.sound ?? ""))
			.u32(0)
			.u32(0)
			.u32(textCursor)
			.u32(textBytes.length);
		textRegion.push(textBytes);
		textCursor += textBytes.length;
	}
	const head = bufferWriter()
		.push("TLK V1  ")
		.u16(language)
		.u32(strings.length)
		.u32(stringsRegionOffset);
	const headBytes = head.build();
	const tableBytes = table.build();
	const textBytes = textRegion.build();
	const out = new Uint8Array(headBytes.length + tableBytes.length + textBytes.length);
	out.set(headBytes, 0);
	out.set(tableBytes, headBytes.length);
	out.set(textBytes, headBytes.length + tableBytes.length);
	return out;
}
