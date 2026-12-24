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
uniform int u_style; // COPY_STYLE
in vec2 v_uv;
in vec4 v_color;
out vec4 o_color;

// How much of a texel is part of the shape. Shadows are half transparent and are not; the rim of an
// enlarged frame is covered in part.
float solid(vec4 c) { return smoothstep(0.55, 0.95, c.a); }

// The picture with a smooth rim. The share of the shape around a point, near texels counting most,
// is a half on its outline; following that half turns a staircase into a slope. The outline is about
// one screen pixel soft, whatever the size of a texel.
vec4 softened() {
	ivec2 size = textureSize(u_tex, 0);
	vec2 p = v_uv * vec2(size);
	ivec2 t = ivec2(floor(p));
	vec2 f = fract(p) - 0.5;
	float all = 0.0;
	vec2 lean = vec2(0.0); // towards the side where the shape is
	vec4 wide = vec4(0.0); // the shape's colours and share, a few texels around
	vec4 near = vec4(0.0); // and between the four closest texels
	vec4 under = vec4(0.0); // what is not the shape: the shadow, or nothing
	for (int y = -2; y <= 2; y++) {
		for (int x = -2; x <= 2; x++) {
			ivec2 q = t + ivec2(x, y);
			// A piece of a large creature goes on past its border, where the next one begins.
			if (u_style == 3) q = clamp(q, ivec2(0), size - 1);
			vec4 c = vec4(0.0);
			if (q.x >= 0 && q.y >= 0 && q.x < size.x && q.y < size.y) c = texelFetch(u_tex, q, 0);
			vec2 d = vec2(x, y) - f;
			float w = exp(-0.5 * dot(d, d));
			vec2 l = max(1.0 - abs(d), 0.0);
			all += w;
			float s = solid(c);
			if (s > 0.0) {
				wide += vec4(c.rgb, 1.0) * w * s;
				lean += d * w * s;
				near += vec4(c.rgb, 1.0) * l.x * l.y * s;
			} else under += vec4(c.rgb * c.a, c.a) * w;
		}
	}
	float share = wide.a / all;
	float ramp = clamp(0.36 * fwidth(p.x), 0.12, 0.3);
	float k = smoothstep(0.5 - ramp, 0.5 + ramp, share);
	// An edge has the shape on one side, and leans that much for its share. A spear or a chain has
	// nothing on both sides, leans less, and would fade away: it keeps the texels it has.
	float edge = 0.4 * pow(max(4.0 * share * (1.0 - share), 0.0001), 0.8);
	k = max(k, near.a * (1.0 - smoothstep(0.65, 0.85, length(lean) / all / edge)));
	if (all > wide.a) under /= all - wide.a;
	float a = k + under.a * (1.0 - k);
	if (a <= 0.0) return vec4(0.0);
	vec3 color = wide.a > 0.0 ? wide.rgb / wide.a : vec3(0.0);
	if (near.a > 0.0) color = mix(color, near.rgb / near.a, min(near.a * 2.0, 1.0));
	return vec4((color * k + under.rgb * (1.0 - k)) / a, a);
}

// Between texels, so that a slow fade has no steps when it is enlarged.
vec4 blended() {
	ivec2 size = textureSize(u_tex, 0);
	vec2 p = v_uv * vec2(size) - 0.5;
	vec2 f = fract(p);
	ivec2 a = clamp(ivec2(floor(p)), ivec2(0), size - 1);
	ivec2 b = min(a + 1, size - 1);
	return mix(
		mix(texelFetch(u_tex, a, 0), texelFetch(u_tex, ivec2(b.x, a.y), 0), f.x),
		mix(texelFetch(u_tex, ivec2(a.x, b.y), 0), texelFetch(u_tex, b, 0), f.x),
		f.y
	);
}

void main() {
	if (u_style == 1 || u_style == 3) o_color = softened() * v_color;
	else if (u_style == 2) o_color = blended() * v_color;
	else o_color = texture(u_tex, v_uv) * v_color;
}`;

/**
 * How a copy shows a picture: as it is, with a softened rim, without steps between its pixels, as a
 * piece of a larger one (a softened rim, but not where it touches the picture's border), or as it is
 * with the half clear rim it already has.
 */
export const COPY_STYLE = Object.freeze({ PLAIN: 0, SOFT: 1, SMOOTH: 2, PIECE: 3, RIM: 4 });

/** SDL_BLENDMODE_NONE's factors: the copy replaces what is there. */
const REPLACE = Object.freeze({
	srcColor: SDL_BLENDFACTOR_ONE,
	dstColor: SDL_BLENDFACTOR_ZERO,
	colorOp: SDL_BLENDOPERATION_ADD,
	srcAlpha: SDL_BLENDFACTOR_ONE,
	dstAlpha: SDL_BLENDFACTOR_ZERO,
	alphaOp: SDL_BLENDOPERATION_ADD,
});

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

/** Every pixel of a `w`×`h` picture as a `d`×`d` block. */
export function repeatPixels(rgba, w, h, d) {
	const src = new Uint32Array(rgba.slice().buffer);
	const out = new Uint32Array(w * d * h * d);
	for (let y = 0; y < h * d; y++) {
		const row = Math.floor(y / d) * w;
		for (let x = 0; x < w * d; x++) out[y * w * d + x] = src[row + Math.floor(x / d)];
	}
	return new Uint8Array(out.buffer);
}

/** The `w`×`h` picture whose pixels are the averages of `d`×`d` blocks. */
export function averagePixels(rgba, w, h, d) {
	if (d === 1) return rgba;
	const out = new Uint8Array(w * h * 4);
	const row = w * d * 4;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++)
			for (let c = 0; c < 4; c++) {
				let sum = 0;
				for (let v = 0; v < d; v++)
					for (let u = 0; u < d; u++) sum += rgba[(y * d + v) * row + (x * d + u) * 4 + c];
				out[(y * w + x) * 4 + c] = Math.round(sum / (d * d));
			}
	return out;
}

/**
 * Create the WebGL2 backend drawing to `canvas` (or an existing `gl`).
 * @param {{canvas?: HTMLCanvasElement|OffscreenCanvas, gl?: WebGL2RenderingContext,
 *   log?: (msg:string) => void, density?: number}} opts density: real pixels per window pixel, each
 *   way, as in SDL's high-DPI windows. Sizes and coordinates stay window pixels at every caller.
 *   `setDensity` changes it while running.
 */
export function createWebGLBackend(opts) {
	const canvas = opts.canvas ?? opts.gl?.canvas;
	let density = opts.density ?? 1;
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
		style: gl.getUniformLocation(prog, "u_style"),
	};
	const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
	gl.useProgram(prog);
	gl.uniform1i(loc.tex, 0); // the sampler always reads unit 0
	gl.useProgram(null);

	// Interleaved vertex layout, one buffer per flush as SDL's GLES2 renderer uploads it
	// (GLES2_RunCommandQueue): x, y, u, v as float32, then r, g, b, a as bytes. 20 bytes,
	// i.e. 5 float slots per vertex.
	const STRIDE = 20;
	const FPV = STRIDE / 4;
	// SDL rotates through 8 vertex buffers so a flush never writes into a buffer the GPU may
	// still read from the previous one (GLES2_RunCommandQueue `vboidx`, `data->vertex_buffers[8]`).
	const VBO_RING = 8;
	const ring = [];
	for (let i = 0; i < VBO_RING; i++) {
		const vbo = gl.createBuffer();
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.enableVertexAttribArray(loc.pos);
		gl.vertexAttribPointer(loc.pos, 2, gl.FLOAT, false, STRIDE, 0);
		gl.enableVertexAttribArray(loc.uv);
		gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, STRIDE, 8);
		gl.enableVertexAttribArray(loc.color);
		gl.vertexAttribPointer(loc.color, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
		ring.push({ vbo, vao, bytes: 0 });
	}
	gl.bindVertexArray(null);
	let ringIdx = 0;

	/** @type {{tex: WebGLTexture, fbo: WebGLFramebuffer|null, w:number, h:number}|null} */
	let target = null;
	const outputSize = () => ({ w: canvas.width / density, h: canvas.height / density });
	const targetW = () => (target ? target.w : canvas.width / density);
	const targetH = () => (target ? target.h : canvas.height / density);

	// GL state as last sent (SDL's GLES2 renderer keeps `data->drawstate` across commands
	// and flushes; PERF-4). Only this backend draws on its own context, so the cache stays
	// true between calls. A context handed in through `opts.gl` is shared with its owner,
	// so the cache is dropped at every entry point that touches GL.
	const shared = !!opts.gl;
	const st = {
		fbo: undefined,
		vw: -1,
		vh: -1,
		prog: undefined,
		vao: undefined,
		uw: -1,
		uh: -1,
		flip: 0,
		tex: undefined,
		blendOn: undefined,
		bf: undefined,
		scissorOn: undefined,
		sx: 0,
		sy: 0,
		sw: -1,
		sh: -1,
		active: false,
		style: undefined,
	};
	// setCopyStyle: what the next copies of loaded pictures use (never those of render targets)
	let copyStyle = COPY_STYLE.PLAIN;
	/** The part of a target that was just cleared to nothing, until something is drawn there. */
	const empty = { target: null, x: 0, y: 0, w: 0, h: 0 };
	const invalidate = () => {
		st.style = undefined;
		st.fbo = st.prog = st.vao = st.tex = st.blendOn = st.bf = st.scissorOn = undefined;
		st.vw = st.vh = st.uw = st.uh = st.sw = st.sh = -1;
		st.flip = 0;
		st.active = false;
	};
	const enter = () => {
		if (shared) invalidate();
		if (!st.active) {
			gl.activeTexture(gl.TEXTURE0);
			st.active = true;
		}
	};
	const bindTex = (tex) => {
		if (st.tex === tex) return;
		st.tex = tex;
		gl.bindTexture(gl.TEXTURE_2D, tex);
	};
	const bindTarget = () => {
		const fbo = target?.fbo ?? null;
		if (st.fbo !== fbo) {
			st.fbo = fbo;
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		}
		const w = targetW();
		const h = targetH();
		if (st.vw !== w || st.vh !== h) {
			st.vw = w;
			st.vh = h;
			gl.viewport(0, 0, w * density, h * density);
		}
	};
	const scissor = (clip) => {
		if (st.scissorOn !== true) {
			st.scissorOn = true;
			gl.enable(gl.SCISSOR_TEST);
		}
		const x = clip.x;
		const y = target ? clip.y : targetH() - (clip.y + clip.h);
		const w = Math.max(0, clip.w);
		const h = Math.max(0, clip.h);
		if (st.sx === x && st.sy === y && st.sw === w && st.sh === h) return;
		st.sx = x;
		st.sy = y;
		st.sw = w;
		st.sh = h;
		gl.scissor(x * density, y * density, w * density, h * density);
	};
	const blend = (bf) => {
		if (st.blendOn !== true) {
			st.blendOn = true;
			gl.enable(gl.BLEND);
		}
		if (st.bf === bf) return; // factor objects are cached per mode (blendModeFactors)
		st.bf = bf;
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
	let qBuf = new ArrayBuffer(6 * STRIDE * 256);
	let qF = new Float32Array(qBuf);
	let qB = new Uint8Array(qBuf);
	let qVerts = 0;
	// Command objects are pooled and reused flush after flush (PERF-2): opening a command
	// copies the clip into the pooled object instead of allocating one.
	/** @type {{first:number, count:number, tex:WebGLTexture|null, bf:object, style:number, clip:{x:number,y:number,w:number,h:number}}[]} */
	const cmdPool = [];
	let cmdCount = 0;
	const reserve = (n) => {
		const need = qVerts + n;
		if (need * STRIDE <= qBuf.byteLength) return;
		let cap = qBuf.byteLength / STRIDE;
		while (cap < need) cap *= 2;
		const next = new ArrayBuffer(cap * STRIDE);
		new Uint8Array(next).set(qB.subarray(0, qVerts * STRIDE));
		qBuf = next;
		qF = new Float32Array(qBuf);
		qB = new Uint8Array(qBuf);
	};
	const sameClip = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
	/** Open (or extend) the command for `n` vertices; returns the first vertex index. */
	const begin = (n, tex, bf, clip, style = COPY_STYLE.PLAIN) => {
		reserve(n);
		const last = cmdCount ? cmdPool[cmdCount - 1] : null;
		if (
			last &&
			last.tex === tex &&
			last.bf === bf &&
			last.style === style &&
			sameClip(last.clip, clip)
		) {
			last.count += n;
		} else {
			let c = cmdPool[cmdCount];
			if (!c) {
				c = {
					first: 0,
					count: 0,
					tex: null,
					bf: null,
					style: 0,
					clip: { x: 0, y: 0, w: 0, h: 0 },
				};
				cmdPool.push(c);
			}
			c.first = qVerts;
			c.count = n;
			c.tex = tex;
			c.bf = bf;
			c.style = style;
			c.clip.x = clip.x;
			c.clip.y = clip.y;
			c.clip.w = clip.w;
			c.clip.h = clip.h;
			cmdCount++;
		}
		const first = qVerts;
		qVerts += n;
		return first;
	};
	const setColor = (first, n, c) => {
		for (let v = first; v < first + n; v++) {
			const o = v * STRIDE + 16;
			qB[o] = c.r;
			qB[o + 1] = c.g;
			qB[o + 2] = c.b;
			qB[o + 3] = c.a;
		}
	};
	/** Two triangles' corners at float slot `slot` (0 = position, 2 = uv) of vertex `v`. */
	const quadAt = (v, x0, y0, x1, y1, slot) => {
		let o = v * FPV + slot;
		qF[o] = x0;
		qF[o + 1] = y0;
		o += FPV;
		qF[o] = x1;
		qF[o + 1] = y0;
		o += FPV;
		qF[o] = x0;
		qF[o + 1] = y1;
		o += FPV;
		qF[o] = x0;
		qF[o + 1] = y1;
		o += FPV;
		qF[o] = x1;
		qF[o + 1] = y0;
		o += FPV;
		qF[o] = x1;
		qF[o + 1] = y1;
	};
	const zeroUV = (first, n) => {
		for (let v = first; v < first + n; v++) {
			const o = v * FPV + 2;
			qF[o] = 0;
			qF[o + 1] = 0;
		}
	};
	const runQueue = () => {
		if (!cmdCount) return;
		enter();
		bindTarget();
		if (st.prog !== prog) {
			st.prog = prog;
			gl.useProgram(prog);
		}
		const w = targetW();
		const h = targetH();
		if (st.uw !== w || st.uh !== h) {
			st.uw = w;
			st.uh = h;
			gl.uniform2f(loc.size, w, h);
		}
		const flip = target ? 1 : -1;
		if (st.flip !== flip) {
			st.flip = flip;
			gl.uniform1f(loc.flipY, flip);
		}
		const slot = ring[ringIdx];
		ringIdx = (ringIdx + 1) % VBO_RING;
		st.vao = slot.vao;
		gl.bindVertexArray(slot.vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
		const bytes = qVerts * STRIDE;
		const data = qB.subarray(0, bytes);
		if (slot.bytes < bytes) {
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
			slot.bytes = bytes;
		} else gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
		for (let i = 0; i < cmdCount; i++) {
			const c = cmdPool[i];
			// untextured draws sample a 1×1 white texture (texel × colour = colour). Always
			// binding unit 0 also keeps a render target's own texture off the sampler —
			// WebGL refuses draws into a framebuffer whose texture a sampler can read. A
			// command never samples its own target (SDL refuses that copy), so the bind
			// below always moves the target's texture off unit 0 before the first draw.
			bindTex(c.tex ?? white);
			blend(c.bf);
			if (st.style !== c.style) {
				st.style = c.style;
				gl.uniform1i(loc.style, c.style);
			}
			scissor(c.clip);
			gl.drawArrays(gl.TRIANGLES, c.first, c.count);
		}
		gl.bindVertexArray(null);
		st.vao = null;
		for (let i = 0; i < cmdCount; i++) cmdPool[i].tex = null; // drop texture references
		cmdCount = 0;
		qVerts = 0;
	};
	const filterFor = (scaleMode) => (scaleMode ? gl.LINEAR : gl.NEAREST); // GLES2_SetTextureScaleMode
	const newTexture = (w, h, scaleMode = 0) => {
		const tex = gl.createTexture();
		bindTex(tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterFor(scaleMode));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterFor(scaleMode));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		return tex;
	};
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	enter();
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

	const proven = { w: 0, h: 0 }; // the largest render target the card has accepted
	/** How `h` is sampled from here on. */
	const setFilter = (h, scaleMode) => {
		if (filterFor(h.sampled) === filterFor(scaleMode)) return;
		runQueue(); // queued copies were meant with the old filter
		enter();
		h.sampled = scaleMode;
		bindTex(h.tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterFor(scaleMode));
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterFor(scaleMode));
	};
	const targets = new Set(); // the render targets there are: a new density makes them anew
	/** A `w`×`h` target's texture and framebuffer; the framebuffer stays bound. */
	const newTarget = (w, h, scaleMode) => {
		const tex = newTexture(w * density, h * density, scaleMode);
		const fbo = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
		// The answer waits for the graphics card, and walls ask for a new target every few
		// drawn pictures. All targets are alike but for their size, so only a larger one can fail.
		if (w * density > proven.w || h * density > proven.h) {
			if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
				log(`webgl2: incomplete framebuffer for a ${w}x${h} target texture`);
			else {
				proven.w = Math.max(proven.w, w * density);
				proven.h = Math.max(proven.h, h * density);
			}
		}
		return { tex, fbo };
	};
	/** Make `h` anew at the present density, with the picture it held. */
	const remakeTarget = (h) => {
		const { tex, fbo } = newTarget(h.w, h.h, h.scaleMode);
		const [from, to] = [h.density, density];
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, h.fbo);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
		const filter = to < from ? gl.LINEAR : gl.NEAREST;
		const [w0, h0, w1, h1] = [h.w * from, h.h * from, h.w * to, h.h * to];
		gl.blitFramebuffer(0, 0, w0, h0, 0, 0, w1, h1, gl.COLOR_BUFFER_BIT, filter);
		gl.deleteFramebuffer(h.fbo);
		gl.deleteTexture(h.tex);
		Object.assign(h, { tex, fbo, density: to, sampled: h.scaleMode });
	};
	return {
		get density() {
			return density;
		},
		name: "webgl2",
		maxTextureSize,
		gl,
		outputSize,
		createTexture(w, h, isTarget, scaleMode = 0) {
			enter();
			const own = { w, h, scaleMode, sampled: scaleMode };
			if (!isTarget) return { ...own, tex: newTexture(w, h, scaleMode), fbo: null, density: 1 };
			const made = { ...own, ...newTarget(w, h, scaleMode), density };
			targets.add(made);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null);
			st.fbo = target?.fbo ?? null;
			return made;
		},
		/** From now on `d` real pixels per window pixel. Targets keep their pictures; the window is drawn anew. */
		setDensity(d) {
			if (d === density) return;
			runQueue();
			enter();
			const { width, height } = canvas;
			const from = density;
			density = d;
			gl.disable(gl.SCISSOR_TEST); // it cuts what blitFramebuffer copies
			for (const h of targets) remakeTarget(h);
			canvas.width = (width / from) * d;
			canvas.height = (height / from) * d;
			invalidate();
		},
		/** COPY_STYLE for the copies that follow. */
		setCopyStyle(style) {
			copyStyle = style;
		},
		setScaleMode(h, scaleMode) {
			h.scaleMode = scaleMode;
			setFilter(h, scaleMode);
		},
		destroyTexture(h) {
			runQueue(); // SDL_DestroyTexture flushes commands that sample it (FlushRenderCommandsIfTextureNeeded)
			if (target === h) target = null;
			// a deleted name can be reissued by createTexture; never trust a cached binding to it
			if (st.tex === h.tex) st.tex = undefined;
			if (h.fbo && st.fbo === h.fbo) st.fbo = undefined;
			targets.delete(h);
			gl.deleteTexture(h.tex);
			if (h.fbo) gl.deleteFramebuffer(h.fbo);
		},
		updateTexture(h, r, rgba) {
			runQueue(); // SDL_UpdateTexture: FlushRenderCommandsIfTextureNeeded
			enter();
			bindTex(h.tex);
			const d = h.density;
			const pixels = d === 1 ? rgba : repeatPixels(rgba, r.w, r.h, d);
			const [x, y, w, height] = [r.x * d, r.y * d, r.w * d, r.h * d];
			gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
		},
		/** The whole texture from a denser picture of the same thing. */
		updateDense(h, d, rgba) {
			runQueue();
			enter();
			bindTex(h.tex);
			h.density = d;
			const [w, height] = [h.w * d, h.h * d];
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
		},
		/** SDL_SetWindowSize: `w`×`h` window pixels. */
		resize(w, h) {
			canvas.width = w * density;
			canvas.height = h * density;
		},
		uploadImage(h, image) {
			runQueue();
			enter();
			bindTex(h.tex);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
		},
		setTarget(h) {
			if ((h ?? null) === target) return;
			runQueue(); // SDL_SetRenderTarget: FlushRenderCommands
			target = h ?? null;
		},
		clear(r, g, b, a) {
			runQueue();
			enter();
			bindTarget();
			if (st.scissorOn !== false) {
				st.scissorOn = false;
				gl.disable(gl.SCISSOR_TEST);
			}
			gl.clearColor(r / 255, g / 255, b / 255, a / 255);
			gl.clear(gl.COLOR_BUFFER_BIT);
		},
		fillRects(rects, color, bf, clip) {
			const n = rects.length / 4;
			if (!n) return;
			const clears = n === 1 && !(color.r | color.g | color.b | color.a);
			empty.target = clears && bf.srcAlpha === SDL_BLENDFACTOR_ONE ? target : null;
			if (empty.target) [empty.x, empty.y, empty.w, empty.h] = rects;
			const first = begin(n * 6, null, bf, clip);
			for (let i = 0; i < n; i++) {
				const x = rects[i * 4];
				const y = rects[i * 4 + 1];
				quadAt(first + i * 6, x, y, x + rects[i * 4 + 2], y + rects[i * 4 + 3], 0);
			}
			zeroUV(first, n * 6);
			setColor(first, n * 6, color);
		},
		copy(h, size, src, dst, flip, mod, bf, clip) {
			// A picture drawn at its own size is copied as it is: smoothing would give each of its
			// pixels' real ones a part of the neighbours, and the world a blur (DENSEBLUR-1).
			const ownSize = src.w === dst.w && src.h === dst.h;
			setFilter(h, density > 1 && ownSize ? 0 : h.scaleMode);
			const style = h.fbo ? COPY_STYLE.PLAIN : copyStyle;
			// Blending onto nothing would multiply a half transparent rim by its own alpha, and
			// the caller's next blend would do it again: a dark line. There is nothing to blend.
			const onNothing =
				style !== COPY_STYLE.PLAIN &&
				empty.target !== null &&
				empty.target === target &&
				dst.x >= empty.x &&
				dst.y >= empty.y &&
				dst.x + dst.w <= empty.x + empty.w &&
				dst.y + dst.h <= empty.y + empty.h;
			empty.target = null;
			const first = begin(6, h.tex, onNothing ? REPLACE : bf, clip, style);
			quadAt(first, dst.x, dst.y, dst.x + dst.w, dst.y + dst.h, 0);
			let u0 = src.x / size.w;
			let u1 = (src.x + src.w) / size.w;
			let v0 = src.y / size.h;
			let v1 = (src.y + src.h) / size.h;
			if (flip & 1) {
				const t = u0;
				u0 = u1;
				u1 = t;
			}
			if (flip & 2) {
				const t = v0;
				v0 = v1;
				v1 = t;
			}
			quadAt(first, u0, v0, u1, v1, 2);
			setColor(first, 6, mod);
		},
		geometry(pos, col, count, bf, clip) {
			if (!count) return;
			empty.target = null;
			const first = begin(count, null, bf, clip);
			for (let i = 0; i < count; i++) {
				const v = first + i;
				const o = v * FPV;
				qF[o] = pos[i * 2];
				qF[o + 1] = pos[i * 2 + 1];
				qF[o + 2] = 0;
				qF[o + 3] = 0;
				const b = v * STRIDE + 16;
				qB[b] = col[i * 4];
				qB[b + 1] = col[i * 4 + 1];
				qB[b + 2] = col[i * 4 + 2];
				qB[b + 3] = col[i * 4 + 3];
			}
		},
		readPixels(r) {
			runQueue();
			enter();
			bindTarget();
			const [w, h] = [r.w * density, r.h * density];
			const [x, y] = [r.x * density, r.y * density];
			const out = new Uint8Array(w * h * 4);
			if (target) {
				gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
				return averagePixels(out, r.w, r.h, density);
			}
			// the default framebuffer is bottom-up: read, then flip rows
			const raw = new Uint8Array(w * h * 4);
			gl.readPixels(x, canvas.height - (y + h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
			const row = w * 4;
			for (let line = 0; line < h; line++)
				out.set(raw.subarray((h - 1 - line) * row, (h - line) * row), line * row);
			return averagePixels(out, r.w, r.h, density);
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
			for (const { vbo, vao } of ring) {
				gl.deleteBuffer(vbo);
				gl.deleteVertexArray(vao);
			}
		},
	};
}
