// Software RGBA surface: the dependency-free renderer primitive (a plain pixel
// buffer — no platform drawing API is involved).
// Hosts (any GPU or CPU raster backend) may swap in hardware
// blitters behind the same semantics; this one always works and is fully
// deterministic, which makes it the reference for pixel tests.
// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the software raster primitive behind the video
// seam (plugins/SDLVideo is the hardware/faithful path); deterministic, so tests can pin pixels.

/**
 * Straight (non-premultiplied) RGBA framebuffer, row-major, 4 bytes/px.
 * Coordinates mirror the engine: x grows right, y grows down, in pixels.
 */
export class RgbaSurface {
	/**
	 * @param {number} width
	 * @param {number} height
	 */
	constructor(width, height) {
		if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
			throw new TypeError(`Invalid surface size ${width}x${height}`);
		}
		this.width = width;
		this.height = height;
		/** @type {Uint8ClampedArray} */
		this.data = new Uint8ClampedArray(width * height * 4);
	}

	/**
	 * Source-over blit of an RGBA image at (dx, dy) with optional constant
	 * alpha modulation — GemRB's BLENDED draw with a pre-multiplied
	 * globalAlpha (what HALFTRANS reduces to for sprites without their own
	 * translucency: 0.5).
	 *
	 * Pixels outside the surface are clipped; fully transparent source
	 * pixels leave the destination untouched (matching the engine's
	 * color-key → alpha 0 convention).
	 *
	 * @param {{ width: number, height: number, rgba: Uint8Array | Uint8ClampedArray }} src
	 * @param {number} dx destination x
	 * @param {number} dy destination y
	 * @param {{ alpha?: number }} [options] global alpha multiplier 0..1
	 */
	blit(src, dx, dy, options = {}) {
		const alpha = options.alpha ?? 1;
		if (!(alpha > 0)) return;
		const { data, width: cw, height: ch } = this;
		const srgba = src.rgba;
		const x0 = Math.max(0, dx);
		const y0 = Math.max(0, dy);
		const x1 = Math.min(cw, dx + src.width);
		const y1 = Math.min(ch, dy + src.height);
		for (let y = y0; y < y1; y++) {
			let s = ((y - dy) * src.width + (x0 - dx)) * 4;
			let d = (y * cw + x0) * 4;
			for (let x = x0; x < x1; x++, s += 4, d += 4) {
				const sa = (srgba[s + 3] * alpha) / 255;
				if (sa <= 0) continue;
				if (sa >= 1) {
					data[d] = srgba[s];
					data[d + 1] = srgba[s + 1];
					data[d + 2] = srgba[s + 2];
					data[d + 3] = 255;
					continue;
				}
				const da = data[d + 3] / 255;
				const oa = sa + da * (1 - sa);
				// straight-alpha over-composite
				for (let c = 0; c < 3; c++) {
					data[d + c] = (srgba[s + c] * sa + data[d + c] * da * (1 - sa)) / oa;
				}
				data[d + 3] = oa * 255;
			}
		}
	}

	/**
	 * Fill every pixel with a solid color (opaque by default).
	 * @param {[number, number, number, number]} rgba
	 */
	fill(rgba) {
		const { data } = this;
		for (let i = 0; i < data.length; i += 4) {
			data[i] = rgba[0];
			data[i + 1] = rgba[1];
			data[i + 2] = rgba[2];
			data[i + 3] = rgba[3];
		}
	}

	/**
	 * Read one pixel as [r, g, b, a].
	 * @param {number} x
	 * @param {number} y
	 */
	pixel(x, y) {
		const d = (y * this.width + x) * 4;
		return [this.data[d], this.data[d + 1], this.data[d + 2], this.data[d + 3]];
	}
}
