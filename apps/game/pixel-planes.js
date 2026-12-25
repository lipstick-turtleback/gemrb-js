// Gets the pixels of a picture ready for a general packer, without loss: what a neighbour foretells is taken away,
// and each colour lies by itself (docs/engine/mechanics/presentation/rendering.md § Kept between visits).
// The guess is the median edge detector of LOCO-I (Weinberger, Seroussi and Sapiro, 1996), which JPEG-LS uses.
// SPDX-License-Identifier: GPL-2.0-or-later

/** From the neighbours to the left, above, and above that one. */
const guess = (a, b, c) => {
	const [low, high] = a < b ? [a, b] : [b, a];
	return c >= high ? low : c <= low ? high : a + b - c;
};

/**
 * @param {Uint8Array} rgba stays as it is
 * @param {number} width of a row in pixels; another one only packs worse
 * @returns {Uint8Array} as many bytes, for `fromPlanes`
 */
export function toPlanes(rgba, width) {
	const count = rgba.length >> 2;
	const planes = rgba.slice(); // bytes after the last whole pixel stay as they are
	for (let i = 0, at = 0; i < count; i++, at += 4) {
		const green = rgba[at + 1];
		planes[i] = rgba[at] - green;
		planes[count + i] = green;
		planes[2 * count + i] = rgba[at + 2] - green;
		planes[3 * count + i] = rgba[at + 3];
	}
	for (let start = 0; start < 4 * count; start += count)
		for (let i = count - 1, x = i % width; i >= 0; i--, x = x ? x - 1 : width - 1) {
			const at = start + i;
			const a = x ? planes[at - 1] : 0;
			const b = i >= width ? planes[at - width] : 0;
			planes[at] -= guess(a, b, x && i >= width ? planes[at - width - 1] : 0);
		}
	return planes;
}

/** @param {Uint8Array} planes is used up @returns {Uint8Array} the pixels */
export function fromPlanes(planes, width) {
	const count = planes.length >> 2;
	for (let start = 0; start < 4 * count; start += count)
		for (let i = 0, x = 0; i < count; i++, x = x + 1 === width ? 0 : x + 1) {
			const at = start + i;
			const a = x ? planes[at - 1] : 0;
			const b = i >= width ? planes[at - width] : 0;
			planes[at] += guess(a, b, x && i >= width ? planes[at - width - 1] : 0);
		}
	const rgba = planes.slice();
	for (let i = 0, at = 0; i < count; i++, at += 4) {
		const green = planes[count + i];
		rgba[at] = planes[i] + green;
		rgba[at + 1] = green;
		rgba[at + 2] = planes[2 * count + i] + green;
		rgba[at + 3] = planes[3 * count + i];
	}
	return rgba;
}
