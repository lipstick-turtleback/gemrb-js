// Doubles window art with a small neural network on a canvas of its own, a step at a
// time, so that the game keeps its pace (owner request 2026-12-24;
// docs/engine/mechanics/presentation/rendering.md § Window art).
// SPDX-License-Identifier: GPL-2.0-or-later

import { LAYERS } from "./shaders/cnn-x2-ul.js";
import { isHard, smoothEdge } from "./smooth-edge.js";

/** How far a network looks to each side: a pixel for each layer, and one for the smooth ground. */
const REACH = LAYERS.length + 1;
/** Pixels the graphics card takes through one layer for one drawn picture: a whole window takes eight of them. */
const PIXELS_A_PICTURE = 350_000;

/**
 * A picture's colours on an opaque ground, those of its rim carried outwards as far as the network looks, so that the shader never mixes in the black behind clear pixels.
 */
export function spread(rgba, w, h, reach = REACH) {
	const out = new Uint8Array(w * h * 4);
	const ring = new Uint8Array(w * h); // 1 in the figure, then the round that filled the pixel
	for (let o = 0; o < ring.length; o++) {
		if (!rgba[o * 4 + 3]) continue;
		ring[o] = 1;
		for (let c = o * 4; c < o * 4 + 3; c++) out[c] = rgba[c];
	}
	for (let round = 1; round <= reach; round++)
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const o = y * w + x;
				if (ring[o]) continue;
				let r = 0;
				let g = 0;
				let b = 0;
				let n = 0;
				for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
					for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
						const q = yy * w + xx;
						if (!ring[q] || ring[q] > round) continue;
						r += out[q * 4];
						g += out[q * 4 + 1];
						b += out[q * 4 + 2];
						n++;
					}
				if (!n) continue;
				ring[o] = round + 1;
				out[o * 4] = r / n;
				out[o * 4 + 1] = g / n;
				out[o * 4 + 2] = b / n;
			}
	for (let i = 3; i < out.length; i += 4) out[i] = 255;
	return out;
}

const VERTEX = `#version 300 es
void main() {
	gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}
`;
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/**
 * What one layer reads. The first takes the picture's three colours, the others all values of the layer
 * before, both ways, at nine pixels; a last layer may read one pixel of several layers.
 * @param {number[][]} pictures the layer's numbers
 * @param {number} before pictures of the layer before it
 */
function readsOf(pictures, before) {
	const count = pictures[0].length - 4;
	if (count === 9 * 12) return { inputs: 1, around: 9, first: true };
	const matrices = count / 16;
	if (matrices === 9 * 2 * before) return { inputs: before, around: 9, first: false };
	return { inputs: matrices / 2, around: 1, first: false };
}

/** One layer as a shader. */
export function layerSource(pictures, before = 0) {
	const { inputs, around, first } = readsOf(pictures, before);
	const names = Array.from({ length: inputs }, (_, i) => i);
	const terms = first ? ["i0.rgb"] : [...names.map((n) => `p${n}`), ...names.map((n) => `m${n}`)];
	const size = first ? 12 : 16;
	const shape = first ? "mat3x4" : "mat4";
	const real = (v) => (v / 1e5).toFixed(5);
	const lines = names.map((n) => `uniform sampler2D T${n};`);
	lines.push(
		...pictures.map((_, i) => `layout(location = ${i}) out vec4 o${i};`),
		"vec4 at(sampler2D t, int x, int y) {",
		"	return texelFetch(t, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), textureSize(t, 0) - 1), 0);",
		"}",
		"void main() {",
		...names.map((n) => `	vec4 i${n}, p${n}, m${n};`),
	);
	for (const [i, numbers] of pictures.entries())
		lines.push(`	vec4 s${i} = vec4(${numbers.slice(-4).map(real)});`);
	for (let k = 0; k < around; k++) {
		const where = around === 1 ? "0, 0" : `${Math.floor(k / 3) - 1}, ${(k % 3) - 1}`;
		for (const n of names) {
			lines.push(`	i${n} = at(T${n}, ${where});`);
			if (!first) lines.push(`	p${n} = max(i${n}, 0.0); m${n} = max(-i${n}, 0.0);`);
		}
		for (const [i, numbers] of pictures.entries())
			for (const [n, term] of terms.entries()) {
				const from = (k * terms.length + n) * size;
				lines.push(`	s${i} += ${shape}(${numbers.slice(from, from + size).map(real)}) * ${term};`);
			}
	}
	return `${HEAD}${lines.join("\n")}\n${pictures.map((_, i) => `	o${i} = s${i};`).join("\n")}\n}\n`;
}

/** The last step: what the network adds to the smoothly enlarged picture, four pixels for each of its own. */
const LAST = `${HEAD}
uniform sampler2D T0;
uniform sampler2D T1;
uniform sampler2D T2;
uniform sampler2D T3; // the picture itself
out vec4 color;
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	ivec2 q = p / 2;
	int i = (p.y & 1) * 2 + (p.x & 1);
	vec3 more = vec3(texelFetch(T0, q, 0)[i], texelFetch(T1, q, 0)[i], texelFetch(T2, q, 0)[i]);
	vec2 uv = gl_FragCoord.xy / vec2(textureSize(T3, 0) * 2);
	color = vec4(texture(T3, uv).rgb + more, 1.0);
}
`;

/** @returns {{begin: (rgba: Uint8Array, w: number, h: number) => object}} jobs with `step()` and `result()` */
function createRunner(network) {
	const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { antialias: false, depth: false });
	if (!gl) throw new Error("no WebGL 2 context");
	if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no pictures of real numbers");
	// Preparing the shaders takes the graphics driver up to two seconds the first time. Nobody waits for
	// it: all are handed over at once, and until `ready` says so the work stands in line.
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const part = (kind, source) => {
		const made = gl.createShader(kind);
		gl.shaderSource(made, source);
		gl.compileShader(made);
		return made;
	};
	const program = (source, outputs) => {
		const made = gl.createProgram();
		const parts = [part(gl.VERTEX_SHADER, VERTEX), part(gl.FRAGMENT_SHADER, source)];
		for (const shader of parts) gl.attachShader(made, shader);
		gl.linkProgram(made);
		return { made, parts, outputs };
	};
	const layers = network.map((pictures, i) =>
		program(layerSource(pictures, network[i - 1]?.length), pictures.length),
	);
	const last = program(LAST, 1);
	/** The programs not yet known to work; each is tried on one pixel, since the first drawing takes long too. */
	const waiting = [...layers, last];
	const check = ({ made, parts, outputs }) => {
		if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
			const why = [
				gl.getProgramInfoLog(made),
				...parts.map((shader) => gl.getShaderInfoLog(shader)),
			];
			throw new Error(`a shader did not work: ${why.filter(Boolean).join("; ")}`);
		}
		gl.useProgram(made);
		// bound: sixteen is what every graphics card has, and one more than a layer reads
		for (let unit = 0; unit < 16; unit++)
			gl.uniform1i(gl.getUniformLocation(made, `T${unit}`), unit);
		const kind = outputs === 1 ? gl.RGBA8 : gl.RGBA16F;
		const pictures = Array.from({ length: outputs }, () => texture(1, 1, kind));
		const blank = texture(1, 1, gl.RGBA8);
		draw({ made }, Array(16).fill(blank), pictures, 1, 1);
		for (const picture of [blank, ...pictures]) gl.deleteTexture(picture);
		gl.flush();
	};
	/** Can pictures be drawn? One shader is looked at for each drawn picture that asks. */
	const ready = () => {
		if (!waiting.length) return true;
		if (gl.isContextLost()) throw new Error("WebGL: the context was lost");
		const { made } = waiting[0];
		if (parallel && !gl.getProgramParameter(made, parallel.COMPLETION_STATUS_KHR)) return false;
		check(waiting.shift());
		return !waiting.length;
	};
	/** How many layers back each one reads. */
	const back = network.map((pictures, i) =>
		i ? readsOf(pictures, network[i - 1].length).inputs / network[i - 1].length : 1,
	);
	const longest = Math.max(...back);
	const target = gl.createFramebuffer();
	const texture = (w, h, format, pixels = null) => {
		const made = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, made);
		const kind = format === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
		gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, kind, pixels);
		const filter = pixels ? gl.LINEAR : gl.NEAREST;
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return made;
	};
	const draw = (run, inputs, outputs, w, h) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		const slots = [0, 1, 2].map((i) => gl.COLOR_ATTACHMENT0 + i);
		for (const [i, slot] of slots.entries())
			gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, outputs[i] ?? null, 0);
		gl.drawBuffers(slots.slice(0, outputs.length));
		for (const [unit, input] of inputs.entries()) {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, input);
		}
		gl.viewport(0, 0, w, h);
		gl.useProgram(run.made);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const begin = (rgba, w, h) => {
		const first = texture(w, h, gl.RGBA8, rgba);
		let now = [first]; // the newest layer
		const older = []; // the ones before it that the last layer still needs
		let steps = 0;
		let reading = null;
		const drop = (pictures) => {
			for (const picture of pictures) if (picture !== first) gl.deleteTexture(picture);
		};
		const bytes = w * h * 16;
		return {
			pixels: w * h,
			get drawn() {
				return reading !== null;
			},
			/** One layer; after the last one the picture is on its way back. */
			step() {
				if (steps < layers.length) {
					const next = network[steps].map(() => texture(w, h, gl.RGBA16F));
					const read = back[steps] > 1 ? [...older.slice(1 - back[steps]), now].flat() : now;
					draw(layers[steps++], read, next, w, h);
					older.push(now);
					// bound: one layer goes for each that comes, and all of them after the last
					while (older.length >= (steps < layers.length ? longest : 1)) drop(older.shift());
					now = next;
					return;
				}
				const done = texture(2 * w, 2 * h, gl.RGBA8);
				draw(last, [...now, first], [done], 2 * w, 2 * h);
				const buffer = gl.createBuffer();
				gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
				gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
				gl.readPixels(0, 0, 2 * w, 2 * h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
				gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
				reading = { buffer, fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) };
				gl.flush();
				drop(now);
				gl.deleteTexture(done);
				gl.deleteTexture(first);
			},
			/** The picture, or null while the graphics card is at it. */
			result() {
				if (gl.isContextLost()) throw new Error("WebGL: the context was lost");
				const state = gl.clientWaitSync(reading.fence, 0, 0);
				if (state === gl.TIMEOUT_EXPIRED) return null;
				gl.deleteSync(reading.fence);
				if (state === gl.WAIT_FAILED) throw new Error("WebGL: waiting for a picture failed");
				const out = new Uint8Array(bytes);
				gl.bindBuffer(gl.PIXEL_PACK_BUFFER, reading.buffer);
				gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
				gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
				gl.deleteBuffer(reading.buffer);
				const error = gl.getError();
				if (error) throw new Error(`WebGL: ${error}`);
				return out;
			},
		};
	};
	return { begin, ready };
}

/** Does anything show through? */
export function isOpaque(rgba) {
	for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return false;
	return true;
}

/** The opacity as a grey picture. */
export function opacity(rgba) {
	const out = new Uint8Array(rgba.length);
	for (let i = 0; i < out.length; i += 4) out.fill(rgba[i + 3], i, i + 3);
	for (let i = 3; i < out.length; i += 4) out[i] = 255;
	return out;
}

/** The enlarged colours with the enlarged opacity: a picture of it, or one value for each pixel. */
export function join(colours, mask) {
	const step = mask.length / colours.length;
	for (let i = 0; i < colours.length; i += 4) {
		const a = mask[i * step];
		// near both ends there is only the network's own ripple
		if (a < 8) colours.fill(0, i, i + 4);
		else colours[i + 3] = a > 247 ? 255 : a;
	}
	return colours;
}

/**
 * The answer starts a picture and gives a function to ask for it, which goes on with the work as far as
 * this drawn picture's share allows. When the network cannot run, `log` hears why, once.
 * @param {{picture: number}} clock a number that is new for each drawn picture (createFrameBudget)
 * @param {{create?: Function, reach?: number, times?: number, pixels?: number}} [network] another one: how to start it, how far it
 *   looks, how much larger its pictures are, and its pixels for one drawn picture
 * @returns {(rgba: Uint8Array, w: number, h: number, smooth?: boolean) => () => Uint8Array|null|undefined} null: later; undefined: never;
 *   `smooth`: a hard edge becomes a smooth line (smooth-edge.js)
 */
export function createDoubler(
	log,
	clock,
	{ create = createRunner, reach = REACH, times = 2, pixels: share = PIXELS_A_PICTURE } = {},
) {
	let runner = null;
	let broken = false;
	let picture = -1;
	let left = 0;
	const attempt = (work) => {
		if (broken) return undefined;
		try {
			return work();
		} catch (error) {
			broken = true;
			log(error.message);
			return undefined;
		}
	};
	const may = (pixels) => {
		if (clock.picture !== picture) [picture, left] = [clock.picture, share];
		if (left < share && left < pixels) return false; // one that is larger goes alone
		left -= pixels;
		return true;
	};
	const double = (rgba, w, h, smooth = false) => {
		const line = smooth && !isOpaque(rgba) && isHard(rgba);
		const jobs = attempt(() => {
			runner ??= create(LAYERS);
			if (isOpaque(rgba)) return [runner.begin(rgba, w, h)];
			const ground = spread(rgba, w, h, reach);
			return (line ? [ground] : [ground, opacity(rgba)]).map((pixels) =>
				runner.begin(pixels, w, h),
			);
		});
		/** Is every step of it done? */
		const work = () => {
			if (!runner.ready()) return false;
			// bound: each step takes the job one of its few layers further
			for (const job of jobs)
				while (!job.drawn) {
					if (job.waiting) return false; // for others to go with it
					if (!may(job.pixels)) return false;
					job.step();
				}
			return true;
		};
		attempt(work);
		const done = [];
		return () =>
			attempt(() => {
				if (!work()) return null;
				for (const [i, job] of jobs.entries()) {
					done[i] ??= job.result();
					if (!done[i]) return null;
				}
				if (line) return join(done[0], smoothEdge(rgba, w, h, times));
				return jobs.length === 1 ? done[0] : join(done[0], done[1]);
			});
	};
	/** Get the network ready before the first picture. @returns {boolean} no need to ask again */
	double.prepare = () =>
		attempt(() => {
			runner ??= create(LAYERS);
			return runner.ready();
		}) !== false;
	double.times = times;
	return double;
}
