// Port of GemRB core/Video/RLE.h (DecodeRLEData / FindRLEPos).
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Expand an RLE-compressed palette-index stream.
 *
 * Encoding: plain bytes are palette indices; the color-key byte introduces a
 * transparent run of `1 + nextByte` pixels.
 *
 * @param {Uint8Array} source Compressed byte stream (may be longer than needed).
 * @param {number} pixelCount Destination pixel count (width * height).
 * @param {number} colorKey Index that marks a transparent run.
 * @returns {Uint8Array} Decompressed palette indices of exactly `pixelCount` bytes.
 */
export function decodeRLEData(source, pixelCount, colorKey) {
	const buffer = new Uint8Array(pixelCount);
	const sourceMax = source.length;
	let p = 0;
	let transQueue = 0;
	for (let i = 0; i < pixelCount; ) {
		if (transQueue) {
			buffer.fill(colorKey, i, i + transQueue);
			i += transQueue;
			transQueue = 0;
		} else {
			if (p >= sourceMax) {
				throw new RangeError("RLE stream ended before image was complete");
			}
			const px = source[p++];
			if (px === colorKey) {
				if (p >= sourceMax) {
					throw new RangeError("RLE stream ended inside a transparent run");
				}
				transQueue = Math.min(1 + source[p++], pixelCount - i);
			} else {
				buffer[i] = px;
				++i;
			}
		}
	}
	return buffer;
}

/**
 * Seek into an RLE stream to the byte describing pixel (x, y).
 * Port of FindRLEPos; kept for the deferred-decode renderer path.
 *
 * @param {Uint8Array} rledata
 * @param {number} pitch Row width in pixels.
 * @param {number} x
 * @param {number} y
 * @param {number} ck Color key.
 * @returns {number} Byte offset of the pixel at (x, y) within `rledata`.
 */
export function findRLEPos(rledata, pitch, x, y, ck) {
	let skipcount = y * pitch + x;
	let p = 0;
	while (skipcount > 0) {
		if (rledata[p++] === ck) skipcount -= rledata[p++] + 1;
		else skipcount--;
	}
	return p;
}
