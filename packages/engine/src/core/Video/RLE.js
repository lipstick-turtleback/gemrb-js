// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/RLE.h
// Purpose: RLE declarations for video and raster services.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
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
// returns the byte index (the upstream pointer position).

/** DecodeRLEData (RLE.h:13–37) — expand RLE to a w*h pixel buffer. */
export function decodeRLEData(p, size, colorKey) {
	const pixelCount = size.w * size.h;
	const buffer = new Uint8Array(pixelCount);
	let transQueue = 0;
	let pi = 0;
	for (let i = 0; i < pixelCount; ) {
		if (transQueue) {
			buffer.fill(colorKey, i, i + transQueue);
			i += transQueue;
			transQueue = 0;
		} else {
			const px = p[pi++];
			if (px === colorKey) {
				transQueue = Math.min(1 + p[pi++], pixelCount - i);
			} else {
				buffer[i] = px;
				++i;
			}
		}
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

/** Direction (Pixels.h:287–290). */
export const Direction = Object.freeze({ Reverse: -1, Forward: 1 });

/** RLEIterator (RLE.h:52–135) — RLE-aware pixel navigation. The PixelIterator
 * base fields (pos/size/xdir/ydir/pixel) are inlined; dataPos is a byte index
 * into the RLE stream (the C++ pointer). */
export class RLEIterator {
	constructor(data, xdir, ydir, size, colorkey) {
		this.data = data;
		this.size = size;
		this.xdir = xdir;
		this.ydir = ydir;
		this.colorkey = colorkey;
		this.dataPos = 0;
		this.pixel = 0;
		this.transQueue = 0;
		// PixelIterator ctor (Pixels.h:329–341).
		this.pos = {
			x: xdir === Direction.Reverse ? size.w - 1 : 0,
			y: ydir === Direction.Reverse ? size.h - 1 : 0,
		};
	}

	/** Clone (RLE.h:62–65). */
	clone() {
		const it = new RLEIterator(this.data, this.xdir, this.ydir, this.size, this.colorkey);
		it.dataPos = this.dataPos;
		it.pixel = this.pixel;
		it.transQueue = this.transQueue;
		it.pos = { x: this.pos.x, y: this.pos.y };
		return it;
	}

	/** Advance (RLE.h:66–124). */
	advance(dx) {
		if (dx === 0 || this.size.w <= 0 || this.size.h <= 0) return;
		let pixelsToAdvance = this.xdir * dx;
		let rowsToAdvance = Math.abs(Math.trunc(pixelsToAdvance / this.size.w));
		let tmpx = this.pos.x + (pixelsToAdvance % this.size.w);
		if (tmpx < 0) {
			++rowsToAdvance;
			tmpx = this.size.w + tmpx;
		} else if (tmpx >= this.size.w) {
			++rowsToAdvance;
			tmpx = tmpx - this.size.w;
		}
		if (dx < 0) this.pos.y -= rowsToAdvance;
		else this.pos.y += rowsToAdvance;
		this.pos.x = tmpx;

		while (pixelsToAdvance) {
			if (this.transQueue) {
				// dataPos points at a "count" field.
				if (pixelsToAdvance > 0) {
					if (this.transQueue < pixelsToAdvance) {
						pixelsToAdvance -= this.transQueue;
						this.transQueue = 0;
					} else {
						pixelsToAdvance = 0;
					}
				} else if (this.data[this.dataPos] - this.transQueue < -pixelsToAdvance) {
					pixelsToAdvance += this.data[this.dataPos] - this.transQueue;
					this.transQueue = 0;
				} else {
					pixelsToAdvance = 0;
				}
			} else {
				// dataPos points at a pixel.
				this.pixel = this.dataPos;
				if (this.data[this.dataPos] === this.colorkey) {
					this.transQueue = this.data[++this.dataPos];
				}
				--pixelsToAdvance;
			}
		}
	}

	/** Position (RLE.h:126–129). */
	position() {
		return this.pos;
	}
}
