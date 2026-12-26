// The dark line around a silhouette, made on the graphics card at the moment it is first shown (owner request 2026-12-25;
// docs/engine/mechanics/presentation/rendering.md § Outlines and glow). It gives the line of outline.js, which draws it
// where there is no such card: the same rules, each written for one pixel at a time.
// SPDX-License-Identifier: GPL-2.0-or-later
import { reach } from "./outline.js";

const VERTEX = `#version 300 es
void main() {
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D u_from;
uniform ivec2 u_size; // of the picture in u_from, which may be larger
out vec4 o_color;
vec4 texel(ivec2 p) {
	return p.x < 0 || p.y < 0 || p.x >= u_size.x || p.y >= u_size.y ? vec4(0.0) : texelFetch(u_from, p, 0);
}
`;

/** `enlarge` (xBR) for a picture of one color: how much of each doubled pixel is covered. */
const DOUBLE = `${HEAD}
int solid(ivec2 p) { return texel(p).r > 0.0 ? 1 : 0; }
float mixed(float was, int other, float share) {
	return floor(float(other) * 255.0 * share + was * (1.0 - share) + 0.5);
}
void main() {
	ivec2 at = ivec2(gl_FragCoord.xy);
	ivec2 p = at >> 1;
	ivec2 part = at & 1;
	int e = solid(p);
	float alpha = float(e) * 255.0;
	for (int turn = 0; turn < 4; turn++) {
		ivec2 r = turn == 0 ? ivec2(1, 0) : turn == 1 ? ivec2(0, 1) : turn == 2 ? ivec2(-1, 0) : ivec2(0, -1);
		ivec2 d = ivec2(-r.y, r.x);
		int f = solid(p + r);
		int h = solid(p + d);
		if (e == f || e == h) continue;
		int b = solid(p - d);
		int l = solid(p - r);
		int c = solid(p - d + r);
		int g = solid(p + d - r);
		int i = solid(p + d + r);
		int h5 = solid(p + d + d);
		int f4 = solid(p + r + r);
		int i5 = solid(p + d + d + r);
		int i4 = solid(p + r + r + d);
		int along = abs(e - c) + abs(e - g) + abs(i - h5) + abs(i - f4);
		int across = abs(h - l) + abs(h - i5) + abs(f - i4) + abs(f - b) + 4 * abs(e - i);
		if (along > across) continue;
		bool slope = along < across && ((f != b && f != c) || (h != l && h != g) ||
			(e == i && ((f != f4 && f != i4) || (h != h5 && h != i5))) || e == g || e == c);
		int ke = slope ? abs(f - g) : 1;
		int ki = slope ? abs(h - c) : 1;
		bool flat_ = ke * 2 <= ki && e != g && l != g;
		bool steep = ke >= ki * 2 && e != c && b != c;
		int right = turn == 0 || turn == 3 ? 1 : 0;
		int low = turn < 2 ? 1 : 0;
		bool turned = (turn & 1) == 1;
		ivec2 back = turned ? ivec2(right, 1 - low) : ivec2(1 - right, low);
		ivec2 up = turned ? ivec2(1 - right, low) : ivec2(right, 1 - low);
		if (part == ivec2(right, low)) alpha = mixed(alpha, f, flat_ && steep ? 0.875 : flat_ || steep ? 0.75 : 0.5);
		else if (flat_ && part == back) alpha = mixed(alpha, f, 0.25);
		else if (steep && part == up) alpha = mixed(alpha, f, 0.25);
	}
	o_color = vec4(alpha / 255.0, 0.0, 0.0, 1.0);
}`;

/** Marks the pixels that the outline runs through or beside. */
const EDGE = `${HEAD}
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	float own = texel(p).r;
	bool within = own == 1.0 && texel(p + ivec2(1, 0)).r > 0.0 && texel(p - ivec2(1, 0)).r > 0.0 &&
		texel(p + ivec2(0, 1)).r > 0.0 && texel(p - ivec2(0, 1)).r > 0.0;
	o_color = vec4(own, own > 0.0 && !within ? 1.0 : 0.0, 0.0, 1.0);
}`;

/** How far each pixel is from the outline, up to u_far: more than half outside, less inside; in two bytes. */
const AWAY = `${HEAD}
uniform int u_far;
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	float far = float(u_far);
	bool inside = texel(p).r * 255.0 >= 127.5;
	float away = inside ? -far : far;
	for (int y = -u_far; y <= u_far; y++)
		for (int x = -u_far; x <= u_far; x++) {
			vec4 there = texel(p + ivec2(x, y));
			if (there.g == 0.0) continue;
			float own = 0.5 - there.r;
			float apart = length(vec2(x, y));
			away = inside ? max(away, own - apart) : min(away, own + apart);
		}
	float whole = floor((away + far) / (2.0 * far) * 65535.0 + 0.5);
	float high = floor(whole / 256.0);
	o_color = vec4(high / 255.0, (whole - 256.0 * high) / 255.0, 0.0, 1.0);
}`;

/** The line itself; a little of the neighbors takes the last steps out of it. */
const LINE = `${HEAD}
uniform int u_far;
uniform int u_across; // doubled pixels for each one drawn
uniform vec4 u_line; // where its middle runs, its width, how soft and how dark it is
float whole(ivec2 p) {
	vec4 t = texel(p);
	return floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5);
}
float line(ivec2 p) {
	if (p.x < 1 || p.y < 1 || p.x >= u_size.x - 1 || p.y >= u_size.y - 1) return 0.0;
	float own = whole(p);
	if (own == 0.0 || own == 65535.0) return 0.0;
	float near = whole(p + ivec2(1, 0)) + whole(p - ivec2(1, 0)) + whole(p + ivec2(0, 1)) + whole(p - ivec2(0, 1));
	float far = float(u_far);
	float off = abs((own * 0.5 + near * 0.125) / 65535.0 * 2.0 * far - far - u_line.x);
	float share = clamp((u_line.y / 2.0 + u_line.z / 2.0 - off) / u_line.z, 0.0, 1.0);
	return floor(255.0 * u_line.w * share + 0.5);
}
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy) * u_across;
	float alpha = 0.0;
	if (u_across == 1) alpha = line(p);
	else for (int i = 0; i < 4; i++) alpha += floor(line(p + ivec2(i & 1, i >> 1)) / 4.0);
	o_color = vec4(0.0, 0.0, 0.0, alpha / 255.0);
}`;

/** What the passes need on one card: programs, and scratch pictures that only grow. */
const tools = new WeakMap(); // gl → toolsFor

function toolsFor(gl) {
	const shader = (type, source) => {
		const made = gl.createShader(type);
		gl.shaderSource(made, source);
		gl.compileShader(made);
		return made;
	};
	const vertex = shader(gl.VERTEX_SHADER, VERTEX);
	const program = (source) => {
		const made = gl.createProgram();
		const fragment = shader(gl.FRAGMENT_SHADER, source);
		gl.attachShader(made, vertex);
		gl.attachShader(made, fragment);
		gl.linkProgram(made);
		if (!gl.getProgramParameter(made, gl.LINK_STATUS))
			throw new Error(gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(made) || "link");
		const at = (name) => gl.getUniformLocation(made, name);
		return {
			made,
			size: at("u_size"),
			far: at("u_far"),
			across: at("u_across"),
			line: at("u_line"),
		};
	};
	const texture = () => {
		const made = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, made);
		for (const which of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
			gl.texParameteri(gl.TEXTURE_2D, which, gl.NEAREST);
		return made;
	};
	const passes = [DOUBLE, EDGE, AWAY, LINE].map(program);
	const mask = texture();
	const scratch = [0, 1].map(() => ({ texture: texture(), target: gl.createFramebuffer() }));
	const finished = gl.createFramebuffer();
	let [wide, high] = [0, 0];
	const room = (w, h) => {
		if (w <= wide && h <= high) return;
		[wide, high] = [Math.max(wide, w, 256), Math.max(high, h, 256)];
		gl.bindTexture(gl.TEXTURE_2D, mask);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, wide, high, 0, gl.RED, gl.UNSIGNED_BYTE, null);
		for (const { texture: into, target } of scratch) {
			gl.bindTexture(gl.TEXTURE_2D, into);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, into, 0);
		}
	};
	return { passes, mask, scratch, finished, room };
}

/**
 * Fills a texture with the line around `mask`, one value for each pixel of the game, for `setDensePixels`.
 * @param {{mask: Uint8Array, w: number, h: number, line: object}} input
 * @returns {(gl: WebGL2RenderingContext, texture: WebGLTexture, density: number) => void}
 */
export const paintOutline = ({ mask, ...input }) =>
	painter({ ...input, from: mask, doubled: false });
/** The same around `cover`, the opacity of a picture that is doubled already. */
export const paintLine = ({ cover, ...input }) => painter({ ...input, from: cover, doubled: true });

function painter({ from: values, doubled, w, h, line }) {
	return (gl, texture, density) => {
		let own = tools.get(gl);
		if (!own) {
			own = toolsFor(gl);
			tools.set(gl, own);
		}
		const [W, H] = [2 * w, 2 * h];
		own.room(W, H);
		gl.disable(gl.SCISSOR_TEST);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(null);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, own.mask);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		const [across, down] = doubled ? [W, H] : [w, h];
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, across, down, gl.RED, gl.UNSIGNED_BYTE, values);
		const far = reach(line);
		let from = own.mask;
		for (const [n, { made, ...uniforms }] of own.passes.entries()) {
			if (n === 0 && doubled) continue;
			const into = own.scratch[n & 1];
			const last = n === own.passes.length - 1;
			gl.bindFramebuffer(gl.FRAMEBUFFER, last ? own.finished : into.target);
			if (last) {
				// straight into the texture: a copy of the finished line takes ten times as long as all four passes
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.texImage2D(
					gl.TEXTURE_2D,
					0,
					gl.RGBA8,
					w * density,
					h * density,
					0,
					gl.RGBA,
					gl.UNSIGNED_BYTE,
					null,
				);
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
			}
			gl.bindTexture(gl.TEXTURE_2D, from);
			gl.useProgram(made);
			gl.uniform2i(uniforms.size, n ? W : w, n ? H : h);
			gl.uniform1i(uniforms.far, far);
			gl.uniform1i(uniforms.across, 2 / density);
			gl.uniform4f(uniforms.line, line.middle, line.width, line.soft, line.dark);
			gl.viewport(0, 0, last ? w * density : W, last ? h * density : H);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			from = into.texture;
		}
		// let go of it, or it could not be drawn while this framebuffer is in use
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
	};
}
