// Software render backend for @gemrb-js/sdl — a CPU rasterizer with the same arithmetic as
// SDL's GLES2 renderer on a GPU: non-premultiplied RGBA8 targets, texel × mod in
// normalized floats, blendFuncSeparate/blendEquationSeparate semantics, unorm8
// round-to-nearest on store, nearest sampling at pixel centres, scissor clip.
// It is the headless reference the WebGL backend is checked against, and the
// Node/test renderer.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	SDL_BLENDFACTOR_DST_ALPHA,
	SDL_BLENDFACTOR_DST_COLOR,
	SDL_BLENDFACTOR_ONE,
	SDL_BLENDFACTOR_ONE_MINUS_DST_ALPHA,
	SDL_BLENDFACTOR_ONE_MINUS_DST_COLOR,
	SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA,
	SDL_BLENDFACTOR_ONE_MINUS_SRC_COLOR,
	SDL_BLENDFACTOR_SRC_ALPHA,
	SDL_BLENDFACTOR_SRC_COLOR,
	SDL_BLENDFACTOR_ZERO,
	SDL_BLENDOPERATION_ADD,
	SDL_BLENDOPERATION_MAXIMUM,
	SDL_BLENDOPERATION_MINIMUM,
	SDL_BLENDOPERATION_REV_SUBTRACT,
	SDL_BLENDOPERATION_SUBTRACT,
} from "../SDL_blendmode.js";

/** One colour factor for channel `i` (0..2 colour, 3 alpha). */
function factor(f, s, d, i) {
	switch (f) {
		case SDL_BLENDFACTOR_ZERO:
			return 0;
		case SDL_BLENDFACTOR_ONE:
			return 1;
		case SDL_BLENDFACTOR_SRC_COLOR:
			return s[i];
		case SDL_BLENDFACTOR_ONE_MINUS_SRC_COLOR:
			return 1 - s[i];
		case SDL_BLENDFACTOR_SRC_ALPHA:
			return s[3];
		case SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA:
			return 1 - s[3];
		case SDL_BLENDFACTOR_DST_COLOR:
			return d[i];
		case SDL_BLENDFACTOR_ONE_MINUS_DST_COLOR:
			return 1 - d[i];
		case SDL_BLENDFACTOR_DST_ALPHA:
			return d[3];
		case SDL_BLENDFACTOR_ONE_MINUS_DST_ALPHA:
			return 1 - d[3];
		default:
			return 0;
	}
}

function op(o, a, b) {
	switch (o) {
		case SDL_BLENDOPERATION_ADD:
			return a + b;
		case SDL_BLENDOPERATION_SUBTRACT:
			return a - b;
		case SDL_BLENDOPERATION_REV_SUBTRACT:
			return b - a;
		case SDL_BLENDOPERATION_MINIMUM:
			return Math.min(a, b);
		case SDL_BLENDOPERATION_MAXIMUM:
			return Math.max(a, b);
		default:
			return a + b;
	}
}

const unorm = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/**
 * Blend normalized source `s` into the RGBA8 pixel at `o` of `px` (GL blending, with
 * GL's MIN/MAX ignoring the factors).
 */
export function blendPixel(px, o, s, bf) {
	const d = [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255, px[o + 3] / 255];
	for (let i = 0; i < 4; i++) {
		const isA = i === 3;
		const o2 = isA ? bf.alphaOp : bf.colorOp;
		let v;
		if (o2 === SDL_BLENDOPERATION_MINIMUM || o2 === SDL_BLENDOPERATION_MAXIMUM)
			v = op(o2, s[i], d[i]);
		else {
			const sf = factor(isA ? bf.srcAlpha : bf.srcColor, s, d, i);
			const df = factor(isA ? bf.dstAlpha : bf.dstColor, s, d, i);
			v = op(o2, s[i] * sf, d[i] * df);
		}
		px[o + i] = unorm(v);
	}
}

/** A drawable RGBA8 image. */
class Image {
	constructor(w, h) {
		this.w = w;
		this.h = h;
		this.px = new Uint8Array(w * h * 4);
	}
}

/** `image` in the colours of a TEXTURE_SHADE (Pixels.h:127–145). */
function shadedImage({ w, h, linear, px }, shade) {
	const out = Object.assign(new Image(w, h), { linear });
	for (let i = 0; i < px.length; i += 4) {
		const avg = (px[i] >> 2) + (px[i + 1] >> 2) + (px[i + 2] >> 2);
		out.px[i] = shade === 1 ? avg : avg + 21;
		out.px[i + 1] = avg;
		out.px[i + 2] = shade === 1 ? avg : Math.max(0, avg - 32);
		out.px[i + 3] = px[i + 3];
	}
	return out;
}

/**
 * Create the software backend for a window of `w`×`h` output pixels.
 * @param {{w:number,h:number}} size
 */
export function createSoftwareBackend(size) {
	let screen = new Image(size.w, size.h);
	let target = screen;
	const frames = []; // presented frames (tests read the last one)

	const clipBox = (clip) => {
		const x0 = Math.max(0, clip.x);
		const y0 = Math.max(0, clip.y);
		const x1 = Math.min(target.w, clip.x + clip.w);
		const y1 = Math.min(target.h, clip.y + clip.h);
		return { x0, y0, x1, y1 };
	};
	/** Pixels whose centres fall in [x, x+w) × [y, y+h), inside the clip. */
	const span = (r, cb) => {
		const xs = Math.max(cb.x0, Math.ceil(r.x - 0.5));
		const xe = Math.min(cb.x1, Math.ceil(r.x + r.w - 0.5));
		const ys = Math.max(cb.y0, Math.ceil(r.y - 0.5));
		const ye = Math.min(cb.y1, Math.ceil(r.y + r.h - 0.5));
		return { xs, xe, ys, ye };
	};

	return {
		name: "software",
		maxTextureSize: 16384,
		outputSize: () => ({ w: screen.w, h: screen.h }),
		/** Host resize of the output (SDL_SetWindowSize). */
		resize(w, h) {
			const wasScreen = target === screen;
			screen = new Image(w, h);
			if (wasScreen) target = screen;
		},
		createTexture(w, h, _isTarget, scaleMode = 0) {
			const img = new Image(w, h);
			img.linear = scaleMode !== 0;
			return img;
		},
		setScaleMode(img, scaleMode) {
			img.linear = scaleMode !== 0;
		},
		destroyTexture(img) {
			if (target === img) target = screen;
			img.px = new Uint8Array(0);
		},
		updateTexture(img, r, rgba) {
			for (let y = 0; y < r.h; y++) {
				const ty = r.y + y;
				if (ty < 0 || ty >= img.h) continue;
				for (let x = 0; x < r.w; x++) {
					const tx = r.x + x;
					if (tx < 0 || tx >= img.w) continue;
					const s = (y * r.w + x) * 4;
					img.px.set(rgba.subarray(s, s + 4), (ty * img.w + tx) * 4);
				}
			}
		},
		setTarget(img) {
			target = img ?? screen;
		},
		clear(r, g, b, a) {
			for (let i = 0; i < target.px.length; i += 4) {
				target.px[i] = r;
				target.px[i + 1] = g;
				target.px[i + 2] = b;
				target.px[i + 3] = a;
			}
		},
		fillRects(rects, color, bf, clip) {
			const cb = clipBox(clip);
			const s = [color.r / 255, color.g / 255, color.b / 255, color.a / 255];
			for (let i = 0; i < rects.length; i += 4) {
				const { xs, xe, ys, ye } = span(
					{ x: rects[i], y: rects[i + 1], w: rects[i + 2], h: rects[i + 3] },
					cb,
				);
				for (let y = ys; y < ye; y++) {
					for (let x = xs; x < xe; x++) blendPixel(target.px, (y * target.w + x) * 4, s, bf);
				}
			}
		},
		copy(image, _size, src, dst, flip, mod, bf, clip, shade = 0) {
			const img = shade ? shadedImage(image, shade) : image;
			const cb = clipBox(clip);
			const { xs, xe, ys, ye } = span(dst, cb);
			const m = [mod.r / 255, mod.g / 255, mod.b / 255, mod.a / 255];
			const s = [0, 0, 0, 0];
			if (img.linear && (src.w !== dst.w || src.h !== dst.h)) {
				// SDL_SoftStretchLinear: bilinear between texel centres, clamped to src
				const at = (sx, sy, i) => img.px[(sy * img.w + sx) * 4 + i];
				for (let y = ys; y < ye; y++) {
					let fv = ((y + 0.5 - dst.y) / dst.h) * src.h - 0.5;
					fv = Math.min(src.h - 1, Math.max(0, fv));
					if (flip & 2) fv = src.h - 1 - fv;
					const v0 = Math.floor(fv);
					const v1 = Math.min(src.h - 1, v0 + 1);
					const wy = fv - v0;
					for (let x = xs; x < xe; x++) {
						let fu = ((x + 0.5 - dst.x) / dst.w) * src.w - 0.5;
						fu = Math.min(src.w - 1, Math.max(0, fu));
						if (flip & 1) fu = src.w - 1 - fu;
						const u0 = Math.floor(fu);
						const u1 = Math.min(src.w - 1, u0 + 1);
						const wx = fu - u0;
						for (let i = 0; i < 4; i++) {
							const top =
								at(src.x + u0, src.y + v0, i) * (1 - wx) + at(src.x + u1, src.y + v0, i) * wx;
							const bot =
								at(src.x + u0, src.y + v1, i) * (1 - wx) + at(src.x + u1, src.y + v1, i) * wx;
							s[i] = ((top * (1 - wy) + bot * wy) / 255) * m[i];
						}
						blendPixel(target.px, (y * target.w + x) * 4, s, bf);
					}
				}
				return;
			}
			for (let y = ys; y < ye; y++) {
				let v = Math.floor(((y + 0.5 - dst.y) / dst.h) * src.h);
				v = Math.min(src.h - 1, Math.max(0, v));
				const sy = flip & 2 ? src.y + src.h - 1 - v : src.y + v;
				for (let x = xs; x < xe; x++) {
					let u = Math.floor(((x + 0.5 - dst.x) / dst.w) * src.w);
					u = Math.min(src.w - 1, Math.max(0, u));
					const sx = flip & 1 ? src.x + src.w - 1 - u : src.x + u;
					const t = (sy * img.w + sx) * 4;
					for (let i = 0; i < 4; i++) s[i] = (img.px[t + i] / 255) * m[i];
					blendPixel(target.px, (y * target.w + x) * 4, s, bf);
				}
			}
		},
		geometry(pos, col, count, bf, clip) {
			const cb = clipBox(clip);
			for (let t = 0; t + 2 < count; t += 3) {
				const a = t * 2;
				const [x0, y0, x1, y1, x2, y2] = [
					pos[a],
					pos[a + 1],
					pos[a + 2],
					pos[a + 3],
					pos[a + 4],
					pos[a + 5],
				];
				const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
				if (!area) continue;
				// GPU top-left fill rule: a pixel centre exactly on an edge belongs to the
				// triangle only when that edge is a left edge (interior to its right) or a
				// top edge (horizontal, interior below). Edge i is opposite vertex i.
				const V = [
					[x0, y0],
					[x1, y1],
					[x2, y2],
				];
				const topLeft = [0, 1, 2].map((i) => {
					const [ax, ay] = V[(i + 1) % 3];
					const [bx, by] = V[(i + 2) % 3];
					let nx = -(by - ay);
					let ny = bx - ax;
					if (nx * (V[i][0] - ax) + ny * (V[i][1] - ay) < 0) {
						nx = -nx;
						ny = -ny;
					}
					return nx > 0 || (nx === 0 && ny > 0);
				});
				const inside = (w, i) => w > 0 || (w === 0 && topLeft[i]);
				const minX = Math.max(cb.x0, Math.floor(Math.min(x0, x1, x2)));
				const maxX = Math.min(cb.x1, Math.ceil(Math.max(x0, x1, x2)));
				const minY = Math.max(cb.y0, Math.floor(Math.min(y0, y1, y2)));
				const maxY = Math.min(cb.y1, Math.ceil(Math.max(y0, y1, y2)));
				for (let y = minY; y < maxY; y++) {
					for (let x = minX; x < maxX; x++) {
						const px = x + 0.5;
						const py = y + 0.5;
						const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
						const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
						const w2 = ((x0 - px) * (y1 - py) - (x1 - px) * (y0 - py)) / area;
						if (!inside(w0, 0) || !inside(w1, 1) || !inside(w2, 2)) continue;
						const s = [0, 1, 2, 3].map(
							(i) =>
								(w0 * col[t * 4 + i] + w1 * col[(t + 1) * 4 + i] + w2 * col[(t + 2) * 4 + i]) / 255,
						);
						blendPixel(target.px, (y * target.w + x) * 4, s, bf);
					}
				}
			}
		},
		readPixels(r) {
			const out = new Uint8Array(r.w * r.h * 4);
			for (let y = 0; y < r.h; y++) {
				const sy = r.y + y;
				if (sy < 0 || sy >= target.h) continue;
				for (let x = 0; x < r.w; x++) {
					const sx = r.x + x;
					if (sx < 0 || sx >= target.w) continue;
					const s = (sy * target.w + sx) * 4;
					out.set(target.px.subarray(s, s + 4), (y * r.w + x) * 4);
				}
			}
			return out;
		},
		present() {
			frames.push(new Uint8Array(screen.px));
			if (frames.length > 2) frames.shift();
		},
		/** Test/inspection handle: the last presented frame and the live screen. */
		inspect: () => ({ screen, frames }),
	};
}
