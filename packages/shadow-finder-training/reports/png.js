/** Writes pictures as PNG, and the ground they are shown on. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { crc32, deflateSync } from "node:zlib";

/** Lighter than a shadow and darker than most things: both are seen on it. */
export const GROUND = [150, 160, 175];

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const [BITS, RGBA] = [8, 6];

function chunk(name, data) {
	const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
	const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
	length.writeUInt32BE(data.length);
	sum.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, sum]);
}

/** At once, unlike the writer of `@gemrb-js/formats`: a page is put together from thousands of small ones. */
export function encodePng(rgba, width, height) {
	const row = width * 4;
	const lines = Buffer.alloc((row + 1) * height); // each begins with 0: no filter
	for (let y = 0; y < height; y++)
		lines.set(rgba.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([BITS, RGBA], 8);
	return Buffer.concat([
		SIGNATURE,
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(lines)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}
