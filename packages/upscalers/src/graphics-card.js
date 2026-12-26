// What both networks need of the graphics card (WebGL2).
// SPDX-License-Identifier: MIT

/** One triangle that covers everything. */
export const VERTEX = `#version 300 es
void main() {
	gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}
`;
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
`;

/** A canvas of its own, that nobody sees. */
export function openCard() {
	const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { antialias: false, depth: false });
	if (!gl) throw new Error("no WebGL 2 context");
	if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no pictures of real numbers");
	return gl;
}

/** Hands a program over to the graphics driver, which may take its time. */
export function buildProgram(gl, source) {
	const made = gl.createProgram();
	const shaders = [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, source],
	].map(([kind, text]) => {
		const shader = gl.createShader(kind);
		gl.shaderSource(shader, text);
		gl.compileShader(shader);
		gl.attachShader(made, shader);
		return shader;
	});
	gl.linkProgram(made);
	return { made, shaders };
}

/** Waits for the program, and throws what the driver says when it does not work. */
export function checkProgram(gl, { made, shaders }) {
	if (gl.getProgramParameter(made, gl.LINK_STATUS)) return;
	const why = [gl.getProgramInfoLog(made), ...shaders.map((one) => gl.getShaderInfoLog(one))];
	throw new Error(`a shader did not work: ${why.filter(Boolean).join("; ")}`);
}

/**
 * Sends the picture just drawn on its way back, without waiting for it.
 * @returns {() => Uint8Array|null} asks for it; null while the graphics card is at it
 */
export function readBack(gl, w, h) {
	const bytes = w * h * 4;
	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
	gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
	gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
	gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
	const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	gl.flush();
	return () => {
		if (gl.isContextLost()) throw new Error("WebGL: the context was lost");
		const state = gl.clientWaitSync(fence, 0, 0);
		if (state === gl.TIMEOUT_EXPIRED) return null;
		gl.deleteSync(fence);
		if (state === gl.WAIT_FAILED) throw new Error("WebGL: waiting for a picture failed");
		const out = new Uint8Array(bytes);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
		gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
		gl.deleteBuffer(buffer);
		const error = gl.getError();
		if (error) throw new Error(`WebGL: ${error}`);
		return out;
	};
}
