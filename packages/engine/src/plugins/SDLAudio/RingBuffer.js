// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLAudio/RingBuffer.h
// Purpose: RingBuffer declarations for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Literal port of plugins/SDLAudio/RingBuffer.h: a byte ring with a supply and a
// consume runner, each a (round, offset) pair. Rounds alternate 0/1 so "same round" and
// "previous round" tell full from empty. Mutexes are dropped: the JS host runs the mixer
// callback and the feeder on one thread.

/** RingBuffer<char> (RingBuffer.h:16–128). */
export class RingBuffer {
	/** @param {number} size bytes (RingBuffer.h:20–23) */
	constructor(size) {
		this.buffer = new Uint8Array(size);
		this.consumeRunner = [0, 0]; // :126
		this.supplyRunner = [0, 0]; // :127
	}

	/** Reset (:25–30). */
	reset() {
		this.consumeRunner = [0, 0];
		this.supplyRunner = [0, 0];
	}

	/**
	 * Consume (:32–80) — copy up to `length` bytes into `memory` at `memOffset`.
	 * @param {Uint8Array} memory
	 * @returns {number} bytes consumed
	 */
	consume(memory, length, memOffset = 0) {
		if (length === 0) return 0; // :34–36
		const size = this.buffer.length;
		const lcr = [...this.consumeRunner]; // :38
		const lsr = [...this.supplyRunner]; // :39–43
		let consumed = 0;

		// :47–53 behind in same round
		if (lsr[0] === lcr[0] && lsr[1] > lcr[1]) {
			const ub = Math.min(lcr[1] + length, Math.min(size, lsr[1]));
			memory.set(this.buffer.subarray(lcr[1], ub), memOffset);
			consumed += ub - lcr[1];
			lcr[1] += ub - lcr[1];
			// :54–60 ahead but in previous round
		} else if (lsr[0] !== lcr[0] && lsr[1] <= lcr[1]) {
			const ub = Math.min(lcr[1] + length, size);
			memory.set(this.buffer.subarray(lcr[1], ub), memOffset);
			consumed += ub - lcr[1];
			lcr[1] += ub - lcr[1];
		}

		if (lcr[1] === size) {
			// :62–65
			lcr[1] = 0;
			lcr[0] = (lcr[0] + 1) % 2;
		}

		// :67–73 behind in now same round
		if (consumed < length && lsr[0] === lcr[0] && lsr[1] > lcr[1]) {
			const ub = Math.min(lcr[1] + (length - consumed), lsr[1]);
			memory.set(this.buffer.subarray(lcr[1], ub), memOffset + consumed);
			consumed += ub - lcr[1];
			lcr[1] += ub - lcr[1];
		}

		this.consumeRunner = lcr; // :75–78
		return consumed;
	}

	/**
	 * Fill (:82–122) — copy up to `length` bytes of `memory` from `memOffset` in.
	 * @param {Uint8Array} memory
	 * @returns {number} bytes written
	 */
	fill(memory, length, memOffset = 0) {
		if (length === 0) return 0; // :84–86
		const size = this.buffer.length;
		const lsr = [...this.supplyRunner]; // :88
		const lcr = [...this.consumeRunner]; // :89–93
		let written = 0;

		if (lsr[0] === lcr[0] && lsr[1] >= lcr[1]) {
			// :97–102
			const wl = Math.min(length, size - lsr[1]);
			this.buffer.set(memory.subarray(memOffset, memOffset + wl), lsr[1]);
			written += wl;
			lsr[1] += wl;
		}

		if (lsr[1] === size) {
			// :104–107
			lsr[1] = 0;
			lsr[0] = (lsr[0] + 1) % 2;
		}

		if (written < length && lsr[0] !== lcr[0] && lsr[1] < lcr[1]) {
			// :109–114
			const wl = Math.min(length - written, lcr[1] - lsr[1]);
			this.buffer.set(memory.subarray(memOffset + written, memOffset + written + wl), lsr[1]);
			written += wl;
			lsr[1] += wl;
		}

		this.supplyRunner = lsr; // :116–119
		return written;
	}
}
