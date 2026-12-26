// One step of a filter: a libretro shader compiled for WebGL2, and a full-size draw with it.
// SPDX-License-Identifier: MIT

import { parseLibretroShader } from "./libretro.js";

const IDENTITY_MVP = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// Interleaved fullscreen quad: VertexCoord.xy (clip space), Color.rgba, TexCoord.xy.
// One triangle strip; TexCoord (0,0) is the bottom-left of the sampled image (the
// source canvas is uploaded with UNPACK_FLIP_Y_WEBGL so both canvas and FBO textures
// share GL orientation).
// biome-ignore format: a corner on each line
export const QUAD = new Float32Array([
	-1, -1, 0, 1, 1, 1, 1, 1, 0, 0,
	1, -1, 0, 1, 1, 1, 1, 1, 1, 0,
	-1, 1, 0, 1, 1, 1, 1, 1, 0, 1,
	1, 1, 0, 1, 1, 1, 1, 1, 1, 1,
]);

/** @param {WebGL2RenderingContext} gl @param {number} type @param {string} src @param {string} name */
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

/** Sampler names libretro's shaders read their input from. */
const SAMPLER_NAMES = ["decal", "Texture", "s_p"];
/** What some steps read besides, by texture unit: LAY_DETAIL the first two, DOUBLE what the chain began with. */
export const MORE_INPUTS = { Fine: 1, Spread: 2, First: 3 };

/**
 * Compile+link one libretro shader pass and collect its active attribute/uniform
 * locations (the input sampler is `decal` in classic glsl-shaders, `Texture` in the
 * newer ones, `s_p` in Hyllian's).
 */
export function compilePass(gl, spec, log) {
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
	// (NNEDI3 doubles one axis per pass), the default "viewport" at the size shown.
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
export function drawPass(gl, pass, input, output, values, frameCount = 1) {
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
	// picture for pass 0, the previous pass's output for later chain passes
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
