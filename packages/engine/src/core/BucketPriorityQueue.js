// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/BucketPriorityQueue.h
// Purpose: BucketPriorityQueue implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of GemRB core/BucketPriorityQueue.h (round 1207). The 'open
// set' for PathFinder::FindPath: every node filed in a bucket keyed by its
// cost (64 fixed-point units per bucket, :184–186), Pop() scans only the
// lowest bucket (:120–137). Two invariants (:27–36): Pop() returns the exact
// cheapest node; a cell is queued at most once — a second Push moves it.
// Storage is a chunk pool (bump pointer + free list, :215–234) handed to
// whichever bucket needs one, costs in their own array so Pop()'s scan reads
// nothing else (:282–289).

import { LogLevel } from "./Logging/Logger.js";
import { log } from "./Logging/Logging.js";
import { OccupancyBitmap } from "./OccupancyBitmap.js";
import { SearchmapPoint } from "./Region.js";

const BPQ_COST_SHIFT = 6; // :184 — 64 units, a quarter tile, per bucket
const BUCKETS_COUNT = 208000; // :191 — spans ~52000 tiles of fixed-point cost
const CHUNK_SHIFT = 2; // :196
const CHUNK_SIZE = 1 << CHUNK_SHIFT; // :197 — four entries per chunk

/** BucketOf (BucketPriorityQueue.h:210–213). */
const bucketOf = (cost) => Math.min(cost >>> BPQ_COST_SHIFT, BUCKETS_COUNT - 1);

export class BucketPriorityQueue {
	constructor() {
		this.bucketHead = new Int32Array(BUCKETS_COUNT).fill(-1); // :303
		this.occupancy = new OccupancyBitmap(BUCKETS_COUNT); // :310
		this.costs = new Uint32Array(0);
		this.entryPointX = new Int32Array(0);
		this.entryPointY = new Int32Array(0);
		this.entryCell = new Uint32Array(0);
		this.chunkNext = new Int32Array(0); // :286 — chain link or free-list link
		this.chunkFill = new Uint8Array(0); // :287
		this.chunkPoolSize = 0;
		this.chunkBump = 0; // :291
		this.chunkFree = -1; // :292
		this.cellStateGen = new Uint32Array(0);
		this.cellStateSlot = new Int32Array(0);
		this.cells = 0;
		this.searchGen = 0; // :298 — gen 0 is never live (Clear pre-increments)
		this.dirtyLo = BUCKETS_COUNT; // :307 — [dirtyLo, dirtyHi] touched buckets
		this.dirtyHi = -1;
		this.minBucket = BUCKETS_COUNT; // :312
		this.count = 0;
	}

	/** Reserve (BucketPriorityQueue.h:46–77) — size the pool for `cellCount`
	 * searchmap tiles; a no-op when unchanged. */
	reserve(cellCount) {
		if (cellCount === this.cells) return; // :50
		this.cells = cellCount;
		// At most one live entry per cell; the only waste is a partly filled
		// head chunk per non-empty bucket (:57–66).
		const worstCaseSlots = cellCount + (CHUNK_SIZE - 1) * Math.min(cellCount, BUCKETS_COUNT);
		const chunkCount = Math.ceil(worstCaseSlots / CHUNK_SIZE);
		this.costs = new Uint32Array(chunkCount * CHUNK_SIZE);
		this.entryPointX = new Int32Array(chunkCount * CHUNK_SIZE);
		this.entryPointY = new Int32Array(chunkCount * CHUNK_SIZE);
		this.entryCell = new Uint32Array(chunkCount * CHUNK_SIZE);
		this.chunkNext = new Int32Array(chunkCount);
		this.chunkFill = new Uint8Array(chunkCount);
		this.chunkPoolSize = chunkCount;
		this.cellStateGen = new Uint32Array(cellCount);
		this.cellStateSlot = new Int32Array(cellCount).fill(-1);
		this.searchGen = 0;
		this.clear();
	}

	/** Push (BucketPriorityQueue.h:83–106) — enqueue `point` at `cost`; an
	 * already queued cell MOVES (its cost may only fall, invariant 2). */
	push(point, cell, cost) {
		if (cell >= this.cells) {
			// Upstream asserts (:85); the port logs the refusal (rule 12).
			log(LogLevel.ERROR, "BucketPriorityQueue", `Push: cell ${cell} outside the reserved map`);
			return;
		}
		const bucketIdx = bucketOf(cost);
		if (this.cellStateGen[cell] === this.searchGen && this.cellStateSlot[cell] >= 0) {
			// Already queued, move it (:91–100).
			const slot = this.cellStateSlot[cell];
			const oldBucketIdx = bucketOf(this.costs[slot]);
			if (oldBucketIdx === bucketIdx) {
				// Same bucket: only the key changes (:95–98).
				this.costs[slot] = cost;
				return;
			}
			this.detach(slot, oldBucketIdx);
			this.cellStateSlot[cell] = this.insert(bucketIdx, point, cell, cost);
		} else {
			this.cellStateGen[cell] = this.searchGen;
			this.cellStateSlot[cell] = this.insert(bucketIdx, point, cell, cost);
			this.count++;
		}
		if (bucketIdx < this.minBucket) this.minBucket = bucketIdx; // :105
	}

	/** Pop (BucketPriorityQueue.h:110–139) — the cheapest queued point, exactly. */
	pop() {
		this.count--;
		this.minBucket = this.occupancy.nextSetFrom(this.minBucket);
		if (this.minBucket >= BUCKETS_COUNT) {
			// Upstream asserts Pop() is never called empty (:113); the port
			// logs the misuse (rule 12) — callers check isEmpty() first.
			log(LogLevel.ERROR, "BucketPriorityQueue", "Pop() on an empty queue");
			return null;
		}
		// Linear scan for the true minimum inside the bucket (:116–131).
		let bestSlot = -1;
		let bestCost = 0xffffffff;
		for (let chunk = this.bucketHead[this.minBucket]; chunk >= 0; chunk = this.chunkNext[chunk]) {
			const base = chunk << CHUNK_SHIFT;
			const fill = this.chunkFill[chunk];
			for (let i = 0; i < fill; i++) {
				const cost = this.costs[base + i];
				if (cost < bestCost) {
					bestCost = cost;
					bestSlot = base + i;
				}
			}
		}
		if (bestSlot < 0) {
			log(LogLevel.ERROR, "BucketPriorityQueue", "an occupied bucket with no entries in it");
			return null;
		}
		const cell = this.entryCell[bestSlot];
		// Copy the entry BEFORE Detach — Detach moves the bucket's last entry into
		// this very slot (BucketPriorityQueue.h:133–138, Entry is copied at :132).
		const px = this.entryPointX[bestSlot];
		const py = this.entryPointY[bestSlot];
		// Mark not-queued BEFORE Detach, which may move a different entry into
		// this slot and claim it for that cell (:134–135).
		this.cellStateSlot[cell] = -1;
		this.detach(bestSlot, this.minBucket);
		return new SearchmapPoint(px, py);
	}

	/** IsEmpty (BucketPriorityQueue.h:142–145). */
	isEmpty() {
		return this.count <= 0;
	}

	/** Clear (BucketPriorityQueue.h:148–177). */
	clear() {
		this.count = 0;
		this.minBucket = BUCKETS_COUNT;
		// Bumping the generation makes every cell read "not queued" (:152–157).
		this.searchGen = (this.searchGen + 1) >>> 0;
		if (this.searchGen === 0) {
			this.cellStateGen.fill(0);
			this.cellStateSlot.fill(-1);
			this.searchGen = 1;
		}
		// The chunk pool is a bump pointer plus a free list (:160–162).
		this.chunkBump = 0;
		this.chunkFree = -1;
		if (this.dirtyLo <= this.dirtyHi) {
			this.bucketHead.fill(-1, this.dirtyLo, this.dirtyHi + 1); // 0xFF = -1 (:165–166)
			this.occupancy.clearRange(this.dirtyLo, this.dirtyHi); // :167
		}
		this.dirtyLo = BUCKETS_COUNT;
		this.dirtyHi = -1;
	}

	/** TakeChunk (BucketPriorityQueue.h:215–228) — reuse before growing. */
	takeChunk() {
		let chunk;
		if (this.chunkFree >= 0) {
			chunk = this.chunkFree;
			this.chunkFree = this.chunkNext[chunk];
		} else {
			if (this.chunkBump >= this.chunkPoolSize) {
				// Reserve()'s bound says this cannot happen (:223); logged (rule 12).
				log(LogLevel.ERROR, "BucketPriorityQueue", "chunk pool exhausted despite Reserve()");
				return -1;
			}
			chunk = this.chunkBump++;
		}
		this.chunkFill[chunk] = 0;
		return chunk;
	}

	/** FreeChunk (BucketPriorityQueue.h:230–234). */
	freeChunk(chunk) {
		this.chunkNext[chunk] = this.chunkFree;
		this.chunkFree = chunk;
	}

	/** Insert (BucketPriorityQueue.h:237–253) — append to the bucket's head
	 * chunk, taking a fresh one when the head is full or absent. */
	insert(bucketIdx, point, cell, cost) {
		let head = this.bucketHead[bucketIdx];
		if (head < 0) {
			head = this.takeChunk();
			this.chunkNext[head] = -1;
			this.bucketHead[bucketIdx] = head;
			this.occupancy.set(bucketIdx);
			if (bucketIdx < this.dirtyLo) this.dirtyLo = bucketIdx;
			if (bucketIdx > this.dirtyHi) this.dirtyHi = bucketIdx;
		} else if (this.chunkFill[head] === CHUNK_SIZE) {
			const fresh = this.takeChunk();
			this.chunkNext[fresh] = head;
			this.bucketHead[bucketIdx] = fresh;
			head = fresh;
		}
		const slot = (head << CHUNK_SHIFT) + this.chunkFill[head]++;
		this.costs[slot] = cost;
		this.entryPointX[slot] = point.x;
		this.entryPointY[slot] = point.y;
		this.entryCell[slot] = cell;
		return slot;
	}

	/** Detach (BucketPriorityQueue.h:258–277) — remove `slot` by moving the
	 * bucket's last entry (always in the head chunk, the only partial one)
	 * into the hole; a emptied head chunk returns to the pool. */
	detach(slot, bucketIdx) {
		const head = this.bucketHead[bucketIdx];
		if (head < 0) {
			log(LogLevel.ERROR, "BucketPriorityQueue", `Detach from empty bucket ${bucketIdx}`);
			return;
		}
		const lastSlot = (head << CHUNK_SHIFT) + --this.chunkFill[head];
		if (slot !== lastSlot) {
			this.costs[slot] = this.costs[lastSlot];
			this.entryPointX[slot] = this.entryPointX[lastSlot];
			this.entryPointY[slot] = this.entryPointY[lastSlot];
			this.entryCell[slot] = this.entryCell[lastSlot];
			this.cellStateSlot[this.entryCell[slot]] = slot; // :268
		}
		if (this.chunkFill[head] === 0) {
			this.bucketHead[bucketIdx] = this.chunkNext[head];
			this.freeChunk(head);
			if (this.bucketHead[bucketIdx] < 0) this.occupancy.reset(bucketIdx); // :274–276
		}
	}
}
