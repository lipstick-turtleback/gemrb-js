// Host-side GLSL post-processing over the rendered game canvas: a WebGL overlay canvas
// stacked on top of #view samples the game canvas as a texture each frame and runs a
// chain of libretro-style shaders (one fullscreen pass per shader, ping-pong FBOs).
// The source canvas may be a 2D canvas (?video=canvas) or the SDL WebGL2 driver's
// canvas — that context is created with preserveDrawingBuffer: true
// (packages/sdl/src/render/webgl.js), so texImage2D can read the presented frame.
// Host-only: the engine never sees this; it post-processes the host's presented frame.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseLibretroShader } from "./shader-lib.js";

const IDENTITY_MVP = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// The shader passes always render at a fixed integer multiple of the game frame
// (xBR's native XBR_SCALE is 3.0); the overlay element is then CSS-scaled to the
// game canvas's displayed size. This keeps the shader effective at every engine
// zoom level — the engine magnifies the world inside the frame, and the post pass
// always works on the raw frame with full upscale headroom before display scaling.
const POST_SCALE = 3;

// Interleaved fullscreen quad: VertexCoord.xy (clip space), Color.rgba, TexCoord.xy.
// One triangle strip; TexCoord (0,0) is the bottom-left of the sampled image (the
// source canvas is uploaded with UNPACK_FLIP_Y_WEBGL so both canvas and FBO textures
// share GL orientation).
const QUAD = new Float32Array([
	-1,
	-1,
	0,
	1,
	1,
	1,
	1,
	1,
	0,
	0, //
	1,
	-1,
	0,
	1,
	1,
	1,
	1,
	1,
	1,
	0, //
	-1,
	1,
	0,
	1,
	1,
	1,
	1,
	1,
	0,
	1, //
	1,
	1,
	0,
	1,
	1,
	1,
	1,
	1,
	1,
	1,
]);

/** @param {WebGLRenderingContext} gl @param {number} type @param {string} src @param {string} name */
function compileShader(gl, type, src, name, log) {
	const sh = gl.createShader(type);
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		const info = gl.getShaderInfoLog(sh);
		log(`shader "${name}" compile failed: ${info}`);
		gl.deleteShader(sh);
		return null;
	}
	return sh;
}

/**
 * Compile+link one libretro shader pass and collect its active attribute/uniform
 * locations (sampler name is `decal` in classic glsl-shaders, `Texture` in some others).
 */
function compilePass(gl, source, name, paramValues, log) {
	const parsed = parseLibretroShader(source);
	const vs = compileShader(gl, gl.VERTEX_SHADER, parsed.vertexSource, `${name}#vertex`, log);
	const fs = compileShader(gl, gl.FRAGMENT_SHADER, parsed.fragmentSource, `${name}#fragment`, log);
	if (!vs || !fs) return null;
	const program = gl.createProgram();
	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		log(`shader "${name}" link failed: ${gl.getProgramInfoLog(program)}`);
		return null;
	}
	gl.deleteShader(vs);
	gl.deleteShader(fs);
	const attribs = {};
	// libretro convention is VertexCoord/Color/TexCoord; some shaders (FSR) use COLOR.
	for (const [key, ...names] of [
		["VertexCoord", "VertexCoord"],
		["Color", "Color", "COLOR"],
		["TexCoord", "TexCoord"],
	]) {
		for (const n of names) {
			const loc = gl.getAttribLocation(program, n);
			if (loc >= 0) {
				attribs[key] = loc;
				break;
			}
		}
	}
	const uniforms = {};
	const wanted = [
		"decal",
		"Texture",
		"MVPMatrix",
		"OutputSize",
		"TextureSize",
		"InputSize",
		"FrameCount",
		"FrameDirection",
		...parsed.params.map((p) => p.name),
	];
	for (const u of wanted) {
		const loc = gl.getUniformLocation(program, u);
		if (loc) uniforms[u] = loc;
	}
	if (!uniforms.decal && !uniforms.Texture)
		log(`shader "${name}" has no decal/Texture sampler — pass will render black`);
	return { name, program, attribs, uniforms, params: parsed.params, paramValues };
}

/**
 * Create the post-processing chain over `sourceCanvas`.
 *
 * @param {object} opts
 * @param {HTMLCanvasElement} opts.sourceCanvas the 2D game canvas to post-process
 * @param {Array<{ name: string, source: string }>} opts.shaders shader passes in order
 * @param {Record<string, number>} [opts.paramOverrides] `#pragma parameter` overrides
 * @param {(msg: string) => void} [opts.log] error/info sink (rule 12: never silent)
 * @returns {{ render: () => void, setShader: (shaders: Array<{name:string, source:string}>) => void,
 *   setParam: (name: string, value: number) => void, params: Array<object>, names: string[],
 *   canvas: HTMLCanvasElement | null, error: string | null }}
 */
export function createShaderPost({
	sourceCanvas,
	shaders,
	paramOverrides = {},
	log = console.error,
}) {
	const overlay = document.createElement("canvas");
	overlay.className = "shader-post";
	sourceCanvas.parentElement?.appendChild(overlay);
	// WebGL2 first (libretro shaders are desktop GLSL, compiled as #version 300 es —
	// ES 1.00 lacks mat4x3/texture()); fall back to WebGL1 for ES 1.00-style sources.
	const gl =
		overlay.getContext("webgl2", {
			alpha: false,
			antialias: false,
			depth: false,
			stencil: false,
			preserveDrawingBuffer: false,
			powerPreference: "high-performance",
		}) ??
		overlay.getContext("webgl", {
			alpha: false,
			antialias: false,
			depth: false,
			stencil: false,
			preserveDrawingBuffer: false,
			powerPreference: "high-performance",
		});
	if (!gl) {
		const msg = "shader-post: WebGL context unavailable — post-processing disabled";
		log(msg);
		return {
			render() {},
			setShader() {},
			setParam() {},
			params: [],
			names: [],
			canvas: null,
			error: msg,
		};
	}

	const quadBuf = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
	gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);

	// Overlay placement: mirror the game canvas's displayed rect, but only when it
	// actually changes (ResizeObserver) — not with per-frame layout reads.
	let enabled = true;
	let lastRect = null;
	const syncOverlayRect = () => {
		const src = sourceCanvas.getBoundingClientRect();
		const parent = overlay.offsetParent?.getBoundingClientRect();
		if (!parent) return;
		const rect = {
			left: src.left - parent.left,
			top: src.top - parent.top,
			width: src.width,
			height: src.height,
		};
		if (
			lastRect &&
			lastRect.left === rect.left &&
			lastRect.top === rect.top &&
			lastRect.width === rect.width &&
			lastRect.height === rect.height
		)
			return;
		lastRect = rect;
		overlay.style.left = `${rect.left}px`;
		overlay.style.top = `${rect.top}px`;
		overlay.style.width = `${rect.width}px`;
		overlay.style.height = `${rect.height}px`;
	};
	const rectObserver = new ResizeObserver(syncOverlayRect);
	rectObserver.observe(sourceCanvas);
	syncOverlayRect();

	// One texture per intermediate pass (ping-pong); the last pass renders to the overlay.
	/** @type {Array<{ tex: WebGLTexture, fbo: WebGLFramebuffer, w: number, h: number }>} */
	const targets = [];
	const sourceTex = gl.createTexture();

	const paramValues = {};
	/** @type {Array<ReturnType<typeof compilePass>>} */
	let passes = [];
	let frameCount = 0;
	let lastError = null;

	function buildPasses(list) {
		for (const p of passes) gl.deleteProgram(p.program);
		passes = [];
		lastError = null;
		for (const s of list) {
			const pass = compilePass(gl, s.source, s.name, paramValues, log);
			if (pass) passes.push(pass);
			else lastError = `shader "${s.name}" failed to compile — dropped from chain`;
		}
		if (!passes.length) {
			lastError = lastError ?? "shader-post: no usable passes";
			log(lastError);
		}
	}

	function ensureTargets(w, h) {
		while (targets.length < Math.max(0, passes.length - 1)) {
			const tex = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			const fbo = gl.createFramebuffer();
			targets.push({ tex, fbo, w: 0, h: 0 });
		}
		for (const t of targets) {
			if (t.w === w && t.h === h) continue;
			gl.bindTexture(gl.TEXTURE_2D, t.tex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
			t.w = w;
			t.h = h;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	function setPassUniforms(pass, inputW, inputH, outputW, outputH) {
		const u = pass.uniforms;
		if (u.MVPMatrix) gl.uniformMatrix4fv(u.MVPMatrix, false, IDENTITY_MVP);
		if (u.OutputSize) gl.uniform2f(u.OutputSize, outputW, outputH);
		// TextureSize/InputSize describe the texture this pass samples: the original
		// game frame for pass 0, the previous pass's output for later chain passes
		// (RCAS after FSR-EASU must use its own input's texel size).
		if (u.TextureSize) gl.uniform2f(u.TextureSize, inputW, inputH);
		if (u.InputSize) gl.uniform2f(u.InputSize, inputW, inputH);
		if (u.FrameCount) gl.uniform1i(u.FrameCount, frameCount);
		if (u.FrameDirection) gl.uniform1i(u.FrameDirection, 1);
		for (const p of pass.params) {
			const loc = u[p.name];
			if (loc) gl.uniform1f(loc, paramValues[p.name] ?? p.def);
		}
	}

	function render() {
		if (!enabled || !passes.length || !gl) return;
		// The overlay rect is kept in sync by the ResizeObserver above.
		const outW = Math.max(1, sourceCanvas.width * POST_SCALE);
		const outH = Math.max(1, sourceCanvas.height * POST_SCALE);
		if (overlay.width !== outW || overlay.height !== outH) {
			overlay.width = outW;
			overlay.height = outH;
		}
		ensureTargets(outW, outH);
		frameCount++;
		// Upload the freshly drawn 2D game frame.
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, sourceTex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		let inputTex = sourceTex;
		let inputW = sourceCanvas.width;
		let inputH = sourceCanvas.height;
		passes.forEach((pass, i) => {
			const isLast = i === passes.length - 1;
			const target = isLast ? null : targets[i];
			gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
			gl.viewport(0, 0, outW, outH);
			gl.useProgram(pass.program);
			gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
			const stride = 40;
			if (pass.attribs.VertexCoord !== undefined) {
				gl.enableVertexAttribArray(pass.attribs.VertexCoord);
				gl.vertexAttribPointer(pass.attribs.VertexCoord, 4, gl.FLOAT, false, stride, 0);
			}
			if (pass.attribs.Color !== undefined) {
				gl.enableVertexAttribArray(pass.attribs.Color);
				gl.vertexAttribPointer(pass.attribs.Color, 4, gl.FLOAT, false, stride, 16);
			}
			if (pass.attribs.TexCoord !== undefined) {
				gl.enableVertexAttribArray(pass.attribs.TexCoord);
				gl.vertexAttribPointer(pass.attribs.TexCoord, 2, gl.FLOAT, false, stride, 32);
			}
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, inputTex);
			const sampler = pass.uniforms.decal ?? pass.uniforms.Texture;
			if (sampler) gl.uniform1i(sampler, 0);
			setPassUniforms(pass, inputW, inputH, outW, outH);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			if (!isLast) {
				inputTex = target.tex;
				inputW = outW;
				inputH = outH;
			}
		});
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	buildPasses(shaders);
	for (const [k, v] of Object.entries(paramOverrides)) paramValues[k] = v;

	return {
		render,
		canvas: overlay,
		names: passes.map((p) => p.name),
		params: passes[0]?.params ?? [],
		error: lastError,
		setEnabled(on) {
			enabled = on;
			// Never leave a stale post-processed frame covering the raw canvas.
			overlay.style.display = on ? "" : "none";
		},
		setShader(list) {
			buildPasses(list);
			this.names = passes.map((p) => p.name);
			this.params = passes[0]?.params ?? [];
			// `error` was bound once at creation, so a later selection whose pass fails
			// to compile kept reporting the first selection's status (found-issues HOST-3).
			this.error = lastError;
		},
		setParam(name, value) {
			paramValues[name] = value;
		},
		dispose() {
			rectObserver.disconnect();
			overlay.remove();
		},
	};
}
