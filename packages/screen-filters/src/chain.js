// Lays a filter over a finished picture: a WebGL canvas on top of the source reads it as a texture and runs
// libretro-style shaders over it, one full-size draw for each step, from texture to texture. The source is never
// touched, and whoever draws it does not have to know.
// SPDX-License-Identifier: MIT

import { GATHER, LAY_DETAIL, SPREAD } from "./glsl/steps.glsl.js";
import { compilePass, drawPass, MORE_INPUTS, QUAD } from "./pass.js";

/** No filter: the plain picture shows. */
const NOTHING = { passes: [] };

/**
 * The size to draw at: that of the source where it is shown, in the display's own pixels, and never below its own.
 * A fixed multiple would leave the browser to shrink the result, which smears edges and turns the lines of
 * a tube screen into moiré.
 * @param {{w:number,h:number}} source @param {{w:number,h:number}|null} display
 */
export function outputSize(source, display) {
	const sw = Math.max(1, source.w | 0);
	const sh = Math.max(1, source.h | 0);
	if (!display || !(display.w > 0) || !(display.h > 0)) return { w: sw, h: sh };
	return { w: Math.max(sw, Math.round(display.w)), h: Math.max(sh, Math.round(display.h)) };
}

/** How large a source's picture is: a canvas, an image or a video. */
const pictureSize = (source) => ({
	w: source.videoWidth ?? source.naturalWidth ?? source.width,
	h: source.videoHeight ?? source.naturalHeight ?? source.height,
});

/**
 * Lays a filter over a picture that a page shows, and keeps it up to date.
 *
 * It draws on its own animation-frame tick, so the program that makes the picture need not know of it. A loop
 * may also call `render()` right after it has drawn: that picture is then not drawn again by the tick.
 *
 * A source with a WebGL context needs `preserveDrawingBuffer: true`, or there is nothing left to read.
 *
 * @param {object} options
 * @param {HTMLCanvasElement|HTMLImageElement|HTMLVideoElement} options.source stays as it is; the result lies over it, in the same parent
 * @param {import("./list.js").Filter} [options.filter] from `loadFilter`, the list, or made by hand; none shows the plain picture
 * @param {Record<string, number>} [options.params] settings of the shaders that differ from the filter's
 * @param {() => number} [options.density] pixels of the source for each of the original art's, each way (see `gamePixels`)
 * @param {(() => number)|null} [options.presented] how many pictures the source has shown: one that is
 *   filtered already is not drawn again. Without it every tick draws.
 * @param {string} [options.className] of the canvas laid over the source
 * @param {(message: string) => void} [options.log] is told why a filter does not work
 * @param {(callback: () => void) => number} [options.requestFrame]
 * @param {(id: number) => void} [options.cancelFrame]
 */
export function createFilterChain({
	source,
	filter = NOTHING,
	params = {},
	density = () => 1,
	presented = null,
	className = "screen-filter",
	log = console.error,
	requestFrame = globalThis.requestAnimationFrame?.bind(globalThis),
	cancelFrame = globalThis.cancelAnimationFrame?.bind(globalThis),
}) {
	const overlay = document.createElement("canvas");
	overlay.className = className;
	Object.assign(overlay.style, { position: "absolute", pointerEvents: "none" });
	source.parentElement?.appendChild(overlay);
	// WebGL2 only: every pass is compiled as GLSL ES 3.00 (libretro.js).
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
		const error = "screen-filters: no WebGL2 here, so the picture stays as it is";
		log(error);
		overlay.remove();
		const nothing = () => {};
		return {
			...{ render: nothing, setFilter: nothing, setParam: nothing, setEnabled: nothing },
			...{ dispose: nothing, params: [], names: [], canvas: null, error },
		};
	}

	const quadBuf = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
	gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);

	// The overlay lies exactly over the source. A page that centres the source moves it when its parent
	// changes size, while the source keeps its own; so the parent is watched too, or the filtered
	// picture would lie beside the plain one.
	let enabled = true;
	let lastRect = null;
	/** Displayed size in device pixels, or null before the first observation. */
	let displayPx = null;
	const syncOverlayRect = () => {
		const src = source.getBoundingClientRect();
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
			if (entry.target !== source) continue;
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
	const observeSource = () => {
		try {
			rectObserver.observe(source, { box: "device-pixel-content-box" });
		} catch (error) {
			// Engines without device-pixel-content-box fall back to CSS px × devicePixelRatio.
			log(
				`screen-filters: device-pixel-content-box unsupported (${error.message}); using CSS size`,
			);
			rectObserver.observe(source);
		}
	};
	observeSource();
	if (source.parentElement) rectObserver.observe(source.parentElement);
	syncOverlayRect();

	// One texture per intermediate pass (ping-pong); the last pass renders to the overlay.
	/** @type {Array<{ tex: WebGLTexture, fbo: WebGLFramebuffer, w: number, h: number }>} */
	const targets = [];
	const sourceTex = gl.createTexture();
	let sourceSize = { w: 0, h: 0 };

	/** @type {Record<string, number>} */
	let paramValues = {};
	/** @type {Array<NonNullable<ReturnType<typeof compilePass>>>} */
	let passes = [];
	/** What the chain in use wants, the two steps before it, and its last one with the detail; built when first needed. */
	let wants;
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
		if (list.length && !passes.length) log(lastError);
		syncVisibility();
	}

	// The overlay covers the plain picture only while it has a chain to draw: an empty
	// chain (every pass failed to compile) would leave a black canvas over it.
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
	const gathered = newTarget(); // the art's own pixels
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

	/** Upload the picture; reallocate only when its size changes. */
	function uploadSource({ w, h }) {
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, sourceTex);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		if (sourceSize.w !== w || sourceSize.h !== h) {
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
			sourceSize = { w, h };
		} else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	}

	// Set by an explicit render() and cleared by the next tick: a picture is not filtered twice.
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
		const { w: width, h: height } = pictureSize(source);
		if (!width || !height) return; // an image or a video that has not arrived yet
		// The filter enlarges the gathered art. Fine holds the full-resolution letters
		// for the last pass and does not set the minimum size of the result.
		const d = wants ? density() : 1;
		const [gather, spreading] = d > 1 ? aroundPasses() : [];
		const size = gather
			? { w: Math.round(width / d), h: Math.round(height / d) }
			: { w: width, h: height };
		const out = outputSize(size, displayPx);
		const now = presented && `${presented()} ${d} ${width}x${height} ${out.w}x${out.h} ${changes}`;
		if (now && now === shown) return;
		shown = now;
		if (overlay.width !== out.w || overlay.height !== out.h) {
			overlay.width = out.w;
			overlay.height = out.h;
		}
		frameCount++;
		uploadSource({ w: width, h: height });
		let tex = sourceTex;
		let input = { w: width, h: height };
		if (gather) {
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
			log("screen-filters: no animation-frame scheduler — only explicit render() calls draw");
			return;
		}
		tickId = requestFrame(tick);
	};
	const unschedule = () => {
		if (tickId !== null) cancelFrame?.(tickId);
		tickId = null;
	};

	/** Parameter values start over: one tuned for the filter before must not leak into another that shares its name. */
	function setFilter({ passes: list, params: defaults, gamePixels }, overrides = {}) {
		wants = gamePixels;
		buildPasses(list);
		paramValues = { ...defaults, ...overrides };
	}

	setFilter(filter, params);
	schedule();

	return {
		/** Filter the picture that was just drawn. */
		render() {
			draw();
			renderedSinceTick = true;
		},
		canvas: overlay,
		/** The steps in use. */
		get names() {
			return passes.map(({ name }) => name);
		},
		/** The settings that the first step's shader offers, with their limits. */
		get params() {
			return passes[0]?.params ?? [];
		},
		/** Why the filter, or a step of it, does not work; null when all is well. */
		get error() {
			return lastError;
		},
		setEnabled(on) {
			enabled = on;
			shown = "";
			// Never leave a stale post-processed frame covering the plain picture.
			syncVisibility();
			if (on) {
				syncOverlayRect();
				schedule();
			} else unschedule();
		},
		setFilter,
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
