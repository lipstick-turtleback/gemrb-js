// WebGL2 render backend for @grb/sdl — the GPU path, mirroring what SDL's GLES2
// renderer (SDL_render_gles2.c) does with the same state: RGBA8 non-premultiplied
// textures with NEAREST sampling (SDL_HINT_RENDER_SCALE_QUALITY "0"), one framebuffer
// object per SDL_TEXTUREACCESS_TARGET texture, vertex colour = draw colour or texture
// colour/alpha mod, blending through blendFuncSeparate/blendEquationSeparate with the
// decomposed SDL blend factors (so SDL_ComposeCustomBlendMode modes are exact), and the
// clip rect as the scissor box.
// Why not Pixi's renderer: Pixi's blend modes are a fixed named set, and GemRB's
// srcBlender/dstBlender/oneMinusDstBlender/stencilAlphaBlender (SDL20Video.cpp:40–58)
// are arbitrary factor pairs that only raw blendFuncSeparate expresses. An existing GL
// context (for example a Pixi renderer's `renderer.gl`) can be passed in as `gl`, but
// this backend then owns the GL state while it draws.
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

const VS = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
in vec4 a_color;
uniform vec2 u_size;
uniform float u_flipY;
out vec2 v_uv;
out vec4 v_color;
void main() {
	vec2 n = a_pos / u_size * 2.0 - 1.0;
	gl_Position = vec4(n.x, n.y * u_flipY, 0.0, 1.0);
	v_uv = a_uv;
	v_color = a_color;
}`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
in vec2 v_uv;
in vec4 v_color;
out vec4 o_color;
void main() {
	o_color = texture(u_tex, v_uv) * v_color;
}`;

/** SDL blend factor → GL enum (GLES2_GetBlendFunc). */
export function glBlendFactor(gl, f) {
	switch (f) {
		case SDL_BLENDFACTOR_ZERO:
			return gl.ZERO;
		case SDL_BLENDFACTOR_ONE:
			return gl.ONE;
		case SDL_BLENDFACTOR_SRC_COLOR:
			return gl.SRC_COLOR;
		case SDL_BLENDFACTOR_ONE_MINUS_SRC_COLOR:
			return gl.ONE_MINUS_SRC_COLOR;
		case SDL_BLENDFACTOR_SRC_ALPHA:
			return gl.SRC_ALPHA;
		case SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA:
			return gl.ONE_MINUS_SRC_ALPHA;
		case SDL_BLENDFACTOR_DST_COLOR:
			return gl.DST_COLOR;
		case SDL_BLENDFACTOR_ONE_MINUS_DST_COLOR:
			return gl.ONE_MINUS_DST_COLOR;
		case SDL_BLENDFACTOR_DST_ALPHA:
			return gl.DST_ALPHA;
		case SDL_BLENDFACTOR_ONE_MINUS_DST_ALPHA:
			return gl.ONE_MINUS_DST_ALPHA;
		default:
			return gl.ZERO;
	}
}

/** SDL blend operation → GL equation (GLES2_GetBlendEquation). */
export function glBlendEquation(gl, o) {
	switch (o) {
		case SDL_BLENDOPERATION_ADD:
			return gl.FUNC_ADD;
		case SDL_BLENDOPERATION_SUBTRACT:
			return gl.FUNC_SUBTRACT;
		case SDL_BLENDOPERATION_REV_SUBTRACT:
			return gl.FUNC_REVERSE_SUBTRACT;
		case SDL_BLENDOPERATION_MINIMUM:
			return gl.MIN;
		case SDL_BLENDOPERATION_MAXIMUM:
			return gl.MAX;
		default:
			return gl.FUNC_ADD;
	}
}

/**
 * Create the WebGL2 backend drawing to `canvas` (or an existing `gl`).
 * @param {{canvas?: HTMLCanvasElement|OffscreenCanvas, gl?: WebGL2RenderingContext,
 *   log?: (msg:string) => void}} opts
 */
export function createWebGLBackend(opts) {
	const canvas = opts.canvas ?? opts.gl?.canvas;
	const gl =
		opts.gl ??
		canvas.getContext("webgl2", {
			alpha: false, // an SDL window has no alpha channel
			antialias: false,
			depth: false,
			stencil: false,
			premultipliedAlpha: false,
			preserveDrawingBuffer: true, // SDL_RenderReadPixels after drawing (screenshots)
		});
	if (!gl) throw new Error("WebGL2 is unavailable");
	const log = opts.log ?? ((m) => console.error(m));

	const compile = (type, src) => {
		const s = gl.createShader(type);
		gl.shaderSource(s, src);
		gl.compileShader(s);
		if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
			throw new Error(gl.getShaderInfoLog(s) ?? "shader");
		return s;
	};
	const prog = gl.createProgram();
	gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
	gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
		throw new Error(gl.getProgramInfoLog(prog) ?? "link");
	const loc = {
		pos: gl.getAttribLocation(prog, "a_pos"),
		uv: gl.getAttribLocation(prog, "a_uv"),
		color: gl.getAttribLocation(prog, "a_color"),
		size: gl.getUniformLocation(prog, "u_size"),
		flipY: gl.getUniformLocation(prog, "u_flipY"),
		tex: gl.getUniformLocation(prog, "u_tex"),
	};
	const vao = gl.createVertexArray();
	const posBuf = gl.createBuffer();
	const uvBuf = gl.createBuffer();
	const colBuf = gl.createBuffer();
	gl.bindVertexArray(vao);
	const attrib = (buf, at, n, type, norm) => {
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.enableVertexAttribArray(at);
		gl.vertexAttribPointer(at, n, type, norm, 0, 0);
	};
	attrib(posBuf, loc.pos, 2, gl.FLOAT, false);
	attrib(uvBuf, loc.uv, 2, gl.FLOAT, false);
	attrib(colBuf, loc.color, 4, gl.UNSIGNED_BYTE, true);
	gl.bindVertexArray(null);
	const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);

	/** @type {{tex: WebGLTexture, fbo: WebGLFramebuffer|null, w:number, h:number}|null} */
	let target = null;
	const outputSize = () => ({ w: canvas.width, h: canvas.height });
	const targetSize = () => (target ? { w: target.w, h: target.h } : outputSize());

	const bindTarget = () => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null);
		const s = targetSize();
		gl.viewport(0, 0, s.w, s.h);
	};
	const scissor = (clip) => {
		const s = targetSize();
		gl.enable(gl.SCISSOR_TEST);
		const y = target ? clip.y : s.h - (clip.y + clip.h);
		gl.scissor(clip.x, y, Math.max(0, clip.w), Math.max(0, clip.h));
	};
	const blend = (bf) => {
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(
			glBlendFactor(gl, bf.srcColor),
			glBlendFactor(gl, bf.dstColor),
			glBlendFactor(gl, bf.srcAlpha),
			glBlendFactor(gl, bf.dstAlpha),
		);
		gl.blendEquationSeparate(glBlendEquation(gl, bf.colorOp), glBlendEquation(gl, bf.alphaOp));
	};
	// Render command queue — SDL_render.c queues every draw (QueueCmdFillRects/Copy/
	// Geometry) and the GLES2 renderer runs the whole queue on a flush
	// (GLES2_RunCommandQueue): ONE vertex-buffer upload, then a draw per command with
	// redundant state changes skipped. Consecutive commands with the same texture, blend
	// and clip are merged into one drawArrays — their triangles rasterize and blend in
	// submission order, so the pixels are identical. The queue flushes when SDL would:
	// target switch, texture update/destroy, readback, clear, present, SDL_RenderFlush.
	let qPos = new Float32Array(6 * 2 * 256);
	let qUV = new Float32Array(6 * 2 * 256);
	let qCol = new Uint8Array(6 * 4 * 256);
	let qVerts = 0;
	/** @type {{first:number, count:number, tex:WebGLTexture|null, bf:object, clip:object}[]} */
	const cmds = [];
	const reserve = (n) => {
		const need = qVerts + n;
		if (need * 2 <= qPos.length) return;
		let cap = qPos.length / 2;
		while (cap < need) cap *= 2;
		const grow = (old, per, Type) => {
			const a = new Type(cap * per);
			a.set(old.subarray(0, qVerts * per));
			return a;
		};
		qPos = grow(qPos, 2, Float32Array);
		qUV = grow(qUV, 2, Float32Array);
		qCol = grow(qCol, 4, Uint8Array);
	};
	const sameClip = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
	/** Open (or extend) the command for `n` vertices; returns the first vertex index. */
	const begin = (n, tex, bf, clip) => {
		reserve(n);
		const last = cmds[cmds.length - 1];
		if (last && last.tex === tex && last.bf === bf && sameClip(last.clip, clip)) {
			last.count += n;
		} else {
			cmds.push({ first: qVerts, count: n, tex, bf, clip: { ...clip } });
		}
		const first = qVerts;
		qVerts += n;
		return first;
	};
	const setColor = (first, n, c) => {
		for (let v = first; v < first + n; v++) {
			const o = v * 4;
			qCol[o] = c.r;
			qCol[o + 1] = c.g;
			qCol[o + 2] = c.b;
			qCol[o + 3] = c.a;
		}
	};
	const quadAt = (v, x0, y0, x1, y1, arr = qPos) => {
		const o = v * 2;
		arr[o] = x0;
		arr[o + 1] = y0;
		arr[o + 2] = x1;
		arr[o + 3] = y0;
		arr[o + 4] = x0;
		arr[o + 5] = y1;
		arr[o + 6] = x0;
		arr[o + 7] = y1;
		arr[o + 8] = x1;
		arr[o + 9] = y0;
		arr[o + 10] = x1;
		arr[o + 11] = y1;
	};
	const runQueue = () => {
		if (!cmds.length) return;
		bindTarget();
		gl.useProgram(prog);
		const s = targetSize();
		gl.uniform2f(loc.size, s.w, s.h);
		gl.uniform1f(loc.flipY, target ? 1 : -1);
		gl.uniform1i(loc.tex, 0);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
		gl.bufferData(gl.ARRAY_BUFFER, qPos.subarray(0, qVerts * 2), gl.STREAM_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
		gl.bufferData(gl.ARRAY_BUFFER, qUV.subarray(0, qVerts * 2), gl.STREAM_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
		gl.bufferData(gl.ARRAY_BUFFER, qCol.subarray(0, qVerts * 4), gl.STREAM_DRAW);
		let boundTex;
		let boundBf = null;
		let boundClip = null;
		for (const c of cmds) {
			// untextured draws sample a 1×1 white texture (texel × colour = colour). Always
			// binding unit 0 also keeps a render target's own texture off the sampler —
			// WebGL refuses draws into a framebuffer whose texture a sampler can read.
			const tex = c.tex ?? white;
			if (tex !== boundTex) {
				boundTex = tex;
				gl.bindTexture(gl.TEXTURE_2D, tex);
			}
			if (c.bf !== boundBf) {
				boundBf = c.bf;
				blend(c.bf);
			}
			if (!boundClip || !sameClip(boundClip, c.clip)) {
				boundClip = c.clip;
				scissor(c.clip);
			}
			gl.drawArrays(gl.TRIANGLES, c.first, c.count);
		}
		gl.bindVertexArray(null);
		cmds.length = 0;
		qVerts = 0;
	};
	const filterFor = (scaleMode) => (scaleMode ? gl.LINEAR : gl.NEAREST); // GLES2_SetTextureScaleMode
	const newTexture = (w, h, scaleMode = 0) => {
		const tex = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterFor(scaleMode));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterFor(scaleMode));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		return tex;
	};
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	const white = newTexture(1, 1);
	gl.texSubImage2D(
		gl.TEXTURE_2D,
		0,
		0,
		0,
		1,
		1,
		gl.RGBA,
		gl.UNSIGNED_BYTE,
		new Uint8Array([255, 255, 255, 255]),
	);
	gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
	gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	gl.pixelStorei(gl.PACK_ALIGNMENT, 1);

	return {
		name: "webgl2",
		maxTextureSize,
		gl,
		outputSize,
		createTexture(w, h, isTarget, scaleMode = 0) {
			const tex = newTexture(w, h, scaleMode);
			let fbo = null;
			if (isTarget) {
				fbo = gl.createFramebuffer();
				gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
				if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
					log(`webgl2: incomplete framebuffer for a ${w}x${h} target texture`);
				gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null);
			}
			return { tex, fbo, w, h };
		},
		setScaleMode(h, scaleMode) {
			runQueue(); // queued copies sampled with the old filter
			gl.bindTexture(gl.TEXTURE_2D, h.tex);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterFor(scaleMode));
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterFor(scaleMode));
		},
		destroyTexture(h) {
			runQueue(); // SDL_DestroyTexture flushes commands that sample it (FlushRenderCommandsIfTextureNeeded)
			if (target === h) target = null;
			gl.deleteTexture(h.tex);
			if (h.fbo) gl.deleteFramebuffer(h.fbo);
		},
		updateTexture(h, r, rgba) {
			runQueue(); // SDL_UpdateTexture: FlushRenderCommandsIfTextureNeeded
			gl.bindTexture(gl.TEXTURE_2D, h.tex);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
		},
		uploadImage(h, image) {
			runQueue();
			gl.bindTexture(gl.TEXTURE_2D, h.tex);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
		},
		setTarget(h) {
			if ((h ?? null) === target) return;
			runQueue(); // SDL_SetRenderTarget: FlushRenderCommands
			target = h ?? null;
		},
		clear(r, g, b, a) {
			runQueue();
			bindTarget();
			gl.disable(gl.SCISSOR_TEST);
			gl.clearColor(r / 255, g / 255, b / 255, a / 255);
			gl.clear(gl.COLOR_BUFFER_BIT);
		},
		fillRects(rects, color, bf, clip) {
			const n = rects.length / 4;
			if (!n) return;
			const first = begin(n * 6, null, bf, clip);
			for (let i = 0; i < n; i++) {
				const x = rects[i * 4];
				const y = rects[i * 4 + 1];
				quadAt(first + i * 6, x, y, x + rects[i * 4 + 2], y + rects[i * 4 + 3]);
			}
			qUV.fill(0, first * 2, (first + n * 6) * 2);
			setColor(first, n * 6, color);
		},
		copy(h, size, src, dst, flip, mod, bf, clip) {
			const first = begin(6, h.tex, bf, clip);
			quadAt(first, dst.x, dst.y, dst.x + dst.w, dst.y + dst.h);
			let u0 = src.x / size.w;
			let u1 = (src.x + src.w) / size.w;
			let v0 = src.y / size.h;
			let v1 = (src.y + src.h) / size.h;
			if (flip & 1) [u0, u1] = [u1, u0];
			if (flip & 2) [v0, v1] = [v1, v0];
			quadAt(first, u0, v0, u1, v1, qUV);
			setColor(first, 6, mod);
		},
		geometry(pos, col, count, bf, clip) {
			if (!count) return;
			const first = begin(count, null, bf, clip);
			qPos.set(pos.subarray(0, count * 2), first * 2);
			qUV.fill(0, first * 2, (first + count) * 2);
			qCol.set(col.subarray(0, count * 4), first * 4);
		},
		readPixels(r) {
			runQueue();
			bindTarget();
			const out = new Uint8Array(r.w * r.h * 4);
			if (target) {
				gl.readPixels(r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
				return out;
			}
			// the default framebuffer is bottom-up: read, then flip rows
			const s = outputSize();
			const raw = new Uint8Array(r.w * r.h * 4);
			gl.readPixels(r.x, s.h - (r.y + r.h), r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
			const row = r.w * 4;
			for (let y = 0; y < r.h; y++)
				out.set(raw.subarray((r.h - 1 - y) * row, (r.h - y) * row), y * row);
			return out;
		},
		flush() {
			runQueue();
			gl.flush();
		},
		present() {
			runQueue();
			// the browser composites the default framebuffer after this task
			gl.flush();
		},
		destroy() {
			runQueue();
			gl.deleteTexture(white);
			gl.deleteProgram(prog);
			gl.deleteBuffer(posBuf);
			gl.deleteBuffer(uvBuf);
			gl.deleteBuffer(colBuf);
			gl.deleteVertexArray(vao);
		},
	};
}
