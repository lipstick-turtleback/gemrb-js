// SPDX-License-Identifier: GPL-2.0-or-later
// One in-memory cache of the original game files' bytes, shared by every synchronous read source
// (blob slices of picked/OPFS files, HTTP ranges). The engine reads like GemRB — many small
// FileStream reads (ReadDword…), and KEYImporter reopens a BIF for every resource — so caching
// per open file would refetch constantly. Here bytes are cached per *original file* in 128 KiB
// blocks. A synchronous read holds the frame for as long as it takes, and 1 MiB takes five times as
// long as 128 KiB: a sound of a few kilobytes does not wait for its whole neighbourhood
// (READBLOCK-1). Missing blocks side by side come in one request, and a file that is read in order
// is read further ahead each time, up to 1 MiB, as an operating system does. LRU-bounded.

export const BLOCK_SIZE = 1 << 17;
/** The most blocks fetched beyond what was asked for: 1 MiB in one request. */
const MAX_AHEAD = 8;
const DEFAULT_BUDGET = 384 * 1024 * 1024;

class BlockCache {
	constructor(budget = DEFAULT_BUDGET) {
		this.budget = budget;
		/** @type {Map<string, Uint8Array>} `${source}:${block}` → bytes (insertion-order LRU) */
		this.blocks = new Map();
		this.bytes = 0;
		/** @type {Map<string, {next: number, count: number}>} where a file read in order goes on; one entry per file */
		this.ahead = new Map();
		/** @type {Map<string, Promise<void>>} blocks on their way, by the same key */
		this.coming = new Map();
		/** reads = engine readSync calls; fetches = underlying blob/HTTP reads */
		this.stats = { reads: 0, fetches: 0, fetchedBytes: 0 };
	}

	/** The cached block, now the most recently used one. */
	#hit(source, index) {
		const key = `${source}:${index}`;
		const block = this.blocks.get(key);
		if (!block) return null;
		this.blocks.delete(key);
		this.blocks.set(key, block);
		return block;
	}

	/** How many blocks to fetch from `index`, where at least the blocks up to `last` are wanted. */
	#runLength(source, index, last, size) {
		const total = Math.ceil(size / BLOCK_SIZE);
		const before = this.ahead.get(source);
		const ahead = before?.next === index ? Math.min(before.count * 2, MAX_AHEAD) : 1;
		const wanted = Math.min(Math.max(last - index + 1, ahead), total - index);
		let count = 1;
		while (count < wanted && !this.blocks.has(`${source}:${index + count}`)) count++;
		if (total > 1) this.ahead.set(source, { next: index + count, count: ahead });
		return count;
	}

	/** Fetch `count` missing blocks from `index` in one request, keep them, and return their bytes. */
	#fetch(source, index, count, size, fetchRange) {
		const start = index * BLOCK_SIZE;
		const end = Math.min(size, start + count * BLOCK_SIZE);
		const bytes = fetchRange(start, end);
		// A short read (a 206 or 200 body smaller than asked) must not be cached: a short
		// block made `read` stop advancing and spin forever (rule 21). Fail like a short
		// fread instead, naming the file (rule 12).
		if (!bytes || bytes.length !== end - start) {
			throw new RangeError(
				`short read on ${source}: block ${index} wanted ${end - start} bytes, got ${bytes?.length ?? 0}`,
			);
		}
		this.#keep(source, index, count, bytes);
		return bytes;
	}

	#keep(source, index, count, bytes) {
		this.stats.fetches++;
		this.stats.fetchedBytes += bytes.length;
		for (let i = 0; i < count; i++) {
			const key = `${source}:${index + i}`;
			if (this.blocks.has(key)) continue; // a synchronous read was faster than the one in the background
			// a copy of its own: a view would keep the whole request alive after its neighbours are gone
			const block = count === 1 ? bytes : bytes.slice(i * BLOCK_SIZE, (i + 1) * BLOCK_SIZE);
			this.blocks.set(key, block);
			this.bytes += block.length;
		}
		while (this.bytes > this.budget && this.blocks.size > 1) {
			const [oldKey, old] = this.blocks.entries().next().value;
			this.blocks.delete(oldKey);
			this.bytes -= old.length;
		}
	}

	/**
	 * Bring the blocks of a range in without holding the page. A synchronous read that comes first reads for itself.
	 * @param {(start: number, end: number) => Promise<Uint8Array>} fetchRange reads [start, end) in the background
	 * @returns {Promise<void> | null} null when all of them are here
	 */
	fill(source, size, offset, length, fetchRange) {
		const end = Math.min(offset + length, size);
		if (end <= offset) return null;
		const last = Math.floor((end - 1) / BLOCK_SIZE);
		const key = (index) => `${source}:${index}`;
		const missing = (index) => !this.blocks.has(key(index)) && !this.coming.has(key(index));
		const waits = new Set();
		for (let index = Math.floor(offset / BLOCK_SIZE); index <= last; index++) {
			if (missing(index)) {
				let count = 1;
				while (index + count <= last && missing(index + count)) count++;
				const [from, to] = [index * BLOCK_SIZE, Math.min(size, (index + count) * BLOCK_SIZE)];
				const keys = Array.from({ length: count }, (_, i) => key(index + i));
				const done = fetchRange(from, to)
					.then((bytes) => {
						if (bytes.length !== to - from)
							throw new RangeError(
								`short read on ${source}: wanted ${to - from}, got ${bytes.length}`,
							);
						this.#keep(source, index, count, bytes);
					})
					.finally(() => {
						for (const name of keys) this.coming.delete(name);
					});
				for (const name of keys) this.coming.set(name, done);
			}
			const wait = this.coming.get(key(index));
			if (wait) waits.add(wait);
		}
		return waits.size ? Promise.all(waits).then(() => {}) : null;
	}

	/**
	 * Read `length` bytes at `offset` of a source of `size` bytes through the block cache.
	 * @param {string} source stable id of the original file
	 * @param {(start: number, end: number) => Uint8Array} fetchRange reads [start, end) synchronously
	 */
	read(source, size, offset, length, fetchRange) {
		this.stats.reads++;
		// A read past the end returns the tail, as `slice` does: it is never padded with invented
		// zero bytes, and the loop always gets on (rule 21, found-issues HOST-2).
		const end = Math.min(offset + length, size);
		if (end <= offset) return new Uint8Array(0);
		const last = Math.floor((end - 1) / BLOCK_SIZE);
		let out = null;
		let pos = offset;
		while (pos < end) {
			const index = Math.floor(pos / BLOCK_SIZE);
			const bytes =
				this.#hit(source, index) ??
				this.#fetch(source, index, this.#runLength(source, index, last, size), size, fetchRange);
			const from = pos - index * BLOCK_SIZE;
			const n = Math.min(end - pos, bytes.length - from);
			if (!out && n === end - offset) return bytes.slice(from, from + n);
			out ??= new Uint8Array(end - offset);
			out.set(bytes.subarray(from, from + n), pos - offset);
			pos += n; // at least one byte: a fetched block is never short
		}
		return out;
	}

	clear() {
		this.blocks.clear();
		this.ahead.clear();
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

/** A browser's copy of a file is that file: what was read of the one is there for the other (COPYBLOCKS-1). */
export function setBlobSourceId(blob, id) {
	blobIds.set(blob, id);
}
