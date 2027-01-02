// SPDX-License-Identifier: GPL-2.0-or-later
// Synchronous reads of a Blob/File on the page — the browser half of the engine's synchronous
// GemRB read path (PosixFile → platform readSync). The File System Access and OPFS APIs are
// asynchronous on the page, but a synchronous XMLHttpRequest of a `blob:` URL made from
// `file.slice(a, b)` blocks until the bytes are in (bytes travel as an x-user-defined string:
// each char's low byte is one byte). Measured on Chromium: 200 random reads, 26 MB, ~180 ms.
// Engine reads go through the shared block cache (block-cache.js): one blob read per 1 MiB block of
// an original file, not one per resource.

import { blobSourceId, blockCache } from "./block-cache.js";

/** Read `length` bytes at `offset` of a Blob, synchronously. */
export function readBlobSync(blob, offset, length) {
	if (length === 0) return new Uint8Array(0);
	const url = URL.createObjectURL(blob.slice(offset, offset + length));
	try {
		const x = new XMLHttpRequest();
		x.open("GET", url, false);
		x.overrideMimeType("text/plain; charset=x-user-defined");
		x.send();
		const t = x.responseText;
		if (t.length !== length) {
			throw new RangeError(`short blob read: wanted ${length}, got ${t.length}`);
		}
		const out = new Uint8Array(length);
		for (let i = 0; i < length; i++) out[i] = t.charCodeAt(i) & 0xff;
		return out;
	} finally {
		URL.revokeObjectURL(url);
	}
}

/**
 * RandomAccessFile over a Blob/File: `readSync` for the engine, `read` for host tooling.
 * @implements {import("@gemrb-js/formats/core/Resources/contracts.js").RandomAccessFile}
 */
export class BlobRandomAccessFile {
	/** @param {Blob} blob @param {string} name */
	constructor(blob, name) {
		this.blob = blob;
		this.name = name;
		this.size = blob.size;
	}

	/** Its name in the block cache. */
	get source() {
		return blobSourceId(this.blob);
	}

	#check(offset, length) {
		if (offset < 0 || length < 0 || offset + length > this.size) {
			throw new RangeError(
				`read ${length}@${offset} out of bounds for ${this.name} (${this.size})`,
			);
		}
	}

	readSync(offset, length) {
		this.#check(offset, length);
		if (length === 0) return new Uint8Array(0);
		return blockCache.read(blobSourceId(this.blob), this.size, offset, length, (a, b) =>
			readBlobSync(this.blob, a, b - a),
		);
	}

	/** Bring a range into memory in the background (READAHEAD-1). */
	willNeed(offset, length) {
		return blockCache.fill(
			blobSourceId(this.blob),
			this.size,
			offset,
			length,
			async (start, end) => {
				return new Uint8Array(await this.blob.slice(start, end).arrayBuffer());
			},
		);
	}

	async read(offset, length) {
		this.#check(offset, length);
		return new Uint8Array(await this.blob.slice(offset, offset + length).arrayBuffer());
	}

	close() {}
}
