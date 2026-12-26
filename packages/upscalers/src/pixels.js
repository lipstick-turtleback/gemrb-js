// Pictures as plain bytes, four for each pixel: red, green, blue and opacity.
// SPDX-License-Identifier: MIT

/** Does anything show through? */
export function isOpaque(rgba) {
	for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return false;
	return true;
}

/** The opacity as a grey picture. */
export function opacity(rgba) {
	const out = new Uint8Array(rgba.length);
	for (let i = 0; i < out.length; i += 4) out.fill(rgba[i + 3], i, i + 3);
	for (let i = 3; i < out.length; i += 4) out[i] = 255;
	return out;
}

/** The enlarged colors with the enlarged opacity: a picture of it, or one value for each pixel. */
export function join(colors, mask) {
	const step = mask.length / colors.length;
	for (let i = 0; i < colors.length; i += 4) {
		const a = mask[i * step];
		// near both ends there is only the network's own ripple
		if (a < 8) colors.fill(0, i, i + 4);
		else colors[i + 3] = a > 247 ? 255 : a;
	}
	return colors;
}

/**
 * A picture's colors on an opaque ground, those of its rim carried outwards as far as the network looks, so that the shader never mixes in the black behind clear pixels.
 */
export function spread(rgba, w, h, reach) {
	const out = new Uint8Array(w * h * 4);
	const ring = new Uint8Array(w * h); // 1 in the figure, then the round that filled the pixel
	for (let o = 0; o < ring.length; o++) {
		if (!rgba[o * 4 + 3]) continue;
		ring[o] = 1;
		for (let c = o * 4; c < o * 4 + 3; c++) out[c] = rgba[c];
	}
	for (let round = 1; round <= reach; round++)
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const o = y * w + x;
				if (ring[o]) continue;
				let r = 0;
				let g = 0;
				let b = 0;
				let n = 0;
				for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
					for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
						const q = yy * w + xx;
						if (!ring[q] || ring[q] > round) continue;
						r += out[q * 4];
						g += out[q * 4 + 1];
						b += out[q * 4 + 2];
						n++;
					}
				if (!n) continue;
				ring[o] = round + 1;
				out[o * 4] = r / n;
				out[o * 4 + 1] = g / n;
				out[o * 4 + 2] = b / n;
			}
	for (let i = 3; i < out.length; i += 4) out[i] = 255;
	return out;
}

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);

/**
 * A picture made smaller, each new pixel the average of what it covers, in linear light and weighted by
 * opacity.
 */
export function shrink(rgba, w, h, W, H) {
	if (w === W && h === H) return rgba;
	const out = new Uint8Array(W * H * 4);
	for (let Y = 0; Y < H; Y++)
		for (let X = 0; X < W; X++) {
			const [left, right] = [(X * w) / W, ((X + 1) * w) / W];
			const [top, bottom] = [(Y * h) / H, ((Y + 1) * h) / H];
			const sum = [0, 0, 0];
			let covered = 0;
			for (let y = Math.floor(top); y < Math.min(h, bottom); y++)
				for (let x = Math.floor(left); x < Math.min(w, right); x++) {
					const part =
						(Math.min(x + 1, right) - Math.max(x, left)) *
						(Math.min(y + 1, bottom) - Math.max(y, top));
					const i = (y * w + x) * 4;
					const weight = part * rgba[i + 3];
					covered += weight;
					for (let c = 0; c < 3; c++) sum[c] += LINEAR[rgba[i + c]] * weight;
				}
			const o = (Y * W + X) * 4;
			if (covered <= 0) continue;
			for (let c = 0; c < 3; c++) out[o + c] = Math.round(255 * (sum[c] / covered) ** (1 / 2.2));
			out[o + 3] = Math.round((covered * W * H) / (w * h));
		}
	return out;
}
