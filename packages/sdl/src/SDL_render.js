// SDL_render — the SDL2 2D renderer API GemRB's SDL20Video driver calls, with
// SDL_render.c's state rules kept exactly:
// - SDL_SetRenderTarget(texture) resets the viewport to the texture and drops the clip
//   rect; switching back to the default target restores the saved viewport/clip/scale.
// - SDL_RenderClear ignores the clip rect and viewport (clears the whole target).
// - SDL_RenderSetLogicalSize letterboxes the default target (float scale, centred).
// - Lines use the SDL ≥ 2.0.20 default line method (SDL_RENDERLINEMETHOD_POINTS →
//   RenderDrawLinesWithRectsF): axis-aligned segments are single fill rects, diagonals
//   Bresenham points; the joint of consecutive segments is drawn once (draw_last).
// - SDL_RenderDrawRect is a closed 5-point polyline; SDL_RenderDrawPoint(s) are 1×1
//   fills at the point.
// - Texture colour/alpha mods multiply the texel (non-premultiplied), then the blend.
// Rendering itself goes to a backend (render/software.js, render/webgl.js); the backend
// only ever sees target-pixel coordinates, decomposed blend factors and a clip rect.
// Out-pointer convention: a C call that writes scalars through pointers returns an
// object with those fields (SDL_QueryTexture → {ret, format, access, w, h}); a call that
// fills a struct takes that struct and fills it (SDL_GetRendererInfo(r, info)).
// SPDX-License-Identifier: Zlib

import { blendModeFactors, SDL_BLENDMODE_BLEND, SDL_BLENDMODE_NONE } from "./SDL_blendmode.js";
import { SDL_GetError, SDL_SetError, SDL_Unsupported } from "./SDL_error.js";
import {
	decodeToRGBA,
	encodeFromRGBA,
	SDL_ISPIXELFORMAT_ALPHA,
	SDL_PIXELFORMAT_ABGR8888,
	SDL_PIXELFORMAT_ARGB8888,
	SDL_PIXELFORMAT_RGB888,
	SDL_PIXELFORMAT_UNKNOWN,
	SDL_PIXELFORMAT_YV12,
	SDL_PixelFormat,
} from "./SDL_pixels.js";
import { densePixelsOf, surfaceToRGBA } from "./SDL_surface.js";

export const SDL_RENDERER_SOFTWARE = 0x1;
export const SDL_RENDERER_ACCELERATED = 0x2;
export const SDL_RENDERER_PRESENTVSYNC = 0x4;
export const SDL_RENDERER_TARGETTEXTURE = 0x8;

export const SDL_TEXTUREACCESS_STATIC = 0;
export const SDL_TEXTUREACCESS_STREAMING = 1;
export const SDL_TEXTUREACCESS_TARGET = 2;

// SDL_ScaleMode (SDL 2.0.12)
export const SDL_ScaleModeNearest = 0;
export const SDL_ScaleModeLinear = 1;
export const SDL_ScaleModeBest = 2;

/**
 * SDL_GetScaleMode (SDL_render.c): SDL_HINT_RENDER_SCALE_QUALITY at texture creation —
 * unset/"0"/"nearest" → nearest, "1"/"linear" → linear, "2"/"best" → best (sampled
 * linearly by the GL renderers).
 */
export function scaleModeFromHint(hint) {
	if (hint == null || hint === "0" || /^nearest$/i.test(hint)) return SDL_ScaleModeNearest;
	if (hint === "1" || /^linear$/i.test(hint)) return SDL_ScaleModeLinear;
	if (hint === "2" || /^best$/i.test(hint)) return SDL_ScaleModeBest;
	return SDL_ScaleModeNearest; // SDL_atoi of an unknown string is 0
}

export const SDL_FLIP_NONE = 0x0;
export const SDL_FLIP_HORIZONTAL = 0x1;
export const SDL_FLIP_VERTICAL = 0x2;

export const SDL_ALPHA_OPAQUE = 255;
export const SDL_ALPHA_TRANSPARENT = 0;

/** SDL_Renderer */
export class SDL_Renderer {
	constructor(window, backend, flags) {
		this.window = window;
		this.backend = backend;
		this.flags = flags;
		this.name = backend.name;
		this.target = null;
		this.drawColor = { r: 255, g: 255, b: 255, a: 255 };
		this.blendMode = SDL_BLENDMODE_NONE;
		this.logical = { w: 0, h: 0 };
		// the active view (viewport in target pixels, scale, clip in view coordinates)
		this.view = { viewport: { x: 0, y: 0, w: 0, h: 0 }, scale: { x: 1, y: 1 }, clip: null };
		this.defaultView = null; // saved while a texture is the target
		this.outputSeen = { w: 0, h: 0 };
		this.textures = new Set();
		this.presented = 0; // pictures shown so far (host seam)
		// Per-call scratch rects (PERF-1, audit-render-perf-2026-12-19): SDL's C copy path
		// allocates nothing per draw. These are rewritten on every call and handed to the
		// backend, which reads them before returning and keeps no reference (the WebGL
		// queue copies the clip into a command it opens; Pixi copies it into its slot).
		this.scratch = {
			src: { x: 0, y: 0, w: 0, h: 0 },
			dst: { x: 0, y: 0, w: 0, h: 0 },
			size: { w: 0, h: 0 },
			mod: { r: 255, g: 255, b: 255, a: 255 },
			clip: { x: 0, y: 0, w: 0, h: 0 },
			geoPos: new Float32Array(0), // SDL_RenderGeometryRaw vertices (grow-only)
			geoCol: new Uint8Array(0),
		};
		this.updateDefaultView();
	}

	/** Recompute the default target's view from the output and logical sizes. */
	updateDefaultView() {
		const out = this.backend.outputSize();
		this.outputSeen = { w: out.w, h: out.h };
		const view = this.target ? this.defaultView : this.view;
		if (!view) return;
		if (this.logical.w > 0 && this.logical.h > 0) {
			// UpdateLogicalSize, letterbox policy (SDL_render.c)
			const want = this.logical.w / this.logical.h;
			const real = out.w / out.h;
			let scale;
			if (Math.abs(want - real) < 0.0001) scale = out.w / this.logical.w;
			else if (want > real) scale = out.w / this.logical.w;
			else scale = out.h / this.logical.h;
			const vw = Math.floor(this.logical.w * scale);
			const vh = Math.floor(this.logical.h * scale);
			view.viewport = {
				x: Math.trunc((out.w - vw) / 2),
				y: Math.trunc((out.h - vh) / 2),
				w: vw,
				h: vh,
			};
			view.scale = { x: scale, y: scale };
		} else {
			view.viewport = { x: 0, y: 0, w: out.w, h: out.h };
			view.scale = { x: 1, y: 1 };
		}
	}

	/** Bind the current target in the backend, following an output resize. */
	bind() {
		if (!this.target) {
			const out = this.backend.outputSize();
			if (out.w !== this.outputSeen.w || out.h !== this.outputSeen.h) this.updateDefaultView();
		}
		this.backend.setTarget(this.target?.handle ?? null);
	}

	/** View coordinates → target pixels. */
	px(x, y) {
		const v = this.view;
		return { x: v.viewport.x + x * v.scale.x, y: v.viewport.y + y * v.scale.y };
	}

	/**
	 * The clip in target pixels: the viewport, intersected with the clip rect. Returns the
	 * renderer's scratch rect (rewritten on the next call): callers hand it straight to the
	 * backend, which copies what it keeps.
	 */
	pixelClip() {
		const v = this.view;
		const vp = v.viewport;
		let x = vp.x;
		let y = vp.y;
		let w = vp.w;
		let h = vp.h;
		if (v.clip) {
			// intersect(viewport, clip in target pixels), as before, without the temporaries
			const cx = vp.x + v.clip.x * v.scale.x;
			const cy = vp.y + v.clip.y * v.scale.y;
			const x2 = Math.min(x + w, cx + v.clip.w * v.scale.x);
			const y2 = Math.min(y + h, cy + v.clip.h * v.scale.y);
			x = Math.max(x, cx);
			y = Math.max(y, cy);
			w = Math.max(0, x2 - x);
			h = Math.max(0, y2 - y);
		}
		const out = this.scratch.clip;
		out.x = Math.round(x);
		out.y = Math.round(y);
		out.w = Math.round(w);
		out.h = Math.round(h);
		return out;
	}
}

const intersect = (a, b) => {
	const x = Math.max(a.x, b.x);
	const y = Math.max(a.y, b.y);
	const x2 = Math.min(a.x + a.w, b.x + b.w);
	const y2 = Math.min(a.y + a.h, b.y + b.h);
	return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
};

/** What SDL_SetTextureShade does to a texture's colors. */
export const TEXTURE_SHADE = Object.freeze({ NONE: 0, GREY: 1, SEPIA: 2 });

/** SDL_Texture */
export class SDL_Texture {
	constructor(renderer, format, access, w, h) {
		this.renderer = renderer;
		this.format = format >>> 0;
		this.access = access;
		this.w = w;
		this.h = h;
		this.blendMode = SDL_ISPIXELFORMAT_ALPHA(format) ? SDL_BLENDMODE_BLEND : SDL_BLENDMODE_NONE;
		this.r = 255;
		this.g = 255;
		this.b = 255;
		this.a = 255;
		this.shade = TEXTURE_SHADE.NONE;
		this.scaleMode = scaleModeFromHint(renderer.window?.getHint?.("SDL_RENDER_SCALE_QUALITY"));
		this.handle = renderer.backend.createTexture(
			w,
			h,
			access === SDL_TEXTUREACCESS_TARGET,
			this.scaleMode,
		);
		this.destroyed = false;
	}
}

// --- renderer lifetime ------------------------------------------------------------

/** SDL_CreateRenderer — `index` and driver hints are ignored: one backend per window. */
export function SDL_CreateRenderer(window, _index, flags) {
	if (!window) {
		SDL_SetError("Invalid window");
		return null;
	}
	if (window.renderer) {
		SDL_SetError("Renderer already associated with window");
		return null;
	}
	const backend = window.createBackend?.(window);
	if (!backend) {
		// keep a more specific driver error when the backend set one (SDL2 keeps the
		// last driver's error too); fall back to the generic message otherwise
		if (!SDL_GetError()) SDL_SetError("Couldn't find matching render driver");
		return null;
	}
	const renderer = new SDL_Renderer(window, backend, flags);
	window.renderer = renderer;
	return renderer;
}

/** SDL_DestroyRenderer */
export function SDL_DestroyRenderer(renderer) {
	if (!renderer) return;
	for (const t of renderer.textures) SDL_DestroyTexture(t);
	renderer.backend.destroy?.();
	if (renderer.window) renderer.window.renderer = null;
}

/** SDL_GetRendererInfo(renderer, info) — fills `info` like the C struct. */
export function SDL_GetRendererInfo(renderer, info) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	info.name = renderer.name;
	info.flags = renderer.flags | SDL_RENDERER_TARGETTEXTURE;
	// SDL's GL/GLES2 renderers list ARGB8888 first — SDLPixelFormatFromBufferFormat
	// (SDL20Video.h:24–50) takes index 0 as the DISPLAY format.
	info.texture_formats = [...TEXTURE_FORMATS];
	info.num_texture_formats = TEXTURE_FORMATS.length;
	info.max_texture_width = renderer.backend.maxTextureSize ?? 16384;
	info.max_texture_height = renderer.backend.maxTextureSize ?? 16384;
	return 0;
}

/** SDL_GetRendererOutputSize → {ret, w, h} */
export function SDL_GetRendererOutputSize(renderer) {
	const { w, h } = renderer.backend.outputSize();
	return { ret: 0, w, h };
}

/** SDL_RenderLogicalToWindow (SDL_render.c) — convert output pixels to window units. */
export function SDL_RenderLogicalToWindow(renderer, x, y) {
	const p = renderer.px(x, y);
	const size = renderer.backend.outputSize();
	return {
		x: Math.trunc((p.x * renderer.window.w) / size.w),
		y: Math.trunc((p.y * renderer.window.h) / size.h),
	};
}
/** SDL_RenderSetLogicalSize */
export function SDL_RenderSetLogicalSize(renderer, w, h) {
	renderer.logical = { w, h };
	renderer.updateDefaultView();
	return 0;
}

/** SDL_RenderGetLogicalSize → {w, h} */
export const SDL_RenderGetLogicalSize = (renderer) => ({ ...renderer.logical });

/** SDL_RenderGetScale → {scaleX, scaleY} */
export function SDL_RenderGetScale(renderer) {
	return { scaleX: renderer.view.scale.x, scaleY: renderer.view.scale.y };
}

/** SDL_RenderGetViewport → SDL_Rect in view coordinates. */
export function SDL_RenderGetViewport(renderer) {
	const v = renderer.view;
	return {
		x: 0,
		y: 0,
		w: Math.floor(v.viewport.w / v.scale.x),
		h: Math.floor(v.viewport.h / v.scale.y),
	};
}

// --- textures ---------------------------------------------------------------------

/** SDL_CreateTexture */
export function SDL_CreateTexture(renderer, format, access, w, h) {
	if (!renderer) {
		SDL_SetError("Invalid renderer");
		return null;
	}
	if (w <= 0 || h <= 0) {
		SDL_SetError("Texture dimensions can't be 0");
		return null;
	}
	if (format === SDL_PIXELFORMAT_UNKNOWN || format === SDL_PIXELFORMAT_YV12) {
		SDL_SetError(`Texture format ${format} not supported by the renderer`);
		return null;
	}
	const t = new SDL_Texture(renderer, format, access, w, h);
	renderer.textures.add(t);
	return t;
}

/** Fill a texture that has a twin with the picture that is to be seen now. */
function showTwin(texture) {
	const { handle, renderer, twin, plain } = texture;
	if (!twin.pixels) return; // the texture alone has them
	const { backend } = renderer;
	const dense = backend.density > 1 && twin.shown();
	if (typeof twin.pixels === "function")
		backend.updateDense(handle, dense ? twin.density : 1, twin.pixels);
	else if (!dense) return backend.updateDense(handle, 1, plain());
	else backend.updateDense(handle, twin.density, twin.pixels);
	if (twin.once) twin.pixels = texture.plain = null;
}

/**
 * Fill the whole texture from `pixels` if they have a denser twin (setDensePixels).
 * @param {() => Uint8Array} plain `pixels` themselves as RGBA, for when the twin is not to be seen
 */
function uploadDense(texture, pixels, plain) {
	const twin = texture.renderer.backend.updateDense ? densePixelsOf(pixels) : null;
	if (twin && !twin.pixels) {
		if (texture.twin === twin) return true;
		SDL_SetError("a second texture of a picture that was kept for one"); // it shows the plain one
		return false;
	}
	texture.twin = twin;
	texture.plain = twin && plain;
	if (twin) showTwin(texture);
	return twin !== null;
}

/**
 * Host seam (not SDL API): draw with `density` real pixels for each of the window's, each way, and
 * show every picture that has a denser twin as is right now.
 */
export function SDL_RefreshDensity(renderer, density) {
	const { backend } = renderer;
	if (!backend.setDensity) return SDL_Unsupported(`${renderer.name}: pixel density`);
	backend.setDensity(density);
	for (const texture of renderer.textures) if (texture.twin) showTwin(texture);
	return 0;
}

const TEXTURE_FORMATS = [
	SDL_PIXELFORMAT_ARGB8888,
	SDL_PIXELFORMAT_ABGR8888, // as SDL's OpenGL ES 2 renderer; it is what the backends store
	SDL_PIXELFORMAT_RGB888,
];

/**
 * SDL_CreateTextureFromSurface — like SDL: the surface's own format if textures have it, else an alpha format when the surface has alpha
 * or a colour key (the key becomes transparent), else RGB888; the texture inherits
 * BLEND when it has alpha. A host-image surface is uploaded as is.
 */
export function SDL_CreateTextureFromSurface(renderer, surface) {
	if (!surface) {
		SDL_SetError("SDL_CreateTextureFromSurface() passed NULL surface");
		return null;
	}
	const needAlpha =
		Boolean(surface.format.Amask) || surface.colorkeyEnabled || Boolean(surface.image);
	const own = surface.format.format;
	const other = needAlpha ? SDL_PIXELFORMAT_ARGB8888 : SDL_PIXELFORMAT_RGB888;
	const exact = TEXTURE_FORMATS.includes(own) && Boolean(surface.format.Amask) === needAlpha;
	const format = exact ? own : other;
	const t = SDL_CreateTexture(renderer, format, SDL_TEXTUREACCESS_STATIC, surface.w, surface.h);
	if (!t) return null;
	if (surface.image) {
		if (!renderer.backend.uploadImage) {
			SDL_Unsupported(`${renderer.name}: host image surfaces`);
			return t;
		}
		renderer.backend.uploadImage(t.handle, surface.image);
	} else if (!uploadDense(t, surface.pixels, () => surfaceToRGBA(surface))) {
		renderer.backend.updateTexture(
			t.handle,
			{ x: 0, y: 0, w: surface.w, h: surface.h },
			surfaceToRGBA(surface),
		);
	}
	t.blendMode = needAlpha ? SDL_BLENDMODE_BLEND : SDL_BLENDMODE_NONE;
	return t;
}

/** SDL_DestroyTexture */
export function SDL_DestroyTexture(texture) {
	if (!texture || texture.destroyed) return;
	const r = texture.renderer;
	if (r.target === texture) SDL_SetRenderTarget(r, null);
	r.backend.destroyTexture(texture.handle);
	r.textures.delete(texture);
	texture.destroyed = true;
}

/** SDL_QueryTexture → {ret, format, access, w, h} */
export function SDL_QueryTexture(texture) {
	if (!texture) {
		SDL_SetError("Invalid texture");
		return { ret: -1, format: 0, access: 0, w: 0, h: 0 };
	}
	return { ret: 0, format: texture.format, access: texture.access, w: texture.w, h: texture.h };
}

/** SDL_UpdateTexture — `pixels` in the texture's format with `pitch`. */
export function SDL_UpdateTexture(texture, rect, pixels, pitch) {
	if (!texture) return SDL_SetError("Invalid texture");
	const r = rect ?? { x: 0, y: 0, w: texture.w, h: texture.h };
	if (r.w <= 0 || r.h <= 0) return 0;
	const plain = () => decodeToRGBA(pixels, pitch, new SDL_PixelFormat(texture.format), r.w, r.h);
	if (!rect && uploadDense(texture, pixels, plain)) return 0;
	texture.renderer.backend.updateTexture(texture.handle, r, plain());
	return 0;
}

/** SDL_UpdateYUVTexture — YUV textures are not created by this renderer. */
export const SDL_UpdateYUVTexture = (_texture) => SDL_Unsupported("SDL_UpdateYUVTexture");

/** SDL_SetTextureBlendMode */
export function SDL_SetTextureBlendMode(texture, mode) {
	if (!texture) return SDL_SetError("Invalid texture");
	if (!blendModeFactors(mode)) return SDL_SetError(`Invalid blend mode ${mode}`);
	texture.blendMode = mode >>> 0;
	return 0;
}

/** SDL_GetTextureBlendMode → {ret, blendMode} */
export const SDL_GetTextureBlendMode = (texture) => ({ ret: 0, blendMode: texture.blendMode });

/** SDL_SetTextureScaleMode (SDL 2.0.12) */
export function SDL_SetTextureScaleMode(texture, scaleMode) {
	if (!texture) return SDL_SetError("Invalid texture");
	if (scaleMode < SDL_ScaleModeNearest || scaleMode > SDL_ScaleModeBest)
		return SDL_SetError(`Invalid scale mode ${scaleMode}`);
	texture.scaleMode = scaleMode;
	texture.renderer.backend.setScaleMode?.(texture.handle, scaleMode);
	return 0;
}

/** SDL_GetTextureScaleMode → {ret, scaleMode} */
export const SDL_GetTextureScaleMode = (texture) =>
	texture
		? { ret: 0, scaleMode: texture.scaleMode }
		: { ret: SDL_SetError("Invalid texture"), scaleMode: 0 };

/** SDL_SetTextureAlphaMod */
export function SDL_SetTextureAlphaMod(texture, alpha) {
	if (!texture) return SDL_SetError("Invalid texture");
	texture.a = alpha & 0xff;
	return 0;
}

/** SDL_SetTextureColorMod */
export function SDL_SetTextureColorMod(texture, r, g, b) {
	if (!texture) return SDL_SetError("Invalid texture");
	texture.r = r & 0xff;
	texture.g = g & 0xff;
	texture.b = b & 0xff;
	return 0;
}

/**
 * Host seam (not SDL API): copies of `texture` are grey or brown from now on, as GemRB's GL build
 * draws them (`u_greyMode`, BlitRGBA.glsl). The colour mod is applied to the shaded colour.
 * @param {number} shade TEXTURE_SHADE
 */
export function SDL_SetTextureShade(texture, shade) {
	if (!texture) return SDL_SetError("Invalid texture");
	if (!(shade >= TEXTURE_SHADE.NONE && shade <= TEXTURE_SHADE.SEPIA))
		return SDL_SetError(`Invalid texture shade ${shade}`);
	texture.shade = shade;
	return 0;
}

// --- render state -----------------------------------------------------------------

/** SDL_SetRenderTarget — the view switch of SDL_render.c. */
export function SDL_SetRenderTarget(renderer, texture) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	if (texture && texture.access !== SDL_TEXTUREACCESS_TARGET)
		return SDL_SetError("Texture not created with SDL_TEXTUREACCESS_TARGET");
	if (texture === renderer.target) return 0;
	if (texture && !renderer.target) renderer.defaultView = renderer.view;
	renderer.target = texture ?? null;
	if (texture) {
		renderer.view = {
			viewport: { x: 0, y: 0, w: texture.w, h: texture.h },
			scale: { x: 1, y: 1 },
			clip: null,
		};
	} else {
		renderer.view = renderer.defaultView ?? renderer.view;
		renderer.defaultView = null;
		renderer.updateDefaultView();
	}
	return 0;
}

/** SDL_GetRenderTarget */
export const SDL_GetRenderTarget = (renderer) => renderer.target;

/** SDL_SetRenderDrawColor */
export function SDL_SetRenderDrawColor(renderer, r, g, b, a) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	renderer.drawColor = { r: r & 0xff, g: g & 0xff, b: b & 0xff, a: a & 0xff };
	return 0;
}

/** SDL_SetRenderDrawBlendMode */
export function SDL_SetRenderDrawBlendMode(renderer, mode) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	if (!blendModeFactors(mode)) return SDL_SetError(`Invalid blend mode ${mode}`);
	renderer.blendMode = mode >>> 0;
	return 0;
}

/** SDL_RenderSetClipRect — null disables clipping. */
export function SDL_RenderSetClipRect(renderer, rect) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	renderer.view.clip = rect ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : null;
	return 0;
}

/** SDL_RenderGetClipRect → SDL_Rect (all zero when clipping is off). */
export const SDL_RenderGetClipRect = (renderer) => renderer.view.clip ?? { x: 0, y: 0, w: 0, h: 0 };

/** SDL_RenderIsClipEnabled */
export const SDL_RenderIsClipEnabled = (renderer) => (renderer.view.clip ? 1 : 0);

// --- drawing ----------------------------------------------------------------------

/** SDL_RenderClear — the whole target, ignoring viewport and clip. */
export function SDL_RenderClear(renderer) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	renderer.bind();
	const c = renderer.drawColor;
	renderer.backend.clear(c.r, c.g, c.b, c.a);
	return 0;
}

const drawFactors = (renderer) => blendModeFactors(renderer.blendMode);

/** Fill view-space rects (x, y, w, h quadruples) with the draw colour. */
function fillViewRects(renderer, rects) {
	if (!rects.length) return 0;
	renderer.bind();
	const v = renderer.view;
	const out = new Float32Array(rects.length);
	for (let i = 0; i < rects.length; i += 4) {
		const p = renderer.px(rects[i], rects[i + 1]);
		out[i] = p.x;
		out[i + 1] = p.y;
		out[i + 2] = rects[i + 2] * v.scale.x;
		out[i + 3] = rects[i + 3] * v.scale.y;
	}
	renderer.backend.fillRects(out, renderer.drawColor, drawFactors(renderer), renderer.pixelClip());
	return 0;
}

/** SDL_RenderFillRect — null fills the whole viewport. */
export function SDL_RenderFillRect(renderer, rect) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	const r = rect ?? SDL_RenderGetViewport(renderer);
	if (r.w <= 0 || r.h <= 0) return 0;
	return fillViewRects(renderer, [r.x, r.y, r.w, r.h]);
}

/** SDL_RenderFillRects */
export function SDL_RenderFillRects(renderer, rects, count = rects.length) {
	const flat = [];
	for (let i = 0; i < count; i++) {
		const r = rects[i];
		if (r.w > 0 && r.h > 0) flat.push(r.x, r.y, r.w, r.h);
	}
	return fillViewRects(renderer, flat);
}

/** SDL_RenderDrawPoint */
export const SDL_RenderDrawPoint = (renderer, x, y) => fillViewRects(renderer, [x, y, 1, 1]);

/**
 * SDL_RenderDrawPoints — `points` is an array of {x,y} or a packed (x,y) typed array
 * (std::vector<SDL_Point> memory layout).
 */
export function SDL_RenderDrawPoints(renderer, points, count) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	const packed = typeof points[0] === "number";
	const n = count ?? (packed ? points.length / 2 : points.length);
	const flat = new Array(n * 4);
	for (let i = 0; i < n; i++) {
		flat[i * 4] = packed ? points[i * 2] : points[i].x;
		flat[i * 4 + 1] = packed ? points[i * 2 + 1] : points[i].y;
		flat[i * 4 + 2] = 1;
		flat[i * 4 + 3] = 1;
	}
	return fillViewRects(renderer, flat);
}

/** Bresenham (SDL_render.c plotLineLow/plotLineHigh via RenderDrawLineBresenham). */
function bresenham(x0, y0, x1, y1, drawLast, out) {
	const dx = Math.abs(x1 - x0);
	const dy = -Math.abs(y1 - y0);
	const sx = x0 < x1 ? 1 : -1;
	const sy = y0 < y1 ? 1 : -1;
	let err = dx + dy;
	let x = x0;
	let y = y0;
	// bound: Bresenham advances x or y toward (x1,y1) on every pass.
	for (;;) {
		if (x === x1 && y === y1) {
			if (drawLast) out.push(x, y, 1, 1);
			return;
		}
		out.push(x, y, 1, 1);
		const e2 = 2 * err;
		if (e2 >= dy) {
			err += dy;
			x += sx;
		}
		if (e2 <= dx) {
			err += dx;
			y += sy;
		}
	}
}

/** SDL_RenderDrawLine — SDL_RenderDrawLineF: a two-point SDL_RenderDrawLinesF. */
export const SDL_RenderDrawLine = (renderer, x1, y1, x2, y2) =>
	SDL_RenderDrawLines(renderer, [x1, y1, x2, y2], 2);

/**
 * SDL_RenderDrawLines — SDL2's default SDL_RENDERLINEMETHOD_POINTS path
 * (SDL_GetRenderLineMethod → RenderDrawLinesWithRectsF, SDL_render.c, SDL2 branch):
 * an axis-aligned segment becomes ONE fill rect, only a diagonal goes through
 * Bresenham. Each segment leaves out its end point (the next segment's joint) except
 * the last one, which keeps it unless the polyline closes on its first point after
 * having drawn. Diagonal points are queued as they are made, the rects all at the
 * end — SDL's command order.
 */
export function SDL_RenderDrawLines(renderer, points, count) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	const packed = typeof points[0] === "number";
	const n = count ?? (packed ? points.length / 2 : points.length);
	if (n < 1) return 0;
	const X = (i) => (packed ? points[i * 2] : points[i].x);
	const Y = (i) => (packed ? points[i * 2 + 1] : points[i].y);
	if (n === 1) return SDL_RenderDrawPoint(renderer, X(0), Y(0));
	const rects = [];
	let drewLine = false;
	let drawLast = false;
	for (let i = 0; i < n - 1; i++) {
		const sameX = X(i) === X(i + 1);
		const sameY = Y(i) === Y(i + 1);
		if (i === n - 2) {
			if (!drewLine || X(i + 1) !== X(0) || Y(i + 1) !== Y(0)) drawLast = true;
		} else if (sameX && sameY) {
			continue;
		}
		const last = drawLast ? 1 : 0;
		if (sameX) {
			const minY = Math.min(Y(i), Y(i + 1));
			const maxY = Math.max(Y(i), Y(i + 1));
			let y = minY;
			if (!drawLast && Y(i + 1) < Y(i)) y += 1;
			rects.push(X(i), y, 1, maxY - minY + last);
		} else if (sameY) {
			const minX = Math.min(X(i), X(i + 1));
			const maxX = Math.max(X(i), X(i + 1));
			let x = minX;
			if (!drawLast && X(i + 1) < X(i)) x += 1;
			rects.push(x, Y(i), maxX - minX + last, 1);
		} else {
			const flat = [];
			bresenham(
				Math.round(X(i)),
				Math.round(Y(i)),
				Math.round(X(i + 1)),
				Math.round(Y(i + 1)),
				drawLast,
				flat,
			);
			fillViewRects(renderer, flat);
		}
		drewLine = true;
	}
	// a zero-length rect (a degenerate non-last segment never reaches here) draws nothing
	const kept = [];
	for (let i = 0; i < rects.length; i += 4)
		if (rects[i + 2] > 0 && rects[i + 3] > 0)
			kept.push(rects[i], rects[i + 1], rects[i + 2], rects[i + 3]);
	return fillViewRects(renderer, kept);
}

/** SDL_RenderDrawRect — a closed polyline over the rect's edge pixels. */
export function SDL_RenderDrawRect(renderer, rect) {
	const r = rect ?? SDL_RenderGetViewport(renderer);
	if (r.w <= 0 || r.h <= 0) return 0;
	const pts = [
		{ x: r.x, y: r.y },
		{ x: r.x + r.w - 1, y: r.y },
		{ x: r.x + r.w - 1, y: r.y + r.h - 1 },
		{ x: r.x, y: r.y + r.h - 1 },
		{ x: r.x, y: r.y },
	];
	return SDL_RenderDrawLines(renderer, pts, 5);
}

/** SDL_RenderCopy */
export const SDL_RenderCopy = (renderer, texture, srcrect, dstrect) =>
	SDL_RenderCopyEx(renderer, texture, srcrect, dstrect, 0, null, SDL_FLIP_NONE);

/** SDL_RenderCopyEx — rotation other than 0 is refused (GemRB always passes 0.0). */
export function SDL_RenderCopyEx(renderer, texture, srcrect, dstrect, angle, _center, flip) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	if (!texture) return SDL_SetError("Invalid texture");
	if (texture.renderer !== renderer)
		return SDL_SetError("Texture was not created with this renderer");
	if (angle) return SDL_Unsupported("SDL_RenderCopyEx rotation");
	if (texture === renderer.target) return SDL_SetError("Texture is the current render target");
	// No temporaries per copy (PERF-1): the rects go through the renderer's scratch.
	const { src, dst, size, mod } = renderer.scratch;
	// the source is clamped to the texture (SDL_IntersectRect with the texture rect)
	if (srcrect) {
		const x2 = Math.min(texture.w, srcrect.x + srcrect.w);
		const y2 = Math.min(texture.h, srcrect.y + srcrect.h);
		src.x = Math.max(0, srcrect.x);
		src.y = Math.max(0, srcrect.y);
		src.w = Math.max(0, x2 - src.x);
		src.h = Math.max(0, y2 - src.y);
	} else {
		src.x = 0;
		src.y = 0;
		src.w = texture.w;
		src.h = texture.h;
	}
	if (src.w <= 0 || src.h <= 0) return 0;
	const d = dstrect ?? SDL_RenderGetViewport(renderer);
	if (d.w <= 0 || d.h <= 0) return 0;
	renderer.bind();
	const v = renderer.view;
	dst.x = v.viewport.x + d.x * v.scale.x; // renderer.px(d.x, d.y)
	dst.y = v.viewport.y + d.y * v.scale.y;
	dst.w = d.w * v.scale.x;
	dst.h = d.h * v.scale.y;
	size.w = texture.w;
	size.h = texture.h;
	mod.r = texture.r;
	mod.g = texture.g;
	mod.b = texture.b;
	mod.a = texture.a;
	renderer.backend.copy(
		texture.handle,
		size,
		src,
		dst,
		flip,
		mod,
		blendModeFactors(texture.blendMode),
		renderer.pixelClip(),
		texture.shade,
	);
	return 0;
}

/**
 * SDL_RenderGeometryRaw — untextured triangle lists only (GemRB passes texture = NULL,
 * SDL20Video.cpp:614–650). `xy` floats, `color` RGBA bytes or {r,g,b,a} per vertex.
 */
export function SDL_RenderGeometryRaw(
	renderer,
	texture,
	xy,
	xyStride,
	color,
	colorStride,
	_uv,
	_uvStride,
	numVertices,
	indices,
	numIndices,
	_sizeIndices,
) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	if (texture) return SDL_Unsupported("SDL_RenderGeometryRaw with a texture");
	// strides are in bytes, as in C: floats for xy, bytes for a packed RGBA colour array
	const xyStep = xyStride ? xyStride / 4 : 2;
	const packedColor = !(color?.length && typeof color[0] === "object");
	const colorStep = packedColor && colorStride ? colorStride : 4;
	if (!Number.isInteger(xyStep) || xyStep < 2 || colorStep < 4)
		return SDL_SetError(`SDL_RenderGeometryRaw: bad stride xy=${xyStride} color=${colorStride}`);
	const order = indices && numIndices ? indices : null;
	const count = order ? Math.min(numIndices, indices.length) : numVertices;
	// Grow-only scratch vertex arrays (ALC-2, audit-render-perf-2026-12-19): SDL copies the
	// vertices into its command queue (QueueCmdGeometry) and allocates nothing per call. The
	// backend reads `count` vertices before returning and keeps no reference.
	const g = renderer.scratch;
	if (g.geoPos.length < count * 2) {
		let cap = g.geoPos.length / 2 || 64;
		while (cap < count) cap *= 2;
		g.geoPos = new Float32Array(cap * 2);
		g.geoCol = new Uint8Array(cap * 4);
	}
	const pos = g.geoPos;
	const col = g.geoCol;
	const v = renderer.view;
	for (let i = 0; i < count; i++) {
		const k = order ? order[i] : i;
		pos[i * 2] = v.viewport.x + xy[k * xyStep] * v.scale.x;
		pos[i * 2 + 1] = v.viewport.y + xy[k * xyStep + 1] * v.scale.y;
		const o = i * 4;
		if (packedColor) {
			const ko = k * colorStep;
			col[o] = color[ko];
			col[o + 1] = color[ko + 1];
			col[o + 2] = color[ko + 2];
			col[o + 3] = color[ko + 3];
		} else {
			const c = color[k];
			col[o] = c.r;
			col[o + 1] = c.g;
			col[o + 2] = c.b;
			col[o + 3] = c.a;
		}
	}
	renderer.bind();
	renderer.backend.geometry(pos, col, count, drawFactors(renderer), renderer.pixelClip());
	return 0;
}

/**
 * SDL_RenderReadPixels — `rect` (target pixels, intersected with the viewport) into
 * `pixels` of `format` with `pitch`.
 */
export function SDL_RenderReadPixels(renderer, rect, format, pixels, pitch) {
	if (!renderer) return SDL_SetError("Invalid renderer");
	renderer.bind();
	const vp = renderer.view.viewport;
	let r = { x: Math.floor(vp.x), y: Math.floor(vp.y), w: Math.floor(vp.w), h: Math.floor(vp.h) };
	let skipX = 0;
	let skipY = 0;
	if (rect) {
		const want = { x: rect.x, y: rect.y, w: rect.w, h: rect.h }; // target pixels (SDL_render.c)
		const got = intersect(r, want);
		if (got.w <= 0 || got.h <= 0) return 0;
		skipX = got.x - want.x;
		skipY = got.y - want.y;
		r = got;
	}
	const rgba = renderer.backend.readPixels(r);
	const fmt = new SDL_PixelFormat(format);
	const view = new Uint8Array(
		pixels.buffer ?? pixels,
		(pixels.byteOffset ?? 0) + skipY * pitch + skipX * fmt.BytesPerPixel,
	);
	encodeFromRGBA(rgba, r.w, r.h, fmt, view, pitch);
	return 0;
}

/** SDL_RenderFlush — backends draw immediately; flushing their batch, if any. */
export function SDL_RenderFlush(renderer) {
	renderer?.backend.flush?.();
	return 0;
}

/** SDL_RenderPresent */
export function SDL_RenderPresent(renderer) {
	if (!renderer) return;
	renderer.backend.present();
	renderer.presented++;
}
