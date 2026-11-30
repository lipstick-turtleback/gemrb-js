// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Browser VideoService — the raster seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js VideoService). Wraps a 2D
 * canvas so the portable engine core blits/fills/lines through this service
 * instead of touching canvas globals. A non-browser host supplies its own
 * VideoService (software rasterizer, SDL, …) with the same shape.
 *
 * Surfaces are RGBA byte buffers ({width, height, data}); blit uploads them via
 * ImageData. Colors are packed 0xRRGGBBAA numbers.
 */

/** Pack a CSS rgba() string from a 0xRRGGBBAA number. */
function cssColor(rgba) {
	const r = (rgba >>> 24) & 0xff;
	const g = (rgba >>> 16) & 0xff;
	const b = (rgba >>> 8) & 0xff;
	const a = (rgba & 0xff) / 255;
	return `rgba(${r},${g},${b},${a})`;
}

/**
 * @param {HTMLCanvasElement} canvas the on-screen (or offscreen) target
 * @returns {import("@grb/engine").VideoService}
 */
export function createVideoService(canvas) {
	const ctx = canvas.getContext("2d");
	let tint = null;
	let clip = null;
	let clipDepth = 0; // H-9: save/restore pairing across repeated setClip calls

	function makeSurface(w, h) {
		return { width: w, height: h, data: new Uint8Array(w * h * 4) };
	}

	function upload(src) {
		// ImageData needs a Uint8ClampedArray view over the RGBA bytes.
		const img = new ImageData(
			new Uint8ClampedArray(src.data.buffer, src.data.byteOffset, src.data.length),
			src.width,
			src.height,
		);
		return img;
	}

	return {
		createCanvas: makeSurface,
		blit(src, dx, dy) {
			ctx.putImageData(upload(src), dx, dy);
		},
		blitScaled(src, dx, dy, dw, dh) {
			// putImageData ignores transforms; scale via a temp canvas drawImage.
			const tmp = document.createElement("canvas");
			tmp.width = src.width;
			tmp.height = src.height;
			tmp.getContext("2d").putImageData(upload(src), 0, 0);
			ctx.drawImage(tmp, dx, dy, dw, dh);
		},
		fillRect(x, y, w, h, rgba) {
			ctx.fillStyle = cssColor(rgba);
			ctx.fillRect(x, y, w, h);
		},
		drawLine(x0, y0, x1, y1, rgba) {
			ctx.strokeStyle = cssColor(rgba);
			ctx.beginPath();
			ctx.moveTo(x0, y0);
			ctx.lineTo(x1, y1);
			ctx.stroke();
		},
		drawText(text, x, y, style = {}) {
			ctx.fillStyle = cssColor(style.color ?? 0xffffffff);
			ctx.font = style.font ?? "12px monospace";
			ctx.fillText(text, x, y);
		},
		setPalette(_pal) {
			// Palette application happens at BAM decode (core); the canvas service
			// receives already-RGBA surfaces, so this is a no-op seam.
		},
		setTint(rgba) {
			tint = rgba;
		},
		setClip(rect) {
			clip = rect;
			if (rect) {
				ctx.save();
				clipDepth++;
				ctx.beginPath();
				ctx.rect(rect.x, rect.y, rect.w, rect.h);
				ctx.clip();
			} else if (clipDepth > 0) {
				ctx.restore();
				clipDepth--;
			}
		},
		present() {
			// A visible canvas presents itself; an offscreen buffer host would
			// flush here. Tint overlay applied on present when set.
			if (tint != null) {
				ctx.fillStyle = cssColor(tint);
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			void clip;
		},
		screenSize() {
			return { w: canvas.width, h: canvas.height };
		},
	};
}
