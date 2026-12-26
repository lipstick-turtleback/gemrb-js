// Real-ESRGAN's "general-x4v3", which draws at four times the size: 34 layers of 3x3 convolutions with 64 values a pixel, as one
// small shader. The numbers of each layer are given to it as uniforms. They are in networks/, packed by tools/pack-network.mjs.
// SPDX-License-Identifier: MIT

import { buildProgram, checkProgram, HEAD, openCard, readBack } from "./graphics-card.js";
import { fromHalf } from "./half-float.js";
import { gatherOnSheets } from "./sheets.js";

const WIDTH = 64; // values a pixel between the layers
const LAYERS = 34;
const TIMES = 4;
/** Textures of four values that one drawing writes; every graphics card can do four. */
const AT_ONCE = 4;
/** How far it looks to each side. Beyond the picture its last pixels go on. */
const REACH = LAYERS;
/** Values that go into a layer and come out of it. */
const widthOf = (layer) => [
	layer === 0 ? 3 : WIDTH,
	layer === LAYERS - 1 ? 3 * TIMES * TIMES : WIDTH,
];

/**
 * The numbers of each layer in the order the shader reads them. For each four values that come out: a bias, a slope, then
 * for each of the nine pixels and each four values that go in a matrix, column by column.
 * @param {ArrayBuffer} file half floats, as tools/pack-network.mjs writes them
 * @returns {Float32Array[][]} for each layer, for each four values that come out
 */
export function layersOf(file) {
	const all = new Uint16Array(file);
	const real = new Float32Array(all.length);
	for (let i = 0; i < all.length; i++) real[i] = fromHalf(all[i]);
	let at = 0;
	const take = (count) => {
		at += count;
		return real.subarray(at - count, at);
	};
	const layers = Array.from({ length: LAYERS }, (_, layer) => {
		const [into, out] = widthOf(layer);
		const weights = take(out * into * 9);
		const bias = take(out);
		const slope = layer === LAYERS - 1 ? new Float32Array(out).fill(1) : take(out);
		const reads = Math.ceil(into / 4);
		return Array.from({ length: out / 4 }, (_unused, four) => {
			const block = new Float32Array(8 + 9 * reads * 16);
			for (let o = 0; o < 4; o++) {
				const row = four * 4 + o;
				block[o] = bias[row];
				block[4 + o] = slope[row];
				for (let i = 0; i < into; i++)
					for (let k = 0; k < 9; k++)
						block[8 + ((k * reads + (i >> 2)) * 4 + (i & 3)) * 4 + o] =
							weights[(row * into + i) * 9 + k];
			}
			return block;
		});
	});
	if (at !== real.length)
		throw new Error(`the network's file has ${real.length} numbers, not ${at}`);
	return layers;
}

/** Four times four values from all of the layer before, at nine pixels. */
export function layerSource(first) {
	const reads = first ? 1 : WIDTH / 4;
	const outputs = Array.from({ length: AT_ONCE }, (_, i) => i);
	return `${HEAD}
uniform ${first ? "sampler2D" : "sampler2DArray"} T0;
uniform ivec4 bounds; // the first and the last pixel of this picture: others lie beside it
${outputs.map((i) => `layout(std140) uniform N${i} { vec4 bias; vec4 slope; mat4 m[${9 * reads}]; } n${i};\nlayout(location = ${i}) out vec4 o${i};`).join("\n")}
void main() {
	ivec2 here = ivec2(gl_FragCoord.xy);
	${outputs.map((i) => `vec4 s${i} = n${i}.bias;`).join(" ")}
	for (int k = 0; k < 9; k++) {
		ivec2 p = clamp(here + ivec2(k % 3 - 1, k / 3 - 1), bounds.xy, bounds.zw);
		for (int r = 0; r < ${reads}; r++) {
			vec4 v = ${first ? "vec4(texelFetch(T0, p, 0).rgb, 0.0)" : "texelFetch(T0, ivec3(p, r), 0)"};
			int at = k * ${reads} + r;
			${outputs.map((i) => `s${i} += n${i}.m[at] * v;`).join(" ")}
		}
	}
	${outputs.map((i) => `o${i} = max(s${i}, 0.0) + n${i}.slope * min(s${i}, 0.0);`).join("\n	")}
}
`;
}

/** What the last layer adds to each pixel of the picture, sixteen pixels for one and the colors one after the other. */
const LAST = `${HEAD}
uniform sampler2DArray T0;
uniform sampler2D T1; // the picture itself
out vec4 color;
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	ivec2 q = p / ${TIMES};
	int i = (p.y % ${TIMES}) * ${TIMES} + p.x % ${TIMES};
	vec3 more;
	for (int c = 0; c < 3; c++) more[c] = texelFetch(T0, ivec3(q, c * ${TIMES} + i / 4), 0)[i % 4];
	color = vec4(texelFetch(T1, q, 0).rgb + more, 1.0);
}
`;

/**
 * Enlarges a sheet of pictures at a time, since for a small one alone the graphics card mostly gets ready: `begin` gives
 * a job with `step()` and `result()` (sheets.js puts them together).
 * @param {Float32Array[][]} network layersOf
 */
export function createSheetRunner(network) {
	const gl = openCard();
	const program = (source) => {
		const built = buildProgram(gl, source);
		checkProgram(gl, built);
		const { made } = built;
		gl.useProgram(made);
		for (const unit of [0, 1]) gl.uniform1i(gl.getUniformLocation(made, `T${unit}`), unit);
		for (let i = 0; i < AT_ONCE; i++) {
			const block = gl.getUniformBlockIndex(made, `N${i}`);
			if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(made, block, i);
		}
		return made;
	};
	const [first, between, last] = [layerSource(true), layerSource(false), LAST].map(program);
	const numbers = network.map((blocks) =>
		blocks.map((block) => {
			const buffer = gl.createBuffer();
			gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
			gl.bufferData(gl.UNIFORM_BUFFER, block, gl.STATIC_DRAW);
			return buffer;
		}),
	);
	const target = gl.createFramebuffer();
	const boundsOf = new Map(
		[first, between].map((made) => [made, gl.getUniformLocation(made, "bounds")]),
	);
	const texture = (kind, fill) => {
		const made = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(kind, made);
		fill();
		for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
			gl.texParameteri(kind, filter, gl.NEAREST);
		return made;
	};
	/** @param {{rgba: Uint8Array, x: number, y: number, w: number, h: number}[]} pictures on a sheet of `w` x `h` */
	const begin = (pictures, w, h) => {
		const flat = (W, H, pixels) =>
			texture(gl.TEXTURE_2D, () =>
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels),
			);
		const picture = flat(w, h, null);
		for (const one of pictures)
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				one.x,
				one.y,
				one.w,
				one.h,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				one.rgba,
			);
		// two sets of values are enough: a layer reads the one and writes the other
		const sets = [0, 1].map(() =>
			texture(gl.TEXTURE_2D_ARRAY, () =>
				gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, w, h, WIDTH / 4),
			),
		);
		let layer = 0;
		let reading = null;
		const drawTo = (outputs) =>
			gl.drawBuffers(Array.from({ length: outputs }, (_, i) => gl.COLOR_ATTACHMENT0 + i));
		const slots = Array.from({ length: AT_ONCE }, (_, i) => gl.COLOR_ATTACHMENT0 + i);
		const clear = () => {
			for (const slot of slots)
				gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, null, 0);
		};
		return {
			pixels: w * h,
			get drawn() {
				return reading !== null;
			},
			/** One layer; after the last one the picture is on its way back. */
			step() {
				gl.bindFramebuffer(gl.FRAMEBUFFER, target);
				gl.activeTexture(gl.TEXTURE0);
				if (layer < LAYERS) {
					if (layer === 0) gl.bindTexture(gl.TEXTURE_2D, picture);
					else gl.bindTexture(gl.TEXTURE_2D_ARRAY, sets[(layer - 1) & 1]);
					const blocks = numbers[layer];
					const made = layer === 0 ? first : between;
					gl.useProgram(made);
					for (let from = 0; from < blocks.length; from += AT_ONCE) {
						for (const [i, slot] of slots.entries()) {
							gl.framebufferTextureLayer(gl.FRAMEBUFFER, slot, sets[layer & 1], 0, from + i);
							gl.bindBufferBase(gl.UNIFORM_BUFFER, i, blocks[from + i]);
						}
						drawTo(AT_ONCE);
						for (const one of pictures) {
							gl.viewport(one.x, one.y, one.w, one.h);
							const [right, bottom] = [one.x + one.w - 1, one.y + one.h - 1];
							gl.uniform4i(boundsOf.get(made), one.x, one.y, right, bottom);
							gl.drawArrays(gl.TRIANGLES, 0, 3);
						}
					}
					layer++;
					gl.flush(); // so that the page's own drawings come in between
					return;
				}
				const [W, H] = [w * TIMES, h * TIMES];
				const done = flat(W, H, null);
				clear();
				gl.framebufferTexture2D(gl.FRAMEBUFFER, slots[0], gl.TEXTURE_2D, done, 0);
				gl.bindTexture(gl.TEXTURE_2D_ARRAY, sets[(LAYERS - 1) & 1]);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, picture);
				drawTo(1);
				gl.viewport(0, 0, W, H);
				gl.useProgram(last);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				reading = readBack(gl, W, H);
				clear();
				for (const one of [done, picture, ...sets]) gl.deleteTexture(one);
			},
			/** All of the sheet, or null while the graphics card is at it. */
			result: () => reading(),
		};
	};
	return { begin };
}

/** The numbers from the package's own folder, for a program that is not bundled. */
const fetchNumbers = async () => {
	const answer = await fetch(new URL("../networks/real-esrgan-general-x4v3.bin", import.meta.url));
	if (!answer.ok) throw new Error(`the numbers of the network: ${answer.status}`);
	return answer.arrayBuffer();
};

/**
 * Slower, and clearer on icons and other small drawings.
 * @param {{ load?: () => Promise<ArrayBuffer>, pixels?: number }} [options] `load`: where its numbers come from
 * @returns {import("./upscaler.js").Network}
 */
export const realEsrgan = ({ load = fetchNumbers, pixels = 500_000 } = {}) => ({
	times: TIMES,
	reach: REACH,
	pixels,
	create: () => gatherOnSheets(async () => createSheetRunner(layersOf(await load())), TIMES),
});
