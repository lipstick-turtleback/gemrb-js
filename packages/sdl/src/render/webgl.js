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
	const draw = (pos, uv, col, count, tex, bf, clip) => {
		bindTarget();
		gl.useProgram(prog);
		const s = targetSize();
		gl.uniform2f(loc.size, s.w, s.h);
		gl.uniform1f(loc.flipY, target ? 1 : -1);
		// untextured draws sample a 1×1 white texture (texel × colour = colour). Always
		// binding unit 0 also keeps a render target's own texture off the sampler —
		// WebGL refuses draws into a framebuffer whose texture a sampler can read.
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex ?? white);
		gl.uniform1i(loc.tex, 0);
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
		gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STREAM_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
		gl.bufferData(gl.ARRAY_BUFFER, uv ?? new Float32Array(count * 2), gl.STREAM_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
		gl.bufferData(gl.ARRAY_BUFFER, col, gl.STREAM_DRAW);
		blend(bf);
		scissor(clip);
		gl.drawArrays(gl.TRIANGLES, 0, count);
		gl.bindVertexArray(null);
	};
	const quad = (pos, i, x0, y0, x1, y1) => {
		pos.set([x0, y0, x1, y0, x0, y1, x0, y1, x1, y0, x1, y1], i * 12);
	};
	const newTexture = (w, h) => {
		const tex = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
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
		createTexture(w, h, isTarget) {
			const tex = newTexture(w, h);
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
		destroyTexture(h) {
			if (target === h) target = null;
			gl.deleteTexture(h.tex);
			if (h.fbo) gl.deleteFramebuffer(h.fbo);
		},
		updateTexture(h, r, rgba) {
			gl.bindTexture(gl.TEXTURE_2D, h.tex);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
		},
		uploadImage(h, image) {
			gl.bindTexture(gl.TEXTURE_2D, h.tex);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
		},
		setTarget(h) {
			target = h ?? null;
		},
		clear(r, g, b, a) {
			bindTarget();
			gl.disable(gl.SCISSOR_TEST);
			gl.clearColor(r / 255, g / 255, b / 255, a / 255);
			gl.clear(gl.COLOR_BUFFER_BIT);
		},
		fillRects(rects, color, bf, clip) {
			const n = rects.length / 4;
			if (!n) return;
			const pos = new Float32Array(n * 12);
			const col = new Uint8Array(n * 24);
			for (let i = 0; i < n; i++) {
				const x = rects[i * 4];
				const y = rects[i * 4 + 1];
				quad(pos, i, x, y, x + rects[i * 4 + 2], y + rects[i * 4 + 3]);
			}
			for (let v = 0; v < n * 6; v++) col.set([color.r, color.g, color.b, color.a], v * 4);
			draw(pos, null, col, n * 6, null, bf, clip);
		},
		copy(h, size, src, dst, flip, mod, bf, clip) {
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
			for (let v = 0; v < 6; v++) col.set([mod.r, mod.g, mod.b, mod.a], v * 4);
			draw(pos, uv, col, 6, h.tex, bf, clip);
		},
		geometry(pos, col, count, bf, clip) {
			draw(pos, null, col, count, null, bf, clip);
		},
		readPixels(r) {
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
			gl.flush();
		},
		present() {
			// the browser composites the default framebuffer after this task
			gl.flush();
		},
		destroy() {
			gl.deleteTexture(white);
			gl.deleteProgram(prog);
			gl.deleteBuffer(posBuf);
			gl.deleteBuffer(uvBuf);
			gl.deleteBuffer(colBuf);
			gl.deleteVertexArray(vao);
		},
	};
}
