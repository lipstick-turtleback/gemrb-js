// Host-side GLSL post-processing over the rendered game canvas: a WebGL overlay canvas
// stacked on top of #view samples the game canvas as a texture each frame and runs a
// chain of libretro-style shaders (one fullscreen pass per shader, ping-pong FBOs).
// The source canvas may be a 2D canvas (?video=canvas) or the SDL WebGL2 driver's
// canvas — that context is created with preserveDrawingBuffer: true
// (packages/sdl/src/render/webgl.js), so texImage2D can read the presented frame.
// Host-only: the engine never sees this; it post-processes the host's presented frame.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseLibretroShader } from "./shader-lib.js";
import { GATHER, LAY_DETAIL, SPREAD } from "./shaders/game-pixels.glsl.js";

const IDENTITY_MVP = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// Output resolution: the last pass renders at the overlay's *displayed* size in device
// pixels (ResizeObserver device-pixel-content-box, else CSS size × devicePixelRatio),
// never below the game frame. The old fixed 3× frame (3072×2304 for GUIW10's 1024×768)
// cost ~7 Mpx per pass and left the browser to shrink it with bilinear filtering,
// which smeared upscaler edges and turned CRT scanlines into moiré. libretro presets
// call this `scale_type = viewport`.
/** @param {{w:number,h:number}} source @param {{w:number,h:number}|null} display */
export function postOutputSize(source, display) {
	const sw = Math.max(1, source.w | 0);
	const sh = Math.max(1, source.h | 0);
	if (!display || !(display.w > 0) || !(display.h > 0)) return { w: sw, h: sh };
	return { w: Math.max(sw, Math.round(display.w)), h: Math.max(sh, Math.round(display.h)) };
}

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

/** @param {WebGL2RenderingContext} gl @param {number} type @param {string} src @param {string} name */
export function compileShader(gl, type, src, name, log) {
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

/** Sampler names the vendored libretro shaders read their input from. */
const SAMPLER_NAMES = ["decal", "Texture", "s_p"];
/** What some steps read besides, by texture unit: LAY_DETAIL the first two, DOUBLE what the chain began with. */
const MORE_INPUTS = { Fine: 1, Spread: 2, First: 3 };

/**
 * Compile+link one libretro shader pass and collect its active attribute/uniform
 * locations (the input sampler is `decal` in classic glsl-shaders, `Texture` in the
 * newer ones, `s_p` in Hyllian's).
 */
function compilePass(gl, spec, log) {
	const { source, name, after } = spec;
	const parsed = parseLibretroShader(source, after);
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
		...SAMPLER_NAMES,
		...Object.keys(MORE_INPUTS),
		"MVPMatrix",
		"OutputSize",
		"ShownSize",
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
	const sampler = SAMPLER_NAMES.map((n) => uniforms[n]).find(Boolean) ?? null;
	if (!sampler)
		log(`shader "${name}" has no ${SAMPLER_NAMES.join("/")} sampler — pass will render black`);
	// libretro presets' `filter_linearN`: how this pass samples its input texture.
	const filter = spec.filter === "linear" ? gl.LINEAR : gl.NEAREST;
	// libretro presets' `scale_typeN` + `scale_xN`/`scale_yN`: "source" renders at the
	// input's size (a sharpen before the upscale), {x, y} at a multiple of it per axis
	// (NNEDI3 doubles one axis per pass), the default "viewport" at the overlay's size.
	const scale =
		spec.scale === "source"
			? { x: 1, y: 1 }
			: spec.scale && typeof spec.scale === "object"
				? { x: spec.scale.x, y: spec.scale.y }
				: "viewport";
	const { float = false } = spec;
	return { name, program, attribs, uniforms, sampler, filter, scale, float, params: parsed.params };
}

/**
 * Draw one pass over the whole target: QUAD is the bound array buffer, `input` the bound texture's size.
 * @param {Record<string, number>} values parameters that differ from the shader's own
 */
function drawPass(gl, pass, input, output, values, frameCount = 1) {
	gl.viewport(0, 0, output.w, output.h);
	gl.useProgram(pass.program);
	const stride = 40;
	for (const [name, size, offset] of [
		["VertexCoord", 4, 0],
		["Color", 4, 16],
		["TexCoord", 2, 32],
	]) {
		const at = pass.attribs[name];
		if (at === undefined) continue;
		gl.enableVertexAttribArray(at);
		gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
	}
	// Per-pass input filter (libretro `filter_linearN`): sharp-bilinear and FSR
	// depend on hardware bilinear taps; the edge/CRT shaders filter themselves.
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pass.filter);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, pass.filter);
	if (pass.sampler) gl.uniform1i(pass.sampler, 0);
	const u = pass.uniforms;
	for (const [name, unit] of Object.entries(MORE_INPUTS)) if (u[name]) gl.uniform1i(u[name], unit);
	if (u.MVPMatrix) gl.uniformMatrix4fv(u.MVPMatrix, false, IDENTITY_MVP);
	for (const size of [u.OutputSize, u.ShownSize]) if (size) gl.uniform2f(size, output.w, output.h);
	// TextureSize/InputSize describe the texture this pass samples: the original
	// game frame for pass 0, the previous pass's output for later chain passes
	// (RCAS after FSR-EASU must use its own input's texel size).
	if (u.TextureSize) gl.uniform2f(u.TextureSize, input.w, input.h);
	if (u.InputSize) gl.uniform2f(u.InputSize, input.w, input.h);
	if (u.FrameCount) gl.uniform1i(u.FrameCount, frameCount);
	if (u.FrameDirection) gl.uniform1i(u.FrameDirection, 1);
	for (const p of pass.params) {
		const loc = u[p.name];
		if (loc) gl.uniform1f(loc, values[p.name] ?? p.def);
	}
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

/**
 * Create the post-processing chain over `sourceCanvas`.
 *
 * The chain draws on its own animation-frame tick, so every host loop (start menu,
 * character generation, loading screens, the world) is post-processed without that
 * loop knowing about it. A loop may also call `render()` right after it presents; that
 * frame is then not drawn again by the tick (no double work, no one-frame lag).
 *
 * @param {object} opts
 * @param {HTMLCanvasElement} opts.sourceCanvas the presented game canvas to post-process
 * @param {Array<{ name: string, source: string, filter?: "linear" | "nearest",
 *   scale?: "source" | "viewport" | { x: number | "viewport", y: number } }>} opts.shaders
 *   shader passes in order
 * @param {"detail" | "only"} [opts.gamePixels] see ShaderEntry (shaders/index.js)
 * @param {() => number} [opts.density] pixels of the source for each of the game's, each way
 * @param {(() => number)|null} [opts.presented] how many pictures the source has shown: one that the
 *   overlay already has is not drawn again. Without it every tick draws.
 * @param {Record<string, number>} [opts.paramOverrides] `#pragma parameter` overrides
 * @param {(msg: string) => void} [opts.log] error/info sink (rule 12: never silent)
 * @param {(cb: () => void) => number} [opts.requestFrame] frame scheduler (tests)
 * @param {(id: number) => void} [opts.cancelFrame]
 */
export function createShaderPost({
	sourceCanvas,
	shaders,
	gamePixels = undefined,
	density = () => 1,
	presented = null,
	paramOverrides = {},
	log = console.error,
	requestFrame = globalThis.requestAnimationFrame?.bind(globalThis),
	cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis),
}) {
	const overlay = document.createElement("canvas");
	overlay.className = "shader-post";
	sourceCanvas.parentElement?.appendChild(overlay);
	// WebGL2 only: every pass is compiled as GLSL ES 3.00 (shader-lib.js).
	const attrs = {
		alpha: false,
		antialias: false,
		depth: false,
		stencil: false,
		preserveDrawingBuffer: false,
		powerPreference: "high-performance",
	};
	const gl = overlay.getContext("webgl2", attrs);
	if (!gl) {
		const msg = "shader-post: WebGL2 context unavailable — post-processing disabled";
		log(msg);
		overlay.remove();
		return {
			render() {},
			setShader() {},
			setParam() {},
			setEnabled() {},
			dispose() {},
			params: [],
			names: [],
			canvas: null,
			error: msg,
		};
	}

	const quadBuf = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
	gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);

	// Overlay placement mirrors the game canvas's displayed rect. The host letterboxes
	// the canvas by flex-centring it in the stage, so a stage resize along the axis that
	// does not limit the scale MOVES the canvas without resizing it. Observing only the
	// canvas missed that move and left the shaded picture beside the raw one; the stage
	// (the overlay's containing block) is observed too.
	let enabled = true;
	let lastRect = null;
	/** Displayed size in device pixels, or null before the first observation. */
	let displayPx = null;
	const syncOverlayRect = () => {
		const src = sourceCanvas.getBoundingClientRect();
		const parentEl = overlay.offsetParent;
		const parent = parentEl?.getBoundingClientRect();
		if (!parent) return;
		const rect = {
			left: src.left - parent.left - (parentEl.clientLeft ?? 0),
			top: src.top - parent.top - (parentEl.clientTop ?? 0),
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
	const dpr = () => globalThis.devicePixelRatio || 1;
	const rectObserver = new ResizeObserver((entries) => {
		for (const entry of entries) {
			if (entry.target !== sourceCanvas) continue;
			const dp = entry.devicePixelContentBoxSize?.[0];
			displayPx = dp
				? { w: dp.inlineSize, h: dp.blockSize }
				: {
						w: (entry.contentRect?.width ?? 0) * dpr(),
						h: (entry.contentRect?.height ?? 0) * dpr(),
					};
		}
		syncOverlayRect();
	});
	const observeCanvas = () => {
		try {
			rectObserver.observe(sourceCanvas, { box: "device-pixel-content-box" });
		} catch (error) {
			// Engines without device-pixel-content-box fall back to CSS px × devicePixelRatio.
			log(`shader-post: device-pixel-content-box unsupported (${error.message}); using CSS size`);
			rectObserver.observe(sourceCanvas);
		}
	};
	observeCanvas();
	if (sourceCanvas.parentElement) rectObserver.observe(sourceCanvas.parentElement);
	syncOverlayRect();

	// One texture per intermediate pass (ping-pong); the last pass renders to the overlay.
	/** @type {Array<{ tex: WebGLTexture, fbo: WebGLFramebuffer, w: number, h: number }>} */
	const targets = [];
	const sourceTex = gl.createTexture();
	let sourceSize = { w: 0, h: 0 };

	/** @type {Record<string, number>} */
	let paramValues = { ...paramOverrides };
	/** @type {Array<NonNullable<ReturnType<typeof compilePass>>>} */
	let passes = [];
	/** What the chain in use wants, the two steps before it, and its last one with the detail; built when first needed. */
	let wants = gamePixels;
	let around = null;
	let specs = []; // of the passes
	const aroundPasses = () => {
		around ??= [
			{ name: "gather", source: GATHER },
			{ name: "spread", source: SPREAD },
		].map((spec) => compilePass(gl, spec, log));
		return around;
	};
	let laid; // null when it does not compile, which is said once
	const laidPass = () => {
		if (laid === undefined) laid = compilePass(gl, { ...specs.at(-1), after: LAY_DETAIL }, log);
		return laid;
	};
	let shown = ""; // the picture, size and settings the overlay shows
	let changes = 0; // of the settings
	let frameCount = 0;
	let lastError = null;

	function buildPasses(list) {
		changes++;
		for (const p of laid ? [...passes, laid] : passes) gl.deleteProgram(p.program);
		passes = [];
		specs = [];
		laid = undefined;
		lastError = null;
		for (const s of list) {
			// a network's values are below zero and above one
			if (s.float && !gl.getExtension("EXT_color_buffer_float")) {
				passes = [];
				lastError = `shader "${s.name}" needs float render targets, which this browser lacks`;
				break;
			}
			const pass = compilePass(gl, s, log);
			if (pass) {
				passes.push(pass);
				specs.push(s);
			} else lastError = `shader "${s.name}" failed to compile — dropped from chain`;
		}
		if (!passes.length) {
			lastError = lastError ?? "shader-post: no usable passes";
			log(lastError);
		}
		syncVisibility();
	}

	// The overlay covers the raw canvas only while it has a chain to draw: an empty
	// chain (every pass failed to compile) used to leave a black canvas over the game.
	function syncVisibility() {
		overlay.style.display = enabled && passes.length ? "" : "none";
	}

	const newTarget = () => {
		const tex = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return { tex, fbo: gl.createFramebuffer(), w: 0, h: 0 };
	};
	const sizeTarget = (t, w, h, float = false) => {
		if (t.w === w && t.h === h && t.float === float) return;
		gl.bindTexture(gl.TEXTURE_2D, t.tex);
		if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
		else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
		Object.assign(t, { w, h, float });
	};
	const gathered = newTarget(); // the game's own pixels
	const spread = newTarget(); // where detail goes over the chain's result

	/**
	 * Size the intermediate targets: target i holds pass i's output, sized per that
	 * pass's scale (libretro `scale_typeN`): a source scale multiplies its input's size
	 * per axis, "viewport" renders at the overlay's output size. The last pass always
	 * draws the overlay.
	 * @returns {Array<{ w: number, h: number }>} each pass's output size
	 */
	function ensureTargets(srcW, srcH, outW, outH) {
		while (targets.length < Math.max(0, passes.length - 1)) targets.push(newTarget());
		const sizes = [];
		let w = srcW;
		let h = srcH;
		passes.forEach((pass, i) => {
			const isLast = i === passes.length - 1;
			if (isLast || pass.scale === "viewport") {
				w = outW;
				h = outH;
			} else {
				w = pass.scale.x === "viewport" ? outW : Math.max(1, Math.round(w * pass.scale.x));
				h = Math.max(1, Math.round(h * pass.scale.y));
			}
			sizes.push({ w, h });
			if (!isLast) sizeTarget(targets[i], w, h, pass.float);
		});
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return sizes;
	}

	/** Upload the presented game frame; reallocate only when its size changes. */
	function uploadSource() {
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, sourceTex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		const w = sourceCanvas.width;
		const h = sourceCanvas.height;
		if (sourceSize.w !== w || sourceSize.h !== h) {
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
			sourceSize = { w, h };
		} else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}

	// Set by an explicit render() and cleared by the next tick: a frame the host loop
	// already post-processed right after presenting is not drawn a second time.
	let renderedSinceTick = false;

	/** One pass from `tex` (`input` in size) to `target`, or to the overlay for null. */
	const run = (pass, tex, input, target, output) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
		gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		drawPass(gl, pass, input, output, paramValues, frameCount);
	};
	const smooth = (unit, tex) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	};

	function draw() {
		if (!enabled || !passes.length) return;
		const { width, height } = sourceCanvas;
		const out = postOutputSize({ w: width, h: height }, displayPx);
		const now = presented && `${presented()} ${width}x${height} ${out.w}x${out.h} ${changes}`;
		if (now && now === shown) return;
		shown = now;
		if (overlay.width !== out.w || overlay.height !== out.h) {
			overlay.width = out.w;
			overlay.height = out.h;
		}
		frameCount++;
		uploadSource();
		let tex = sourceTex;
		let input = { w: width, h: height };
		const d = wants ? density() : 1;
		const [gather, spreading] = d > 1 ? aroundPasses() : [];
		if (gather) {
			const size = { w: Math.round(width / d), h: Math.round(height / d) };
			sizeTarget(gathered, size.w, size.h);
			run(gather, tex, input, gathered, size);
			tex = gathered.tex;
			input = size;
		}
		const lay = gather && spreading && wants === "detail" ? laidPass() : null;
		if (lay) {
			sizeTarget(spread, input.w, input.h);
			run(spreading, tex, input, spread, input);
		}
		const sizes = ensureTargets(input.w, input.h, out.w, out.h);
		if (passes.some((pass) => pass.uniforms.First)) smooth(MORE_INPUTS.First, tex);
		passes.forEach((pass, i) => {
			const target = i < passes.length - 1 ? targets[i] : null;
			if (lay && !target) {
				smooth(MORE_INPUTS.Fine, sourceTex);
				smooth(MORE_INPUTS.Spread, spread.tex);
			}
			run(target ? pass : (lay ?? pass), tex, input, target, sizes[i]);
			tex = target?.tex;
			input = sizes[i];
		});
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	let tickId = null;
	const tick = () => {
		tickId = null;
		if (!enabled) return;
		if (!renderedSinceTick) draw();
		renderedSinceTick = false;
		schedule();
	};
	const schedule = () => {
		if (tickId !== null || !enabled) return;
		if (!requestFrame) {
			log("shader-post: no animation-frame scheduler — only explicit render() calls draw");
			return;
		}
		tickId = requestFrame(tick);
	};
	const unschedule = () => {
		if (tickId !== null) cancelFrame?.(tickId);
		tickId = null;
	};

	buildPasses(shaders);
	schedule();

	return {
		/** Post-process the frame just presented (call right after SwapBuffers). */
		render() {
			draw();
			renderedSinceTick = true;
		},
		canvas: overlay,
		names: passes.map((p) => p.name),
		params: passes[0]?.params ?? [],
		error: lastError,
		setEnabled(on) {
			enabled = on;
			shown = "";
			// Never leave a stale post-processed frame covering the raw canvas.
			syncVisibility();
			if (on) {
				syncOverlayRect();
				schedule();
			} else unschedule();
		},
		/**
		 * Swap the chain. Parameter values start over from `overrides`: a value tuned
		 * for the previous shader must not leak into a new one that shares its name
		 * (MASK_STRENGTH, GAMMA_OUTPUT…).
		 */
		setShader(list, overrides = {}, pixels = undefined) {
			wants = pixels;
			buildPasses(list);
			paramValues = { ...overrides };
			this.names = passes.map((p) => p.name);
			this.params = passes[0]?.params ?? [];
			// `error` was bound once at creation, so a later selection whose pass fails
			// to compile kept reporting the first selection's status (found-issues HOST-3).
			this.error = lastError;
		},
		setParam(name, value) {
			paramValues[name] = value;
			changes++;
		},
		dispose() {
			unschedule();
			rectObserver.disconnect();
			for (const p of [...passes, ...(around ?? []), laid]) if (p) gl.deleteProgram(p.program);
			overlay.remove();
		},
	};
}
