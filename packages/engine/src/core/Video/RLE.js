// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Video/RLE.h
// Purpose: RLE declarations for video and raster services.
// Readiness: 50% (partial)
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
