/** Makes a new thing out of an icon: without its shadow, moved, mirrored, in other colors, with varied lighting. */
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

// Keep the fixed benchmark's palette and random sequence reproducible.
function benchmarkPalette({ between, chance, whole }) {
	const light = chance(0.3) ? 1 : between(0.04, 1);
	const gray = chance(0.5) ? between(0, 1) : 0;
	const least = chance(0.5) ? whole(0, 12) : 0;
	const cut = chance(0.35) ? between(0, 90) : 0;
	const tint = [between(0.7, 1.2), between(0.7, 1.2), between(0.7, 1.2)];
	return (color, c, mean) =>
		least + light * tint[c] * Math.max(0, color[c] * (1 - gray) + mean * gray - cut);
}

function trainingPalette(icon, { whole }, { exposure, shifted }) {
	let sum = 0,
		count = 0;
	for (let i = 0; i < icon.rgba.length; i += 4) {
		if (icon.rgba[i + 3] < 128 || icon.mask?.[i / 4]) continue;
		sum += icon.rgba[i] + icon.rgba[i + 1] + icon.rgba[i + 2];
		count++;
	}
	// The dimmest 5% of game items average about 60/255 or less. Limit
	// dimming at that point, leaving naturally dark ink and cutouts intact.
	const mean = sum / (3 * Math.max(1, count));
	const amount = Math.max(exposure, Math.min(0, 60 / Math.max(1, mean) - 1));
	const turn = shifted ? whole(1, 2) : 0;
	return (color, c) => {
		const value = color[(c + turn) % 3];
		// Monotonic curve that protects highlights and keeps black ink black.
		return Math.round(value + amount * value * (1 - ((amount < 0 ? 0.65 : 1) * value) / 255));
	};
}

// Blend toward neutral after exposure. Assign the rounding remainder to
// blue so the RGB sum used by castShadow stays identical at every pixel.
function mute(rgba, o, saturation) {
	const sum = rgba[o] + rgba[o + 1] + rgba[o + 2];
	const neutral = (sum / 3) * (1 - saturation);
	rgba[o] = Math.round(neutral + saturation * rgba[o]);
	rgba[o + 1] = Math.round(neutral + saturation * rgba[o + 1]);
	rgba[o + 2] = sum - rgba[o] - rgba[o + 1];
}

/** Paints on an empty patch. Only the historical palette adds black lining. */
export function recolorIcon(rgba, side, icon, random, variant) {
	const { chance, whole } = random;
	const [w, h] = [Math.min(icon.w, side), Math.min(icon.h, side)];
	const [left, top] = [whole(0, side - w), whole(0, side - h)];
	const isMirrored = chance(0.5);
	const map = variant ? trainingPalette(icon, random, variant) : benchmarkPalette(random);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = y * icon.w + (isMirrored ? w - 1 - x : x);
			if (icon.rgba[i * 4 + 3] < 128 || icon.mask?.[i]) continue;
			const color = icon.rgba.subarray(i * 4, i * 4 + 3);
			const mean = (color[0] + color[1] + color[2]) / 3;
			const o = ((y + top) * side + x + left) * 4;
			for (let c = 0; c < 3; c++) rgba[o + c] = Math.min(255, map(color, c, mean));
			if (variant?.saturation < 1) mute(rgba, o, variant.saturation);
			rgba[o + 3] = 255;
		}
	if (!variant) addBlack(rgba, side, random);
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
