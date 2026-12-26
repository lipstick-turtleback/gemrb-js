// The slower, better network for icons: Real-ESRGAN's "general-x4v3", at four times the size (owner request 2026-12-25;
// docs/engine/mechanics/presentation/rendering.md § Super quality). 34 layers of 3x3 convolutions with 64 values a pixel, as one small
// shader; the numbers of each layer are given to it as uniforms. They are in networks/, packed by tools/pack-network.mjs.
// SPDX-License-Identifier: GPL-2.0-or-later

const WIDTH = 64; // values a pixel between the layers
const LAYERS = 34;
export const TIMES = 4;
/** Textures of four values that one drawing writes; every graphics card can do four. */
const AT_ONCE = 4;
/** How far it looks to each side. Beyond the picture its last pixels go on. */
export const REACH = LAYERS;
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

/** Half floats by hand: Float16Array is too new for some browsers. */
export function fromHalf(bits) {
	const sign = bits & 0x8000 ? -1 : 1;
	const [exponent, part] = [(bits >> 10) & 31, bits & 1023];
	if (exponent === 0) return sign * part * 2 ** -24;
	return sign * (1 + part / 1024) * 2 ** (exponent - 15);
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
precision highp sampler2DArray;
`;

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

/** Pixels across a sheet of pictures, unless one is wider, and the pixels of a sheet that takes no more. */
const ACROSS = 512;
const SHEET = 100_000;

/** Lay pictures side by side, in rows. @returns {{w: number, h: number, add: Function}} `add` gives the place of one, or null: full */
export function createSheet(across = ACROSS, full = SHEET) {
	let [x, y, row, used] = [0, 0, 0, 0];
	return {
		w: 0,
		h: 0,
		add(w, h) {
			if (used && (used + w * h > full || w > Math.max(across, this.w))) return null;
			if (x && x + w > across) [x, y, row] = [0, y + row, 0];
			const place = { x, y, w, h };
			x += w;
			row = Math.max(row, h);
			used += w * h;
			this.w = Math.max(this.w, x);
			this.h = Math.max(this.h, y + row);
			return place;
		},
	};
}

/**
 * Enlarges a sheet of pictures at a time, since for a small one alone the graphics card mostly gets ready: `begin` gives
 * a job with `step()` and `result()`.
 * @param {Float32Array[][]} network layersOf
 */
export function createCompactRunner(network) {
	const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { antialias: false, depth: false });
	if (!gl) throw new Error("no WebGL 2 context");
	if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no pictures of real numbers");
	const part = (made, kind, source) => {
		const shader = gl.createShader(kind);
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(made, shader);
		return shader;
	};
	const program = (source) => {
		const made = gl.createProgram();
		const shaders = [part(made, gl.VERTEX_SHADER, VERTEX), part(made, gl.FRAGMENT_SHADER, source)];
		gl.linkProgram(made);
		if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
			const why = [gl.getProgramInfoLog(made), ...shaders.map((one) => gl.getShaderInfoLog(one))];
			throw new Error(`a shader did not work: ${why.filter(Boolean).join("; ")}`);
		}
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
		const bytes = w * h * TIMES * TIMES * 4;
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
				const buffer = gl.createBuffer();
				gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
				gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
				gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
				gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
				reading = { buffer, fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) };
				gl.flush();
				clear();
				for (const one of [done, picture, ...sets]) gl.deleteTexture(one);
			},
			/** All of the sheet, or null while the graphics card is at it. */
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

/** Milliseconds that a sheet waits for more pictures. */
const GATHER = 8;

/** One picture out of an enlarged sheet. */
function cut(sheet, across, { x, y, w, h }) {
	const [W, row] = [w * TIMES * 4, across * TIMES * 4];
	const out = new Uint8Array(W * h * TIMES);
	for (let line = 0; line < h * TIMES; line++) {
		const from = (y * TIMES + line) * row + x * TIMES * 4;
		out.set(sheet.subarray(from, from + W), line * W);
	}
	return out;
}

/**
 * The runner for doubler.js. Its numbers have to be loaded first, and pictures are gathered on a sheet; one begins, and takes room on the
 * graphics card, when its first layer is drawn, and none while another is under way.
 * @param {() => Promise<ArrayBuffer>} load
 */
export function createCompact(
	load,
	{ create = (file) => createCompactRunner(layersOf(file)), now = () => performance.now() } = {},
) {
	let runner = null;
	let failure = null;
	load()
		.then((file) => {
			runner = create(file);
		})
		.catch((error) => {
			failure = error;
		});
	let open = null; // the sheet that still takes pictures
	const under = new Set(); // sheets begun and not yet back
	/** Fetch what is drawn. Its owner may not ask yet: the opacity of a large picture lies on the next sheet, which waits for this one. */
	const busy = () => {
		for (const sheet of under) if (sheet.job.drawn) sheet.result();
		return under.size > 0;
	};
	const startSheet = () => {
		const sheet = { place: createSheet(), pictures: [], since: now(), job: null, out: null };
		sheet.step = () => {
			if (!sheet.job) {
				if (open === sheet) open = null;
				under.add(sheet);
				sheet.job = runner.begin(sheet.pictures, sheet.place.w, sheet.place.h);
			}
			sheet.job.step();
		};
		sheet.result = () => {
			sheet.out ??= sheet.job.result();
			if (sheet.out) under.delete(sheet);
			return sheet.out;
		};
		return sheet;
	};
	return {
		ready() {
			if (failure) throw failure;
			return runner !== null;
		},
		begin(rgba, w, h) {
			let place = open?.place.add(w, h);
			if (!place) {
				open = startSheet(); // the one before is full, and begins when it is asked for
				place = open.place.add(w, h);
			}
			const sheet = open;
			sheet.pictures.push({ rgba, ...place });
			return {
				/** Work is shared: a step is one layer of all pictures on the sheet. */
				get pixels() {
					return sheet.place.w * sheet.place.h;
				},
				get waiting() {
					if (sheet.job) return false;
					return busy() || (sheet === open && now() - sheet.since < GATHER);
				},
				get drawn() {
					return sheet.job?.drawn ?? false;
				},
				step: sheet.step,
				result() {
					const all = sheet.result();
					return all && cut(all, sheet.place.w, place);
				},
			};
		},
	};
}
