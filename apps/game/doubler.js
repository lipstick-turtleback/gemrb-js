// Doubles window art and creature frames with a small neural network on a canvas of its own, a step at a
// time, so that the game keeps its pace (owner request 2026-12-24;
// docs/engine/mechanics/presentation/rendering.md § Window art).
// SPDX-License-Identifier: GPL-2.0-or-later
import { compileShader } from "./shader-post.js";
import { LAYERS } from "./shaders/cnn-x2-l.js";

/** How far the network looks to each side: a pixel for each layer, and one for the smooth ground. */
export const REACH = LAYERS.length + 1;
/** Pixels the graphics card works on for one drawn picture: a whole window takes five of them. */
const PIXELS_A_PICTURE = 700_000;

/**
 * A frame's colours on an opaque ground with `border` more pixels around, the colours of its rim
 * carried outwards, so that the shader never mixes in the black behind clear pixels.
 */
export function spread(rgba, w, h, border = REACH, rounds = REACH) {
	const W = w + 2 * border;
	const H = h + 2 * border;
	const out = new Uint8Array(W * H * 4);
	const ring = new Uint8Array(W * H); // 1 in the figure, then the round that filled the pixel
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			if (!rgba[i + 3]) continue;
			const o = (y + border) * W + x + border;
			ring[o] = 1;
			for (let c = 0; c < 3; c++) out[o * 4 + c] = rgba[i + c];
		}
	for (let round = 1; round <= rounds; round++)
		for (let y = 0; y < H; y++)
			for (let x = 0; x < W; x++) {
				const o = y * W + x;
				if (ring[o]) continue;
				let r = 0;
				let g = 0;
				let b = 0;
				let n = 0;
				for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++)
					for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) {
						const q = yy * W + xx;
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
	return { pixels: out, w: W, h: H };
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
uniform sampler2D A;
uniform sampler2D B;
uniform sampler2D C;
uniform sampler2D First;
`;

/** One layer as a shader. The first reads the picture's three colours, the others eight values, both ways. */
export function layerSource(pictures) {
	const inputs = (pictures[0].length - 4) / 9 === 12 ? ["a.rgb"] : ["ap", "bp", "an", "bn"];
	const size = inputs.length === 1 ? 12 : 16;
	const shape = inputs.length === 1 ? "mat3x4" : "mat4";
	const real = (v) => (v / 1e5).toFixed(5);
	const lines = pictures.map((_, i) => `layout(location = ${i}) out vec4 o${i};`);
	lines.push(
		"vec4 at(sampler2D t, int x, int y) {",
		"	return texelFetch(t, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), textureSize(t, 0) - 1), 0);",
		"}",
		"void main() {",
		"	vec4 a, b, ap, bp, an, bn;",
	);
	for (const [i, numbers] of pictures.entries())
		lines.push(`	vec4 s${i} = vec4(${numbers.slice(-4).map(real)});`);
	for (let k = 0; k < 9; k++) {
		const where = `${Math.floor(k / 3) - 1}, ${(k % 3) - 1}`;
		lines.push(`	a = at(A, ${where});`);
		if (inputs.length > 1)
			lines.push(
				`	b = at(B, ${where});`,
				"	ap = max(a, 0.0); an = max(-a, 0.0); bp = max(b, 0.0); bn = max(-b, 0.0);",
			);
		for (const [i, numbers] of pictures.entries())
			for (const [n, input] of inputs.entries()) {
				const from = (k * inputs.length + n) * size;
				lines.push(
					`	s${i} += ${shape}(${numbers.slice(from, from + size).map(real)}) * ${input};`,
				);
			}
	}
	return `${HEAD}${lines.join("\n")}\n${pictures.map((_, i) => `	o${i} = s${i};`).join("\n")}\n}\n`;
}

/** The last step: what the network adds to the smoothly enlarged picture, four pixels for each of its own. */
const LAST = `${HEAD}
out vec4 color;
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	ivec2 q = p / 2;
	int i = (p.y & 1) * 2 + (p.x & 1);
	vec3 more = vec3(texelFetch(A, q, 0)[i], texelFetch(B, q, 0)[i], texelFetch(C, q, 0)[i]);
	vec2 uv = gl_FragCoord.xy / vec2(textureSize(First, 0) * 2);
	color = vec4(texture(First, uv).rgb + more, 1.0);
}
`;

/** @returns {{begin: (rgba: Uint8Array, w: number, h: number) => object}} jobs with `step()` and `result()` */
function createRunner(log) {
	const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { antialias: false, depth: false });
	if (!gl) throw new Error("no WebGL 2 context");
	if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no pictures of real numbers");
	const program = (source, name) => {
		const parts = [
			compileShader(gl, gl.VERTEX_SHADER, VERTEX, `${name}#vertex`, log),
			compileShader(gl, gl.FRAGMENT_SHADER, source, `${name}#fragment`, log),
		];
		if (parts.includes(null)) throw new Error("a shader did not compile");
		const made = gl.createProgram();
		for (const part of parts) gl.attachShader(made, part);
		gl.linkProgram(made);
		if (!gl.getProgramParameter(made, gl.LINK_STATUS))
			throw new Error(`${name}: ${gl.getProgramInfoLog(made)}`);
		gl.useProgram(made);
		for (const [unit, input] of ["A", "B", "C", "First"].entries())
			gl.uniform1i(gl.getUniformLocation(made, input), unit);
		return made;
	};
	const layers = LAYERS.map((pictures, i) => program(layerSource(pictures), `doubler-${i}`));
	const last = program(LAST, "doubler-last");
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
		gl.useProgram(run);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const begin = (rgba, w, h) => {
		const first = texture(w, h, gl.RGBA8, rgba);
		let now = [first];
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
					const next = LAYERS[steps].map(() => texture(w, h, gl.RGBA16F));
					draw(layers[steps++], now, next, w, h);
					drop(now);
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
	return { begin };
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

/** The enlarged colours with the enlarged opacity. */
export function join(colours, mask) {
	for (let i = 0; i < colours.length; i += 4) {
		const a = mask[i];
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
 * @returns {(rgba: Uint8Array, w: number, h: number) => () => Uint8Array|null|undefined} null: later; undefined: never
 */
export function createDoubler(log, clock, create = createRunner) {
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
		if (clock.picture !== picture) [picture, left] = [clock.picture, PIXELS_A_PICTURE];
		if (left < PIXELS_A_PICTURE && left < pixels) return false; // one that is larger goes alone
		left -= pixels;
		return true;
	};
	return (rgba, w, h) => {
		const jobs = attempt(() => {
			runner ??= create(log);
			if (isOpaque(rgba)) return [runner.begin(rgba, w, h)];
			const ground = spread(rgba, w, h, 0, REACH).pixels;
			return [ground, opacity(rgba)].map((pixels) => runner.begin(pixels, w, h));
		});
		/** Is every step of it done? */
		const work = () => {
			// bound: each step takes the job one of its few layers further
			for (const job of jobs)
				while (!job.drawn) {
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
				return jobs.length === 1 ? done[0] : join(done[0], done[1]);
			});
	};
}
