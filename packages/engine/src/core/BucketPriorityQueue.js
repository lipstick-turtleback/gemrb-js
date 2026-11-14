// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/BucketPriorityQueue.h
// Purpose: BucketPriorityQueue declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// BucketPriorityQueue.h — exact-cost pop, one entry per cell, four-slot chunks.

const CHUNK_SIZE = 4;
const LAST_BUCKET = 207999;
const bucketOf = (cost) => Math.min(cost >>> 6, LAST_BUCKET);

export class BucketPriorityQueue {
	#buckets = new Map();
	#slots = new Map();
	#min = Infinity;

	get size() {
		return this.#slots.size;
	}

	push(cell, cost) {
		const key = bucketOf(cost);
		const entry = this.#slots.get(cell);
		if (entry) {
			if (entry.key === key) {
				entry.cost = cost;
				return;
			}
			this.#detach(entry);
		}
		let head = this.#buckets.get(key);
		if (!head || head.entries.length === CHUNK_SIZE) {
			head = { entries: [], next: head };
			this.#buckets.set(key, head);
		}
		const slot = { cell, cost, key, chunk: head, index: head.entries.length };
		head.entries.push(slot);
		this.#slots.set(cell, slot);
		this.#min = Math.min(this.#min, key);
	}

	pop() {
		let best;
		for (let chunk = this.#buckets.get(this.#min); chunk; chunk = chunk.next) {
			for (const entry of chunk.entries) {
				if (!best || entry.cost < best.cost) best = entry;
			}
		}
		if (!best) return undefined;
		this.#slots.delete(best.cell);
		this.#detach(best);
		return best.cell;
	}

	#detach(entry) {
		const head = this.#buckets.get(entry.key);
		const last = head.entries.pop();
		if (last !== entry) {
			entry.chunk.entries[entry.index] = last;
			last.chunk = entry.chunk;
			last.index = entry.index;
		}
		if (head.entries.length) return;
		if (head.next) this.#buckets.set(entry.key, head.next);
		else {
			this.#buckets.delete(entry.key);
			if (entry.key === this.#min) {
				this.#min = Infinity;
				for (const key of this.#buckets.keys()) this.#min = Math.min(this.#min, key);
			}
		}
	}
}
