// GemRB port metadata (generated)
// Upstream: core/Bitmap.h
// Purpose: Bitmap declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Bitmap.h (round 312, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The 1-bit packed bitmap (fog-of-war / explored masks). Bit i lives in byte
// i/8 at bit i%8 (LSB-first); a Point indexes y*w + x. GetAt returns the
// caller's out-of-bounds value outside the size (the fog edge law).

import { Size } from "@gemrb-js/formats/core/Region.js";

/** CeilDiv<int> (globals.h:287 family) — integer ceiling division. */
const ceilDiv = (a, b) => Math.trunc((a + b - 1) / b);

export class Bitmap {
	/** Bitmap(Size) / Bitmap(Size, pattern) / Bitmap(Size, bytes) (Bitmap.h:39–56). */
	constructor(size, patternOrBytes = 0) {
		this.size = new Size(size.w, size.h);
		this.bytes = ceilDiv(size.w * size.h, 8);
		if (patternOrBytes instanceof Uint8Array) {
			this.storage = patternOrBytes;
		} else {
			this.storage = new Uint8Array(this.bytes);
			if (patternOrBytes !== 0) this.fill(patternOrBytes);
		}
	}

	/** operator[](int) const (Bitmap.h:68–72). */
	get(i) {
		return (this.storage[i >> 3] & (1 << (i & 7))) !== 0;
	}

	/** operator[](int) = bool (Bitmap.h:62–66, BitProxy). */
	set(i, value) {
		if (value) this.storage[i >> 3] |= 1 << (i & 7);
		else this.storage[i >> 3] &= ~(1 << (i & 7));
	}

	/** operator[](BasePoint) (Bitmap.h:74–82). */
	getPoint(p) {
		return this.get(p.y * this.size.w + p.x);
	}

	setPoint(p, value) {
		this.set(p.y * this.size.w + p.x, value);
	}

	/** GetAt (Bitmap.h:84–90) — oobval outside the size. */
	getAt(p, oobval) {
		if (!this.size.pointInside(p)) return oobval;
		return this.getPoint(p);
	}

	getSize() {
		return this.size;
	}

	getBytes() {
		return this.bytes;
	}

	data() {
		return this.storage;
	}

	/** fill (Bitmap.h:131–134). */
	fill(pattern) {
		this.storage.fill(pattern);
	}
}
