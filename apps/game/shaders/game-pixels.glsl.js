// The steps around a filter that wants the game's own pixels, for a picture that is drawn with more
// (docs/engine/mechanics/presentation/rendering.md § Host post-processing). Written for this project
// in the libretro layout that shader-lib.js reads.
// SPDX-License-Identifier: GPL-2.0-or-later

export const VERTEX = `#version 330
#if defined(VERTEX)
in vec4 VertexCoord;
in vec4 TexCoord;
out vec2 uv;
uniform mat4 MVPMatrix;
void main() {
	gl_Position = MVPMatrix * VertexCoord;
	uv = TexCoord.xy;
}
#elif defined(FRAGMENT)
precision highp float;
in vec2 uv;
out vec4 FragColor;
uniform sampler2D Texture;
uniform vec2 TextureSize;
uniform vec2 OutputSize;
`;

/** Catmull-Rom with five linear taps, its weak corners left out, held between the four closest pixels: sharp, and no halos. */
const CUBIC = `
vec3 cubic(sampler2D tex, vec2 at, vec2 size) {
	vec2 p = at * size;
	vec2 c = floor(p - 0.5) + 0.5;
	vec2 f = p - c;
	vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
	vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
	vec2 w3 = f * f * (-0.5 + 0.5 * f);
	vec2 w12 = 1.0 - w0 - w3;
	vec2 a = (c - 1.0) / size;
	vec2 b = (c + (w12 - w1) / w12) / size;
	vec2 d = (c + 2.0) / size;
	vec4 sum = vec4(texture(tex, b).rgb, 1.0) * w12.x * w12.y
		+ vec4(texture(tex, vec2(b.x, a.y)).rgb, 1.0) * w12.x * w0.y
		+ vec4(texture(tex, vec2(a.x, b.y)).rgb, 1.0) * w0.x * w12.y
		+ vec4(texture(tex, vec2(d.x, b.y)).rgb, 1.0) * w3.x * w12.y
		+ vec4(texture(tex, vec2(b.x, d.y)).rgb, 1.0) * w12.x * w3.y;
	ivec2 first = ivec2(c);
	ivec2 last = textureSize(tex, 0) - 1;
	vec3 p0 = texelFetch(tex, clamp(first, ivec2(0), last), 0).rgb;
	vec3 p1 = texelFetch(tex, clamp(first + ivec2(1, 0), ivec2(0), last), 0).rgb;
	vec3 p2 = texelFetch(tex, clamp(first + ivec2(0, 1), ivec2(0), last), 0).rgb;
	vec3 p3 = texelFetch(tex, clamp(first + 1, ivec2(0), last), 0).rgb;
	return clamp(sum.rgb / sum.a, min(min(p0, p1), min(p2, p3)), max(max(p0, p1), max(p2, p3)));
}
`;

/** One pixel for each of the game's: their average, and as alpha whether they differ (letters, lines). */
export const GATHER = `${VERTEX}
void main() {
	ivec2 d = ivec2(TextureSize / OutputSize + 0.5);
	ivec2 o = ivec2(gl_FragCoord.xy) * d;
	vec3 lo = vec3(1.0);
	vec3 hi = vec3(0.0);
	vec3 sum = vec3(0.0);
	for (int y = 0; y < d.y; y++)
		for (int x = 0; x < d.x; x++) {
			vec3 c = texelFetch(Texture, o + ivec2(x, y), 0).rgb;
			lo = min(lo, c);
			hi = max(hi, c);
			sum += c;
		}
	vec3 apart = hi - lo;
	FragColor = vec4(sum / float(d.x * d.y), clamp(max(max(apart.r, apart.g), apart.b) * 12.0, 0.0, 1.0));
}
#endif
`;

/** How much detail there is at each of the game's pixels or beside it: a filter carries a letter's color a pixel further. */
export const SPREAD = `${VERTEX}
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	ivec2 last = textureSize(Texture, 0) - 1;
	float beside = 0.0;
	for (int y = -1; y <= 1; y++)
		for (int x = -1; x <= 1; x++)
			beside = max(beside, texelFetch(Texture, clamp(p + ivec2(x, y), ivec2(0), last), 0).a);
	FragColor = vec4(max(texelFetch(Texture, p, 0).a, 0.6 * beside));
}
#endif
`;

/**
 * Goes behind a filter's last step, whose `main` is `filterMain` here: what has more detail than the game's pixels lies over
 * the filtered picture. A step of its own for that took a quarter of all the time on a 4K screen.
 */
export const LAY_DETAIL = `
uniform sampler2D Fine;
uniform sampler2D Spread;
uniform vec2 ShownSize;
${CUBIC.replace("cubic", "between")} // the step before may have its own
void main() {
	vec2 at = gl_FragCoord.xy / ShownSize;
	float detail = texture(Spread, at).a;
	if (detail < 1.0) filterMain();
	if (detail == 0.0) return;
	vec2 size = vec2(textureSize(Fine, 0));
	vec3 fine = size == ShownSize ? texelFetch(Fine, ivec2(gl_FragCoord.xy), 0).rgb : between(Fine, at, size);
	FragColor = vec4(detail < 1.0 ? mix(FragColor.rgb, fine, detail) : fine, 1.0);
}
`;

/** The beginning of a small network's step: `at` is a pixel of its input, y counted down as in training. */
export const CONV = `${VERTEX}
vec4 at(int x, int y) {
	return texelFetch(Texture, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, -y), ivec2(0), textureSize(Texture, 0) - 1), 0);
}
`;

/** A network's last step: four values a pixel become the light of the four pixels in its place, on
 * top of the smoothly enlarged `First` picture. */
export const DOUBLE = `${VERTEX}
uniform sampler2D First;
void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	vec4 light = texelFetch(Texture, p / 2, 0);
	FragColor = vec4(texture(First, uv).rgb + light[(1 - (p.y & 1)) * 2 + (p.x & 1)], 1.0);
}
#endif
`;

/** A doubled picture to the display. */
export const SHOWN = `${VERTEX}
${CUBIC}
void main() {
	FragColor = vec4(cubic(Texture, uv, TextureSize), 1.0);
}
#endif
`;
