// SPDX-License-Identifier: GPL-2.0-or-later
// One in-memory cache of the original game files' bytes, shared by every synchronous read source
// (blob slices of picked/OPFS files, HTTP ranges). The engine reads like GemRB — many small
// FileStream reads (ReadDword…), and KEYImporter reopens a BIF for every resource — so caching
// per open file would refetch constantly. Here bytes are cached per *original file* in 1 MiB
// blocks: a small file (KEY, TLK index, loose override) is one block = read whole once; a big BIF
// is read block by block as resources inside it are asked for, never per resource. LRU-bounded.

export const BLOCK_SIZE = 1 << 20;
const DEFAULT_BUDGET = 384 * 1024 * 1024;

class BlockCache {
	constructor(budget = DEFAULT_BUDGET) {
		this.budget = budget;
		/** @type {Map<string, Uint8Array>} `${source}:${block}` → bytes (insertion-order LRU) */
		this.blocks = new Map();
		this.bytes = 0;
		/** reads = engine readSync calls; fetches = underlying blob/HTTP reads */
		this.stats = { reads: 0, fetches: 0, fetchedBytes: 0 };
	}

	#block(source, index, size, fetchRange) {
		const key = `${source}:${index}`;
		const hit = this.blocks.get(key);
		if (hit) {
			this.blocks.delete(key);
			this.blocks.set(key, hit);
			return hit;
		}
		const start = index * BLOCK_SIZE;
		const end = Math.min(size, start + BLOCK_SIZE);
		const bytes = fetchRange(start, end);
		// A short read (a 206 or 200 body smaller than asked) must not be cached: a short
		// block made `read` stop advancing and spin forever (rule 21). Fail like a short
		// fread instead, naming the file (rule 12).
		if (!bytes || bytes.length !== end - start) {
			throw new RangeError(
				`short read on ${source}: block ${index} wanted ${end - start} bytes, got ${bytes?.length ?? 0}`,
			);
		}
		this.stats.fetches++;
		this.stats.fetchedBytes += bytes.length;
		this.blocks.set(key, bytes);
		this.bytes += bytes.length;
		while (this.bytes > this.budget && this.blocks.size > 1) {
			const [oldKey, old] = this.blocks.entries().next().value;
			this.blocks.delete(oldKey);
			this.bytes -= old.length;
		}
		return bytes;
	}

	/**
	 * Read `length` bytes at `offset` of a source of `size` bytes through the block cache.
	 * @param {string} source stable id of the original file
	 * @param {(start: number, end: number) => Uint8Array} fetchRange reads [start, end) synchronously
	 */
	read(source, size, offset, length, fetchRange) {
		this.stats.reads++;
		const first = Math.floor(offset / BLOCK_SIZE);
		const last = Math.floor((offset + Math.max(length, 1) - 1) / BLOCK_SIZE);
		if (first === last) {
			const block = this.#block(source, first, size, fetchRange);
			const from = offset - first * BLOCK_SIZE;
			return block.slice(from, from + length);
		}
		const out = new Uint8Array(length);
		let done = 0;
		while (done < length) {
			const pos = offset + done;
			const b = Math.floor(pos / BLOCK_SIZE);
			const block = this.#block(source, b, size, fetchRange);
			const from = pos - b * BLOCK_SIZE;
			const n = Math.min(length - done, block.length - from);
			// A request running past EOF leaves `n` at 0 once `pos` reaches `size`;
			// without this guard `done` never advances (rule 21). The callers bound
			// their reads, so this only protects a future one (found-issues HOST-2).
			if (n <= 0) break;
			out.set(block.subarray(from, from + n), done);
			done += n;
		}
		// a short tail, exactly like the single-block `slice` above (Uint8Array.slice
		// clamps at EOF) — the read never pads with invented zero bytes.
		return done === length ? out : out.subarray(0, done);
	}

	clear() {
		this.blocks.clear();
		this.bytes = 0;
	}
}

/** The page-wide cache (inspect `blockCache.stats`; tune `blockCache.budget`). */
export const blockCache = new BlockCache();

const blobIds = new WeakMap();
let nextBlobId = 0;
/** A stable cache id for a Blob/File object (the same File is the same original file). */
export function blobSourceId(blob) {
	let id = blobIds.get(blob);
	if (id === undefined) {
		id = `blob${++nextBlobId}`;
		blobIds.set(blob, id);
	}
	return id;
}
