/** Makes a new thing out of an icon: without its shadow, moved, mirrored, in other colors, and most often darkened. */
// SPDX-License-Identifier: GPL-2.0-or-later

/** Black that belongs to the thing itself: a lining between two sides, as in an open cloak, and a line around it. */
function addBlack(rgba, side, { chance, whole }) {
	const there = (x, y) =>
		x >= 0 && y >= 0 && x < side && y < side && rgba[(y * side + x) * 4 + 3] > 0;
	const reach = (x, y, step, most) => {
		let n = 1;
		while (n <= most && !there(x + n * step, y)) n++;
		return n;
	};
	const widest = chance(0.3) ? whole(3, 16) : 0;
	const hasLine = chance(0.3);
	const spots = [];
	for (let y = 0; y < side; y++)
		for (let x = 0; x < side; x++) {
			if (there(x, y)) continue;
			const isLining = widest && reach(x, y, -1, widest) + reach(x, y, 1, widest) <= widest;
			const isBeside = there(x + 1, y) || there(x - 1, y) || there(x, y + 1) || there(x, y - 1);
			if (isLining || (hasLine && isBeside)) spots.push((y * side + x) * 4);
		}
	const ink = chance(0.5) ? 0 : whole(0, 14);
	for (const o of spots) rgba.set([ink, ink, ink, 255], o);
}

/** Paints it on `rgba`, an empty picture of `side` pixels. */
export function recolorIcon(rgba, side, icon, random, palette = "standard") {
	const { between, chance, whole } = random;
	const [w, h] = [Math.min(icon.w, side), Math.min(icon.h, side)];
	const [left, top] = [whole(0, side - w), whole(0, side - h)];
	const isMirrored = chance(0.5);
	// most things are darkened, many to nearly black: those are what the rules get wrong
	const dark = palette === "dark";
	const shifted = palette === "shifted";
	const light = dark
		? between(0.055, 0.16)
		: shifted
			? between(0.45, 1)
			: chance(0.3)
				? 1
				: between(0.04, 1);
	const gray = !shifted && chance(0.5) ? between(0, 1) : 0;
	const least = dark ? whole(0, 3) : chance(0.5) ? whole(0, 12) : 0;
	// and what is dark on them becomes pure black
	const cut = dark || shifted ? 0 : chance(0.35) ? between(0, 90) : 0;
	// Use one channel rotation and tint per picture so the same palette entry
	// maps to the same color throughout, keeping highlights and surface detail.
	const turn = shifted ? whole(1, 2) : 0;
	const tint = shifted
		? [between(0.35, 0.7), between(0.75, 1.1), between(1, 1.35)]
		: [between(0.7, 1.2), between(0.7, 1.2), between(0.7, 1.2)];
	if (shifted) tint.push(...tint.splice(0, whole(0, 2)));
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = y * icon.w + (isMirrored ? w - 1 - x : x);
			if (icon.rgba[i * 4 + 3] < 128 || icon.mask?.[i]) continue;
			const color = icon.rgba.subarray(i * 4, i * 4 + 3);
			const mean = (color[0] + color[1] + color[2]) / 3;
			const o = ((y + top) * side + x + left) * 4;
			for (let c = 0; c < 3; c++) {
				const own = Math.max(0, color[(c + turn) % 3] * (1 - gray) + mean * gray - cut);
				rgba[o + c] = Math.min(255, least + light * tint[c] * own);
			}
			rgba[o + 3] = 255;
		}
	addBlack(rgba, side, random);
}

/** Inverse nearest-neighbor sampling retains the palette and hard alpha edge.
 * Fit the rotated bounds inside the patch and leave the old shadow behind. */
export function tiltIcon(icon, degrees, brightness, side) {
	const angle = (degrees * Math.PI) / 180;
	const c = Math.cos(angle),
		s = Math.sin(angle);
	const wide = icon.w * c + icon.h * Math.abs(s);
	const high = icon.h * c + icon.w * Math.abs(s);
	const scale = Math.min(1, side / Math.max(wide, high));
	const w = Math.min(side, Math.ceil(wide * scale)),
		h = Math.min(side, Math.ceil(high * scale));
	const rgba = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const dx = x + 0.5 - w / 2,
				dy = y + 0.5 - h / 2;
			const u = Math.floor((dx * c + dy * s) / scale + icon.w / 2);
			const v = Math.floor((dy * c - dx * s) / scale + icon.h / 2);
			if (u < 0 || v < 0 || u >= icon.w || v >= icon.h) continue;
			if (icon.mask?.[v * icon.w + u]) continue;
			const from = (v * icon.w + u) * 4,
				to = (y * w + x) * 4;
			for (let k = 0; k < 3; k++) rgba[to + k] = icon.rgba[from + k] * brightness;
			rgba[to + 3] = icon.rgba[from + 3];
		}
	return { w, h, rgba };
}
