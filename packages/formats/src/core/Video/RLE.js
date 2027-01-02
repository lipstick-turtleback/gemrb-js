// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/RLE.h
// Purpose: RLE declarations for video and raster services.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the standalone decoders in GemRB core/Video/RLE.h
// (round 399, wave 6 — partial). RLE sprite compression: a colorKey byte
// introduces a run of (count+1) transparent pixels; any other byte is a
// literal pixel. DecodeRLEData expands to a pixel buffer; FindRLEPos skips to
// a pixel coordinate within the compressed stream.
//
// Stage: the RLEIterator (RLE-aware pixel navigation) depends on the
// PixelIterator base (Video/Pixels.h) and lands with that port. The decoders
// here are the BAM/MOS decode foundation.
//
// Deviations: the uint8_t* pointers become Uint8Array + index; FindRLEPos
// returns the byte index (the upstream pointer position). A short stream is bounded
// and logged instead of reading past the end (r1682 W10-UIC-13).

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";

/** DecodeRLEData (RLE.h:13–37) — expand RLE to a w*h pixel buffer.
 *
 * Upstream has no source length and simply over-reads the stream when a sprite's
 * data runs short (the caller owns a buffer it believes is long enough). A JS
 * `Uint8Array` read past the end yields `undefined`, which poisons the arithmetic
 * with NaN, so the port stops at the end of the source, fills the rest with the
 * colorKey and says so once per call (rule 12/21 port addition, r1682 W10-UIC-13). */
export function decodeRLEData(p, size, colorKey) {
	const pixelCount = size.w * size.h;
	const buffer = new Uint8Array(pixelCount);
	let transQueue = 0;
	let pi = 0;
	let truncated = false;
	const next = () => {
		if (pi >= p.length) {
			truncated = true;
			return colorKey; // a short stream decodes as transparent, never NaN
		}
		return p[pi++];
	};
	for (let i = 0; i < pixelCount; ) {
		if (transQueue) {
			buffer.fill(colorKey, i, i + transQueue);
			i += transQueue;
			transQueue = 0;
		} else if (truncated) {
			buffer.fill(colorKey, i);
			break;
		} else {
			const px = next();
			if (truncated) {
				buffer[i] = px;
				++i;
				buffer.fill(colorKey, i);
				break;
			}
			if (px === colorKey) {
				transQueue = Math.min(1 + next(), pixelCount - i);
				// BOOT01D of IWD:EE ends with the mark of its last pixel, without the count: nothing is missing.
				if (truncated && i + 1 === pixelCount) truncated = false;
			} else {
				buffer[i] = px;
				++i;
			}
		}
	}
	if (truncated) {
		Log(LogLevel.WARNING, "RLE", "DecodeRLEData: RLE stream ended early ({}x{})", size.w, size.h);
	}
	return buffer;
}

/** FindRLEPos (RLE.h:39–50) — byte index of pixel p within the RLE stream. */
export function findRLEPos(rledata, pitch, p, ck) {
	let skipcount = p.y * pitch + p.x;
	let i = 0;
	while (skipcount > 0) {
		if (rledata[i++] === ck) {
			skipcount -= rledata[i++] + 1;
		} else {
			skipcount--;
		}
	}
	return i;
}

/** Direction (Pixels.h:322–325). */
export const Direction = Object.freeze({ Reverse: -1, Forward: 1 });

/**
 * Walk an RLE stream to a linear pixel index and report the walk state there.
 *
 * `FindRLEPos` (RLE.h:39–50) is a *byte* seek: on a colorkey it consumes the whole run
 * (`skipcount -= *rledata++ + 1`), so it lands past a run even when the requested pixel
 * is inside it, and upstream loses the position (the earlier port worked around that by
 * expanding the entire sprite). This helper walks pixel by pixel and stops exactly on the
 * requested one, carrying the run state (r1682 W10-UIC-13). Terminating: every step
 * consumes one pixel or one run, bounded by `pixelIndex` (rule 21).
 *
 * @returns {{dataPos: number, transQueue: number, runHeader: number}}
 */
export function seekRLEState(data, colorKey, pixelIndex) {
	let dataPos = 0;
	let transQueue = 0;
	let runHeader = -1;
	const open = () => {
		transQueue = 0;
		runHeader = -1;
		if (data[dataPos] === colorKey) {
			runHeader = dataPos;
			transQueue = 1 + (data[dataPos + 1] ?? 0);
		}
	};
	open();
	for (let i = 0; i < pixelIndex; i++) {
		if (transQueue > 0) {
			if (--transQueue === 0) {
				dataPos = runHeader + 2;
				open();
			}
		} else {
			++dataPos;
			open();
		}
	}
	return { dataPos, transQueue, runHeader };
}

/** RLEIterator (RLE.h:60–136) — RLE-aware pixel navigation. The PixelIterator base
 * fields (pos/size/xdir/ydir/pixel) are inlined so this file stays free of the
 * Pixels.js import (no cycle: Pixels.js imports the decoders from here).
 *
 * State: `dataPos` encodes the current pixel; `transQueue` counts how many transparent
 * pixels (the current one included) are left in a run whose colorkey byte sits at
 * `runHeader`. A read returns the colorkey byte while inside a run — the value upstream
 * reads, because its `pixel` pointer stays on the run's colorkey byte.
 *
 * DEVIATION (r1682 W10-UIC-13, decisions.md): upstream's `Advance` never moves `dataPos`
 * past a literal pixel and decrements `--pixelsToAdvance` for a negative step as well, so
 * a literal-only sprite re-reads its first byte and a leftward step over a literal never
 * leaves the loop (RLE.h:95–124). The port keeps the same model with provable progress
 * (rule 21): a literal advances `dataPos`, and a leftward step re-seeks from the head. It
 * also takes the SOURCE pitch for the row stride — upstream passes `s.w` (RLE.h:62), which
 * cannot be right for a clip narrower than the sprite (see `PixelFormatIterator.initImp`).
 */
export class RLEIterator {
	/** @param {number|{dataPos:number,transQueue:number,runHeader:number}} [at] a byte
	 * index (the seek position) or the walk state `seekRLEState` reports. */
	constructor(data, xdir, ydir, size, colorkey, at = 0, pitch = size.w) {
		this.data = data;
		this.size = size;
		this.xdir = xdir;
		this.ydir = ydir;
		this.colorkey = colorkey;
		this.pitch = pitch;
		this.transQueue = 0;
		this.runHeader = -1;
		if (typeof at === "number") {
			this.dataPos = at;
			this.#normalize();
		} else {
			this.dataPos = at.dataPos;
			this.transQueue = at.transQueue;
			this.runHeader = at.runHeader;
		}
		this.pixel = this.transQueue > 0 ? this.runHeader : this.dataPos;
		// PixelIterator ctor (Pixels.h:364–376).
		this.pos = {
			x: xdir === Direction.Reverse ? size.w - 1 : 0,
			y: ydir === Direction.Reverse ? size.h - 1 : 0,
		};
	}

	/** Keep the invariant "a colorkey byte at `dataPos` IS the open run": a run is the
	 * colorkey byte plus its count, and its first pixel is that same position (RLE.h:26). */
	#normalize() {
		this.transQueue = 0;
		this.runHeader = -1;
		if (this.data[this.dataPos] === this.colorkey) {
			this.runHeader = this.dataPos;
			this.transQueue = 1 + (this.data[this.dataPos + 1] ?? 0);
		}
	}

	/** Clone (RLE.h:64–67). */
	clone() {
		const it = new RLEIterator(
			this.data,
			this.xdir,
			this.ydir,
			{ w: this.size.w, h: this.size.h },
			this.colorkey,
			{
				dataPos: this.transQueue > 0 ? this.runHeader : this.dataPos,
				transQueue: this.transQueue,
				runHeader: this.runHeader,
			},
			this.pitch,
		);
		it.pixel = this.pixel;
		it.pos = { x: this.pos.x, y: this.pos.y };
		return it;
	}

	/** The byte the current pixel reads from — `*static_cast<uint8_t*>(pixel)`
	 * (Pixels.h:379): the literal byte, or the run's colorkey byte. */
	readByte() {
		return this.data[this.transQueue > 0 ? this.runHeader : this.dataPos];
	}

	/** One pixel forward along the compressed stream (RLE.h:120–124). */
	#stepForward() {
		if (this.transQueue > 0) {
			if (--this.transQueue === 0) {
				this.dataPos = this.runHeader + 2; // past the colorkey + count bytes
				this.#normalize();
			}
			return;
		}
		++this.dataPos;
		this.#normalize();
	}

	/** Advance (RLE.h:69–127) — the pixel-position math, then a walk bounded by the
	 * number of pixels crossed. */
	advance(dx) {
		if (dx === 0 || this.size.w <= 0 || this.size.h <= 0) return;

		const pixelsToAdvance = this.xdir * dx;
		const dir = pixelsToAdvance > 0 ? 1 : -1;
		let remaining = Math.abs(pixelsToAdvance);
		let x = this.pos.x;
		let y = this.pos.y;
		let streamSteps = 0;
		while (remaining-- > 0) {
			++streamSteps;
			x += dir;
			if (x >= this.size.w) {
				x = 0;
				--y;
				streamSteps += this.pitch - this.size.w; // skip the rest of the source row
			} else if (x < 0) {
				x = this.size.w - 1;
				++y;
				streamSteps += this.pitch - this.size.w;
			}
		}
		const rows = Math.abs(y - this.pos.y);
		this.pos.y += (pixelsToAdvance > 0 ? rows : -rows) * (this.ydir === -1 ? -1 : 1);
		this.pos.x = x;

		if (dir > 0) {
			for (let i = 0; i < streamSteps; i++) this.#stepForward();
		} else {
			// DEVIATION: a leftward step re-seeks the stream from its head; upstream's
			// left path has no bounded progress (see the class comment).
			const state = seekRLEState(
				this.data,
				this.colorkey,
				Math.max(0, this.pos.y) * this.pitch + this.pos.x,
			);
			this.dataPos = state.dataPos;
			this.transQueue = state.transQueue;
			this.runHeader = state.runHeader;
		}
		this.pixel = this.transQueue > 0 ? this.runHeader : this.dataPos;
	}

	/** Position (RLE.h:127–130). */
	position() {
		return this.pos;
	}
}
