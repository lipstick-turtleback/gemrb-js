// The largest network of Anime4K, "Upscale CNN x2 UL": seven layers of twelve values, and a last one that looks
// back at five of them. It draws at twice the size.
// SPDX-License-Identifier: MIT

import { LAYERS as NUMBERS } from "./anime4k-numbers.js";
import { buildProgram, checkProgram, HEAD, openCard, readBack } from "./graphics-card.js";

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
export function createRunner(network = NUMBERS) {
	const gl = openCard();
	// Preparing the shaders takes the graphics driver up to two seconds the first time. Nobody waits for
	// it: all are handed over at once, and until `ready` says so the work stands in line.
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const build = (source, outputs) => ({ ...buildProgram(gl, source), outputs });
	const layers = network.map((pictures, i) =>
		build(layerSource(pictures, network[i - 1]?.length), pictures.length),
	);
	const last = build(LAST, 1);
	/** The programs not yet known to work; each is tried on one pixel, since the first drawing takes long too. */
	const waiting = [...layers, last];
	const check = (program) => {
		checkProgram(gl, program);
		const { made, outputs } = program;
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
				reading = readBack(gl, 2 * w, 2 * h);
				drop(now);
				gl.deleteTexture(done);
				gl.deleteTexture(first);
			},
			/** The picture, or null while the graphics card is at it. */
			result: () => reading(),
		};
	};
	return { begin, ready };
}

/** Fast enough to use while something else is drawn. @type {import("./upscaler.js").Network} */
export const anime4k = {
	times: 2,
	/** a pixel for each layer, and one for the smooth ground */
	reach: NUMBERS.length + 1,
	pixels: 350_000, // a whole window of a game takes eight drawn pictures
	create: () => createRunner(),
};
