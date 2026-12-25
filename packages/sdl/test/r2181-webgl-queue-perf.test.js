// r2181 — PERF-1…4 (docs/engine/archive/audits/audit-render-perf-2026-12-19.md): the
// WebGL backend uploads ONE interleaved vertex buffer per flush through an 8-buffer ring
// (GLES2_RunCommandQueue's single upload, `vertex_buffers[8]`), skips GL state it already
// set (SDL's `data->drawstate`), and the proxy's copy path hands the backend reused
// scratch rects instead of ~8 temporaries per SDL_RenderCopy. The vertices that reach
// the buffer, and the state each draw runs under, must be what the old three-buffer
// path produced.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "../src/index.js";
import { createWebGLBackend } from "../src/render/webgl.js";

/** A recording stand-in for WebGL2RenderingContext: enums are stable numbers, objects are tagged. */
function fakeGL() {
	const calls = [];
	const enums = new Map();
	let nextObj = 1;
	const state = { reissue: null };
	const obj = (kind) => ({ kind, id: nextObj++ });
	const impl = {
		createShader: () => obj("shader"),
		createProgram: () => obj("program"),
		createBuffer: () => obj("buffer"),
		createVertexArray: () => obj("vao"),
		createTexture: () => {
			const t = state.reissue ?? obj("texture");
			state.reissue = null;
			return t;
		},
		createFramebuffer: () => obj("fbo"),
		getShaderParameter: () => true,
		getProgramParameter: () => true,
		getParameter: () => 4096,
		getAttribLocation: (_p, name) => ({ a_pos: 0, a_uv: 1, a_color: 2 })[name],
		getUniformLocation: (_p, name) => ({ name }),
		checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
		bufferData: (_t, data) => calls.push(["bufferData", data.slice()]),
		bufferSubData: (_t, _o, data) => calls.push(["bufferSubData", data.slice()]),
	};
	const gl = new Proxy(
		{},
		{
			set(_t, prop, value) {
				if (prop !== "reissue") return false;
				state.reissue = value;
				return true;
			},
			get(_t, prop) {
				if (prop === "calls") return calls;
				if (prop === "reissue") return state.reissue;
				if (typeof prop !== "string") return undefined;
				if (/^[A-Z0-9_]+$/.test(prop)) {
					if (!enums.has(prop)) enums.set(prop, 0x1000 + enums.size);
					return enums.get(prop);
				}
				if (impl[prop] && (prop === "bufferData" || prop === "bufferSubData")) return impl[prop];
				return (...args) => {
					calls.push([prop, ...args]);
					return impl[prop]?.(...args);
				};
			},
		},
	);
	return gl;
}

function setup() {
	const gl = fakeGL();
	const canvas = { width: 64, height: 48, getContext: () => gl };
	const logged = [];
	const SDL = createSDL({
		backend: () => createWebGLBackend({ canvas, log: (m) => logged.push(m) }),
		log: (m) => logged.push(m),
		now: () => 0,
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, 64, 48, 0);
	const r = SDL.SDL_CreateRenderer(win, -1, 0);
	assert.ok(r, "renderer");
	const tex = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ABGR8888,
		SDL.SDL_TEXTUREACCESS_STATIC,
		16,
		8,
	);
	gl.calls.length = 0;
	const named = (name) => gl.calls.filter((c) => c[0] === name);
	return { SDL, r, tex, gl, named, logged };
}

/** Decode the 20-byte interleaved vertices: [x, y, u, v, r, g, b, a]. */
const decode = (bytes) => {
	const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	const f = new Float32Array(buf);
	const b = new Uint8Array(buf);
	const out = [];
	for (let v = 0; v < bytes.byteLength / 20; v++)
		out.push([
			f[v * 5],
			f[v * 5 + 1],
			f[v * 5 + 2],
			f[v * 5 + 3],
			...b.subarray(v * 20 + 16, v * 20 + 20),
		]);
	return out;
};

test("r2181 PERF-3: one interleaved upload per flush carries position, uv and colour", () => {
	const { SDL, r, tex, named } = setup();
	SDL.SDL_SetTextureColorMod(tex, 10, 20, 30);
	SDL.SDL_SetTextureAlphaMod(tex, 40);
	SDL.SDL_RenderCopyEx(r, tex, { x: 4, y: 0, w: 8, h: 4 }, { x: 2, y: 3, w: 8, h: 4 }, 0, null, 1);
	SDL.SDL_SetRenderDrawColor(r, 1, 2, 3, 4);
	SDL.SDL_RenderFillRect(r, { x: 0, y: 0, w: 5, h: 6 });
	SDL.SDL_RenderPresent(r);
	const uploads = [...named("bufferData"), ...named("bufferSubData")];
	assert.equal(uploads.length, 1, "one vertex upload for the whole queue (was three)");
	const v = decode(uploads[0][1]);
	assert.equal(v.length, 12);
	// copy: dst quad, horizontally flipped uv (u 12/16 → 4/16), colour/alpha mod
	assert.deepEqual(v[0], [2, 3, 0.75, 0, 10, 20, 30, 40]);
	assert.deepEqual(v[5], [10, 7, 0.25, 0.5, 10, 20, 30, 40]);
	// fill: untextured (uv 0), draw colour
	assert.deepEqual(v[6], [0, 0, 0, 0, 1, 2, 3, 4]);
	assert.deepEqual(v[11], [5, 6, 0, 0, 1, 2, 3, 4]);
	assert.equal(named("drawArrays").length, 2, "texture change splits the draws");
});

test("r2181 PERF-4: a second flush with the same state re-sends no GL state", () => {
	const { SDL, r, tex, named, gl } = setup();
	const frame = () => {
		SDL.SDL_RenderCopy(r, tex, null, { x: 0, y: 0, w: 16, h: 8 });
		SDL.SDL_RenderFlush(r);
	};
	frame();
	const first = Object.fromEntries(
		["useProgram", "blendFuncSeparate", "scissor", "enable", "uniform2f", "bindTexture"].map(
			(n) => [n, named(n).length],
		),
	);
	assert.ok(first.useProgram >= 1 && first.blendFuncSeparate === 1 && first.scissor === 1);
	gl.calls.length = 0;
	frame();
	for (const n of [
		"useProgram",
		"blendFuncSeparate",
		"blendEquationSeparate",
		"scissor",
		"enable",
		"uniform2f",
		"uniform1f",
		"bindTexture",
		"viewport",
		"bindFramebuffer",
	])
		assert.equal(named(n).length, 0, `${n} not re-sent`);
	assert.equal(named("drawArrays").length, 1);
	// a changed clip and blend still reach GL
	gl.calls.length = 0;
	SDL.SDL_RenderSetClipRect(r, { x: 1, y: 1, w: 4, h: 4 });
	SDL.SDL_SetTextureBlendMode(tex, SDL.SDL_BLENDMODE_ADD);
	frame();
	assert.deepEqual(named("scissor")[0].slice(1), [1, 48 - 5, 4, 4], "bottom-up scissor");
	assert.equal(named("blendFuncSeparate").length, 1);
});

test("r2181 PERF-3: the vertex ring wraps after 8 flushes and reuses buffer storage", () => {
	const { SDL, r, tex, named } = setup();
	for (let i = 0; i < 9; i++) {
		SDL.SDL_RenderCopy(r, tex, null, { x: i, y: 0, w: 16, h: 8 });
		SDL.SDL_RenderFlush(r);
	}
	const vbos = named("bindBuffer").map((c) => c[2].id);
	assert.equal(new Set(vbos.slice(0, 8)).size, 8, "8 distinct buffers in rotation");
	assert.equal(vbos[8], vbos[0], "the ninth flush wraps to the first buffer");
	assert.equal(named("bufferData").length, 8, "each buffer is allocated once");
	assert.equal(named("bufferSubData").length, 1, "the wrapped flush updates in place");
	assert.equal(decode(named("bufferSubData")[0][1])[0][0], 8, "with this flush's vertices");
});

test("r2181 PERF-4: a deleted texture's cached binding is dropped (names can be reissued)", () => {
	const { SDL, r, tex, named, gl } = setup();
	SDL.SDL_RenderCopy(r, tex, null, null);
	SDL.SDL_RenderFlush(r); // the cache now holds tex as bound
	const name = tex.handle.tex;
	SDL.SDL_DestroyTexture(tex); // GL unbinds a deleted texture (binding reverts to 0)
	gl.reissue = name; // …and may hand the same name to the next createTexture
	gl.calls.length = 0;
	const t2 = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ABGR8888,
		SDL.SDL_TEXTUREACCESS_STATIC,
		4,
		4,
	);
	assert.equal(t2.handle.tex, name);
	const order = gl.calls.map((c) => c[0]);
	assert.ok(
		order.indexOf("bindTexture") >= 0 && order.indexOf("bindTexture") < order.indexOf("texImage2D"),
		"the reissued name is bound before its storage is allocated",
	);
});

test("r2181 PERF-4: a context shared through opts.gl gets its state re-sent every flush", () => {
	const gl = fakeGL();
	const backend = createWebGLBackend({ gl, log: () => {} });
	const h = backend.createTexture(4, 4, false, 0);
	const bf = { srcColor: 1, dstColor: 2, srcAlpha: 1, dstAlpha: 2, colorOp: 1, alphaOp: 1 };
	const clip = { x: 0, y: 0, w: 4, h: 4 };
	const draw = () => {
		backend.copy(
			h,
			{ w: 4, h: 4 },
			{ x: 0, y: 0, w: 4, h: 4 },
			{ x: 0, y: 0, w: 4, h: 4 },
			0,
			{ r: 255, g: 255, b: 255, a: 255 },
			bf,
			clip,
		);
		backend.flush();
	};
	draw();
	gl.calls.length = 0;
	draw();
	const count = (n) => gl.calls.filter((c) => c[0] === n).length;
	for (const n of ["useProgram", "blendFuncSeparate", "scissor", "bindTexture"])
		assert.equal(count(n), 1, `${n} re-sent on a shared context`);
});

test("r2181 PERF-1/2: SDL_RenderCopy hands the backend reused scratch rects, read before return", () => {
	const seen = [];
	const SDL = createSDL({
		backend: (win) => {
			return {
				name: "probe",
				maxTextureSize: 4096,
				outputSize: () => ({ w: win.w, h: win.h }),
				createTexture: (w, h) => ({ w, h }),
				destroyTexture() {},
				setTarget() {},
				copy: (_h, size, src, dst, _f, mod, _bf, clip) =>
					seen.push({
						refs: [size, src, dst, mod, clip],
						vals: JSON.stringify([size, src, dst, mod, clip]),
					}),
				present() {},
				flush() {},
			};
		},
		now: () => 0,
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, 32, 32, 0);
	const r = SDL.SDL_CreateRenderer(win, -1, 0);
	const tex = SDL.SDL_CreateTexture(
		r,
		SDL.SDL_PIXELFORMAT_ABGR8888,
		SDL.SDL_TEXTUREACCESS_STATIC,
		16,
		8,
	);
	SDL.SDL_RenderSetClipRect(r, { x: 2, y: 2, w: 20, h: 40 });
	SDL.SDL_RenderCopy(r, tex, { x: -2, y: 1, w: 30, h: 4 }, { x: 3, y: 4, w: 5, h: 6 });
	SDL.SDL_SetTextureAlphaMod(tex, 7);
	SDL.SDL_RenderCopy(r, tex, null, { x: 9, y: 9, w: 1, h: 1 });
	assert.equal(seen.length, 2);
	for (const [i, o] of seen[0].refs.entries())
		assert.equal(o, seen[1].refs[i], "same object reused");
	// values as the backend read them during each call (the clamps and clip are SDL's)
	assert.deepEqual(JSON.parse(seen[0].vals), [
		{ w: 16, h: 8 },
		{ x: 0, y: 1, w: 16, h: 4 },
		{ x: 3, y: 4, w: 5, h: 6 },
		{ r: 255, g: 255, b: 255, a: 255 },
		{ x: 2, y: 2, w: 20, h: 30 },
	]);
	assert.deepEqual(JSON.parse(seen[1].vals)[1], { x: 0, y: 0, w: 16, h: 8 });
	assert.equal(JSON.parse(seen[1].vals)[3].a, 7);
});

test("SHADEDRAW-1: a grey copy is a draw of its own, and the next one is in colour again", () => {
	const { SDL, r, tex, gl } = setup();
	const { NONE, GREY, SEPIA } = SDL.TEXTURE_SHADE;
	gl.calls.length = 0;
	for (const shade of [NONE, GREY, GREY, SEPIA, NONE]) {
		assert.equal(SDL.SDL_SetTextureShade(tex, shade), 0);
		SDL.SDL_RenderCopy(r, tex, null, { x: 0, y: 0, w: 16, h: 8 });
	}
	SDL.SDL_RenderFlush(r);
	const seen = gl.calls
		.filter(([name, loc]) => name === "drawArrays" || loc?.name === "u_shade")
		.map(([name, , , count], i, all) => (name === "drawArrays" ? count : ["shade", all[i][2]]));
	assert.deepEqual(seen, [["shade", 0], 6, ["shade", 1], 12, ["shade", 2], 6, ["shade", 0], 6]);
	assert.equal(SDL.SDL_SetTextureShade(tex, 3), -1);
	assert.equal(SDL.SDL_SetTextureShade(null, 1), -1);
});
