// PixiJS v8 render backend for @gemrb-js/sdl — the SDL renderer on Pixi's WebGL renderer.
//
// Pixi owns the GL context, the textures (BufferImageSource / ImageSource, NEAREST,
// non-premultiplied) and the render targets (RenderTexture). Every SDL draw becomes a
// Pixi Mesh with one shader that does exactly SDL's GLES2 fragment math
// (texel × vertex colour, non-premultiplied), queued in draw order per target and
// rendered with `renderer.render({ container, target, clear: false })` when SDL would
// flush: target switch, texture update/destroy, readback, clear, present.
//
// Exact SDL blending through Pixi: GlStateSystem.setBlendMode looks the mode name up
// in its open `blendModesMap` and applies the entry with blendFuncSeparate /
// blendEquationSeparate (pixi.js GlStateSystem.mjs:147–167). Each decomposed SDL blend
// mode — built-in or SDL_ComposeCustomBlendMode — is registered there as `sdl-<key>`
// with its own factors, so GemRB's custom blenders are reproduced exactly.
//
// The clip rect is a scissor done in the shader: each mesh carries the clip box in GL
// window coordinates and fragments outside it are discarded on gl_FragCoord — the
// same pixel set glScissor keeps, with the geometry untouched (Pixi draws a whole
// container per render call, so a per-draw glScissor is not available).
//
// Readback uses raw GL (gl.readPixels) on the bound target, then
// renderer.resetState() so Pixi's cached state stays valid.
// SPDX-License-Identifier: GPL-2.0-or-later

import { glBlendEquation, glBlendFactor, SHADE_GLSL } from "./webgl.js";

const VERTEX = `in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
out vec2 vUV;
out vec4 vColor;
void main() {
	mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((m * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vUV = aUV;
	vColor = aColor;
}`;

const FRAGMENT = `in vec2 vUV;
in vec4 vColor;
uniform sampler2D uTexture;
uniform vec4 uClip;
uniform int uShade;
out vec4 finalColor;
${SHADE_GLSL}
void main() {
	vec2 p = gl_FragCoord.xy;
	if (p.x < uClip.x || p.y < uClip.y || p.x >= uClip.z || p.y >= uClip.w) discard;
	finalColor = shaded(texture(uTexture, vUV), uShade) * vColor;
}`;

/**
 * Create the Pixi backend. `PIXI` is the pixi.js module (injected so @gemrb-js/sdl has no
 * hard dependency); the renderer is created here, so this is async.
 * @param {typeof import("pixi.js")} PIXI
 * @param {{ canvas: HTMLCanvasElement, width: number, height: number,
 *   log?: (m: string) => void }} opts
 */
export async function createPixiBackend(PIXI, opts) {
	const log = opts.log ?? ((m) => console.error(m));
	const renderer = await PIXI.autoDetectRenderer({
		canvas: opts.canvas,
		preference: "webgl",
		preferWebGLVersion: 2,
		width: opts.width,
		height: opts.height,
		resolution: 1,
		autoDensity: false,
		antialias: false,
		backgroundAlpha: 1,
		premultipliedAlpha: false,
		preserveDrawingBuffer: true,
		clearBeforeRender: false,
	});
	if (!renderer.gl) throw new Error("pixi: a WebGL renderer is required");
	const gl = renderer.gl;
	const glProgram = PIXI.GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: "sdl-copy" });
	const style = { scaleMode: "nearest", addressMode: "clamp-to-edge" };
	const white = new PIXI.BufferImageSource({
		resource: new Uint8Array([255, 255, 255, 255]),
		width: 1,
		height: 1,
		alphaMode: "no-premultiply-alpha",
		...style,
	});

	// SDL blend factors → a named Pixi blend mode (registered once per distinct mode)
	const blendNames = new Map();
	const blendName = (bf) => {
		const key = `${bf.srcColor},${bf.dstColor},${bf.colorOp},${bf.srcAlpha},${bf.dstAlpha},${bf.alphaOp}`;
		let name = blendNames.get(key);
		if (name) return name;
		name = `sdl-${key.replaceAll(",", "-")}`;
		renderer.state.blendModesMap[name] = [
			glBlendFactor(gl, bf.srcColor),
			glBlendFactor(gl, bf.dstColor),
			glBlendFactor(gl, bf.srcAlpha),
			glBlendFactor(gl, bf.dstAlpha),
			glBlendEquation(gl, bf.colorOp),
			glBlendEquation(gl, bf.alphaOp),
		];
		blendNames.set(key, name);
		return name;
	};

	let target = null; // handle | null (the screen)
	const queue = new PIXI.Container();
	const used = new Set(); // texture handles sampled by the queued meshes

	// Draw pool. Pixi objects are never created per SDL draw: a Mesh's destroy() frees
	// neither its Geometry (GL buffers + VAO) nor its Shader/UniformGroup, and the GL
	// uniform cache keys every UniformGroup uid forever — per-draw allocation leaked
	// GPU and heap memory every frame. Each pool slot owns growable vertex arrays,
	// one Geometry, one Shader and one clip UniformGroup, reused flush after flush.
	// Consecutive draws with the same texture, blend and clip append to one slot:
	// triangles of one draw call rasterize and blend in submission order, so the
	// merge is pixel-identical to separate draws (SDL's own GL batching does the same,
	// SDL_render.c render-command queue).
	let indices = new Uint32Array(0);
	const indexBuffer = new PIXI.Buffer({
		data: indices,
		usage: PIXI.BufferUsage.INDEX | PIXI.BufferUsage.COPY_DST,
	});
	const ensureIndices = (n) => {
		if (indices.length >= n) return;
		let cap = Math.max(1024, indices.length);
		while (cap < n) cap *= 2;
		indices = new Uint32Array(cap);
		for (let i = 0; i < cap; i++) indices[i] = i;
		indexBuffer.data = indices;
	};
	const pool = [];
	let poolUsed = 0;
	let current = null; // the slot the last push went to (merge candidate)
	const newSlot = () => {
		const cap = 64;
		const slot = {
			cap,
			count: 0,
			pos: new Float32Array(cap * 2),
			uv: new Float32Array(cap * 2),
			col: new Uint8Array(cap * 4),
			source: null,
			blend: "",
			clip: new Float32Array(4),
		};
		const usage = PIXI.BufferUsage.VERTEX | PIXI.BufferUsage.COPY_DST;
		slot.posBuf = new PIXI.Buffer({ data: slot.pos, usage });
		slot.uvBuf = new PIXI.Buffer({ data: slot.uv, usage });
		slot.colBuf = new PIXI.Buffer({ data: slot.col, usage });
		slot.geometry = new PIXI.Geometry({
			attributes: {
				aPosition: { buffer: slot.posBuf, format: "float32x2" },
				aUV: { buffer: slot.uvBuf, format: "float32x2" },
				aColor: { buffer: slot.colBuf, format: "unorm8x4" },
			},
			indexBuffer,
			topology: "triangle-list",
		});
		slot.clipUniforms = new PIXI.UniformGroup({
			uClip: { value: slot.clip, type: "vec4<f32>" },
			uShade: { value: 0, type: "i32" },
		});
		slot.shader = new PIXI.Shader({
			glProgram,
			resources: { uTexture: white, uSampler: white.style, clipUniforms: slot.clipUniforms },
		});
		slot.mesh = new PIXI.Mesh({ geometry: slot.geometry, shader: slot.shader });
		return slot;
	};
	const grow = (slot, need) => {
		if (need <= slot.cap) return;
		let cap = slot.cap;
		while (cap < need) cap *= 2;
		const pos = new Float32Array(cap * 2);
		const uv = new Float32Array(cap * 2);
		const col = new Uint8Array(cap * 4);
		pos.set(slot.pos.subarray(0, slot.count * 2));
		uv.set(slot.uv.subarray(0, slot.count * 2));
		col.set(slot.col.subarray(0, slot.count * 4));
		Object.assign(slot, { cap, pos, uv, col });
	};

	const flush = () => {
		if (!poolUsed) return;
		for (let i = 0; i < poolUsed; i++) {
			const s = pool[i];
			s.posBuf.data = s.pos;
			s.uvBuf.data = s.uv;
			s.colBuf.data = s.col;
			s.geometry.indexCount = s.count;
			s.clipUniforms.update();
			queue.addChild(s.mesh);
		}
		renderer.render({ container: queue, target: target?.rt, clear: false });
		queue.removeChildren();
		for (let i = 0; i < poolUsed; i++) {
			// drop the texture reference so a pooled slot never pins a destroyed source
			const sh = pool[i].shader;
			sh.resources.uTexture = white;
			sh.resources.uSampler = white.style;
			pool[i].source = null;
		}
		poolUsed = 0;
		current = null;
		used.clear();
	};
	const flushIfUsed = (h) => {
		if (used.has(h)) flush();
	};

	/** Queue triangles (pos x,y; uv; rgba bytes per vertex) under `clip`. */
	const push = (pos, uv, col, count, h, bf, clip, shade = 0) => {
		if (!count) return;
		const source = h ? h.source : white;
		const blend = blendName(bf);
		const cb = clipBox(clip);
		// GL window coordinates: render textures are top-down here, the screen bottom-up
		const y0 = target ? cb.y0 : renderer.height - cb.y1;
		const y1 = target ? cb.y1 : renderer.height - cb.y0;
		let slot = current;
		if (
			!slot ||
			slot.source !== source ||
			slot.blend !== blend ||
			slot.clipUniforms.uniforms.uShade !== shade ||
			slot.clip[0] !== cb.x0 ||
			slot.clip[1] !== y0 ||
			slot.clip[2] !== cb.x1 ||
			slot.clip[3] !== y1
		) {
			if (poolUsed === pool.length) pool.push(newSlot());
			slot = pool[poolUsed++];
			slot.count = 0;
			slot.source = source;
			slot.blend = blend;
			slot.clipUniforms.uniforms.uShade = shade;
			slot.clip[0] = cb.x0;
			slot.clip[1] = y0;
			slot.clip[2] = cb.x1;
			slot.clip[3] = y1;
			slot.shader.resources.uTexture = source;
			slot.shader.resources.uSampler = source.style;
			slot.mesh.blendMode = blend;
			current = slot;
		}
		const at = slot.count;
		grow(slot, at + count);
		ensureIndices(at + count);
		slot.pos.set(pos.subarray(0, count * 2), at * 2);
		if (uv) slot.uv.set(uv.subarray(0, count * 2), at * 2);
		else slot.uv.fill(0, at * 2, (at + count) * 2);
		slot.col.set(col.subarray(0, count * 4), at * 4);
		slot.count = at + count;
		if (h) used.add(h);
	};

	const clipBox = (clip) => {
		const s = target ? { w: target.w, h: target.h } : { w: renderer.width, h: renderer.height };
		return {
			x0: Math.max(0, clip.x),
			y0: Math.max(0, clip.y),
			x1: Math.min(s.w, clip.x + clip.w),
			y1: Math.min(s.h, clip.y + clip.h),
		};
	};
	const quad = (arr, i, x0, y0, x1, y1) =>
		arr.set([x0, y0, x1, y0, x0, y1, x0, y1, x1, y0, x1, y1], i * 12);

	const scaleName = (scaleMode) => (scaleMode ? "linear" : "nearest"); // SDL_ScaleMode
	const newSource = (w, h, data, scaleMode = 0) =>
		new PIXI.BufferImageSource({
			resource: data,
			width: w,
			height: h,
			alphaMode: "no-premultiply-alpha",
			...style,
			scaleMode: scaleName(scaleMode),
		});

	return {
		name: "pixi-webgl2",
		renderer,
		gl,
		maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
		outputSize: () => ({ w: renderer.width, h: renderer.height }),
		resize(w, h) {
			flush();
			renderer.resize(w, h);
		},
		createTexture(w, h, isTarget, scaleMode = 0) {
			if (isTarget) {
				const rt = PIXI.RenderTexture.create({
					width: w,
					height: h,
					...style,
					scaleMode: scaleName(scaleMode),
					alphaMode: "no-premultiply-alpha",
				});
				return { rt, source: rt.source, w, h, data: null };
			}
			const data = new Uint8Array(w * h * 4);
			return { rt: null, source: newSource(w, h, data, scaleMode), w, h, data };
		},
		setScaleMode(h, scaleMode) {
			flush();
			h.source.style.scaleMode = scaleName(scaleMode);
		},
		destroyTexture(h) {
			flushIfUsed(h);
			if (target === h) {
				flush();
				target = null;
			}
			if (h.rt) h.rt.destroy(true);
			else h.source.destroy();
		},
		updateTexture(h, r, rgba) {
			flushIfUsed(h);
			if (!h.data) {
				log("pixi: SDL_UpdateTexture on a render-target texture is not supported");
				return;
			}
			for (let y = 0; y < r.h; y++) {
				const ty = r.y + y;
				if (ty < 0 || ty >= h.h) continue;
				const x0 = Math.max(0, r.x);
				const x1 = Math.min(h.w, r.x + r.w);
				if (x1 <= x0) continue;
				h.data.set(
					rgba.subarray((y * r.w + (x0 - r.x)) * 4, (y * r.w + (x1 - r.x)) * 4),
					(ty * h.w + x0) * 4,
				);
			}
			h.source.update();
		},
		uploadImage(h, image) {
			flushIfUsed(h);
			h.source.destroy();
			h.source = new PIXI.ImageSource({
				resource: image,
				alphaMode: "no-premultiply-alpha",
				...style,
			});
			h.data = null;
		},
		setTarget(h) {
			if ((h ?? null) === target) return;
			flush();
			target = h ?? null;
		},
		clear(r, g, b, a) {
			flush();
			renderer.render({
				container: queue, // empty after flush — only the clear runs
				target: target?.rt,
				clear: true,
				clearColor: [r / 255, g / 255, b / 255, a / 255],
			});
		},
		fillRects(rects, color, bf, clip) {
			const n = rects.length / 4;
			const pos = new Float32Array(n * 12);
			for (let i = 0; i < n; i++) {
				const x = rects[i * 4];
				const y = rects[i * 4 + 1];
				quad(pos, i, x, y, x + rects[i * 4 + 2], y + rects[i * 4 + 3]);
			}
			const col = new Uint8Array(n * 24);
			for (let v = 0; v < n * 6; v++) col.set([color.r, color.g, color.b, color.a], v * 4);
			push(pos, null, col, n * 6, null, bf, clip);
		},
		copy(h, size, src, dst, flip, mod, bf, clip, shade) {
			const pos = new Float32Array(12);
			quad(pos, 0, dst.x, dst.y, dst.x + dst.w, dst.y + dst.h);
			let u0 = src.x / size.w;
			let u1 = (src.x + src.w) / size.w;
			let v0 = src.y / size.h;
			let v1 = (src.y + src.h) / size.h;
			if (flip & 1) [u0, u1] = [u1, u0];
			if (flip & 2) [v0, v1] = [v1, v0];
			const uv = new Float32Array([u0, v0, u1, v0, u0, v1, u0, v1, u1, v0, u1, v1]);
			const col = new Uint8Array(24);
			for (let i = 0; i < 6; i++) col.set([mod.r, mod.g, mod.b, mod.a], i * 4);
			push(pos, uv, col, 6, h, bf, clip, shade);
		},
		geometry(pos, col, count, bf, clip) {
			push(pos, null, col, count, null, bf, clip);
		},
		readPixels(r) {
			flush();
			const out = new Uint8Array(r.w * r.h * 4);
			if (target) {
				renderer.renderTarget.bind(target.rt, false);
				gl.readPixels(r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
			} else {
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
				const raw = new Uint8Array(r.w * r.h * 4);
				gl.readPixels(r.x, renderer.height - (r.y + r.h), r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
				const row = r.w * 4;
				for (let y = 0; y < r.h; y++)
					out.set(raw.subarray((r.h - 1 - y) * row, (r.h - y) * row), y * row);
			}
			renderer.resetState();
			return out;
		},
		flush,
		present() {
			flush();
		},
		destroy() {
			flush();
			for (const slot of pool) {
				slot.mesh.destroy();
				slot.geometry.destroy();
				slot.shader.destroy();
				for (const b of [slot.posBuf, slot.uvBuf, slot.colBuf]) b.destroy();
			}
			indexBuffer.destroy();
			white.destroy();
			renderer.destroy();
		},
	};
}
