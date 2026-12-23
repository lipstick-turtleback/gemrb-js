// Creature frames enlarged by the NNEDI3 shaders the page already has for the whole picture
// (owner request 2026-12-23; docs/engine/mechanics/presentation/rendering.md § Creature edges).
// SPDX-License-Identifier: GPL-2.0-or-later
import { enlarge } from "./fine-frames.js";
import { compilePass, drawPass, QUAD } from "./shader-post.js";
import { shaderRegistry } from "./shaders/index.js";

/** How far the shader looks to each side: its window is 8 by 4 pixels. */
const REACH = 4;

/**
 * A frame's colours on an opaque ground with `REACH` more pixels around, the colours of its rim
 * carried outwards, so that the shader never mixes in the black behind clear pixels.
 */
export function spread(rgba, w, h) {
	const W = w + 2 * REACH;
	const H = h + 2 * REACH;
	const out = new Uint8Array(W * H * 4);
	const ring = new Uint8Array(W * H); // 1 in the figure, then the round that filled the pixel
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			if (!rgba[i + 3]) continue;
			const o = (y + REACH) * W + x + REACH;
			ring[o] = 1;
			for (let c = 0; c < 3; c++) out[o * 4 + c] = rgba[i + c];
		}
	for (let round = 1; round <= REACH; round++)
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

/** Give the enlarged frame `fine` the colours of the shader's picture, which has the wider ground. */
export function recolour(fine, w, h, colours) {
	const line = 2 * (w + 2 * REACH);
	for (let y = 0; y < 2 * h; y++)
		for (let x = 0; x < 2 * w; x++) {
			const o = (y * 2 * w + x) * 4;
			if (!fine[o + 3]) continue;
			const i = ((y + 2 * REACH) * line + x + 2 * REACH) * 4;
			for (let c = 0; c < 3; c++) fine[o + c] = colours[i + c];
		}
	return fine;
}

/** The two neural passes and the one that puts their half pixel shift right, on a canvas of their own. */
function createShader(log) {
	const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { antialias: false, depth: false });
	if (!gl) throw new Error("no WebGL 2 context");
	const passes = shaderRegistry
		.find(({ name }) => name === "nnedi3")
		.passes.slice(0, 3)
		.map((pass, i) => compilePass(gl, { ...pass, name: `creature-nnedi3-pass${i}` }, log));
	if (passes.includes(null)) throw new Error("a shader did not compile");
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
	gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
	const textures = Array.from({ length: passes.length + 1 }, () => gl.createTexture());
	const fill = (texture, { w, h }, pixels) => {
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	};
	gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
	const spare = []; // buffers for results, used again; as many as were ever under way at once
	const check = () => {
		const error = gl.isContextLost() ? "the context was lost" : gl.getError();
		if (error) throw new Error(`WebGL: ${error}`);
	};
	let proven = false;
	return ({ pixels, w, h }) => {
		let size = { w, h };
		fill(textures[0], size, pixels);
		passes.forEach((pass, i) => {
			const next = { w: size.w * pass.scale.x, h: size.h * pass.scale.y };
			fill(textures[i + 1], next, null);
			const to = [gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D];
			gl.framebufferTexture2D(...to, textures[i + 1], 0);
			gl.bindTexture(gl.TEXTURE_2D, textures[i]);
			drawPass(gl, pass, size, next, {});
			size = next;
		});
		// Reading the picture here would hold up the game until the graphics card is done with it.
		const bytes = size.w * size.h * 4;
		const buffer = spare.pop() ?? gl.createBuffer();
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
		gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
		gl.readPixels(0, 0, size.w, size.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
		const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
		if (!proven) check(); // asking waits for the card too, so only once
		proven = true;
		return () => {
			if (gl.isContextLost()) throw new Error("WebGL: the context was lost");
			const state = gl.clientWaitSync(done, 0, 0);
			if (state === gl.TIMEOUT_EXPIRED) return null;
			gl.deleteSync(done);
			if (state === gl.WAIT_FAILED) throw new Error("WebGL: waiting for a picture failed");
			const out = new Uint8Array(bytes);
			gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
			gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
			gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
			spare.push(buffer);
			return out;
		};
	};
}

/**
 * How frames are enlarged: colours by NNEDI3, the outline by `enlarge`, which keeps slopes straighter.
 * Where the shader cannot run, `enlarge` does both. The shader is built with the first frame.
 * @returns {(rgba: Uint8Array, w: number, h: number, piece?: boolean) => () => Uint8Array|null} starts a frame; the
 *   answer gives the picture, or null while the graphics card is still at it
 */
export function createNeuralScale(log, create = createShader) {
	let shader = null;
	let broken = false;
	const attempt = (work) => {
		if (broken) return null;
		try {
			return work();
		} catch (error) {
			broken = true;
			log(`creature frames are enlarged without the neural shader: ${error.message}`);
			return null;
		}
	};
	return (rgba, w, h, piece) => {
		const colours = attempt(() => {
			shader ??= create(log);
			return shader(spread(rgba, w, h));
		});
		return () => {
			const ready = colours && attempt(colours);
			if (!ready && colours && !broken) return null;
			const fine = enlarge(rgba, w, h, piece);
			return ready ? recolour(fine, w, h, ready) : fine;
		};
	};
}
