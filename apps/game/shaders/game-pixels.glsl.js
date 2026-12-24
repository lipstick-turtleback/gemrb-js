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

/** Catmull-Rom with nine linear taps, held between the four closest pixels: sharp, and no halos. */
const CUBIC = `
vec3 cubic(sampler2D tex, vec2 at, vec2 size) {
	vec2 p = at * size;
	vec2 c = floor(p - 0.5) + 0.5;
	vec2 f = p - c;
	vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
	vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
	vec2 w3 = f * f * (-0.5 + 0.5 * f);
	vec2 w2 = 1.0 - w0 - w1 - w3;
	vec2 w12 = w1 + w2;
	vec2 a = (c - 1.0) / size;
	vec2 b = (c + w2 / w12) / size;
	vec2 d = (c + 2.0) / size;
	vec3 sum = texture(tex, vec2(b.x, a.y)).rgb * w12.x * w0.y
		+ texture(tex, vec2(a.x, b.y)).rgb * w0.x * w12.y
		+ texture(tex, b).rgb * w12.x * w12.y
		+ texture(tex, vec2(d.x, b.y)).rgb * w3.x * w12.y
		+ texture(tex, vec2(b.x, d.y)).rgb * w12.x * w3.y
		+ texture(tex, a).rgb * w0.x * w0.y
		+ texture(tex, vec2(d.x, a.y)).rgb * w3.x * w0.y
		+ texture(tex, vec2(a.x, d.y)).rgb * w0.x * w3.y
		+ texture(tex, d).rgb * w3.x * w3.y;
	vec3 p0 = texture(tex, c / size).rgb;
	vec3 p1 = texture(tex, (c + vec2(1.0, 0.0)) / size).rgb;
	vec3 p2 = texture(tex, (c + vec2(0.0, 1.0)) / size).rgb;
	vec3 p3 = texture(tex, (c + 1.0) / size).rgb;
	return clamp(sum, min(min(p0, p1), min(p2, p3)), max(max(p0, p1), max(p2, p3)));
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

/** The filtered picture, with what has more detail than the game's pixels laid over it from `Fine`. */
export const LAY_DETAIL = `${VERTEX}
uniform sampler2D Fine;
uniform sampler2D Gathered;
${CUBIC}
void main() {
	vec3 color = texture(Texture, uv).rgb;
	vec2 step = 1.0 / vec2(textureSize(Gathered, 0));
	float detail = texture(Gathered, uv).a;
	// a filter carries a letter's colour a pixel further: that goes too
	for (int i = 0; i < 4; i++)
		detail = max(detail, texture(Gathered, uv + (vec2(i & 1, i >> 1) * 1.5 - 0.75) * step).a);
	if (detail > 0.0) {
		vec2 size = vec2(textureSize(Fine, 0));
		vec3 fine = size == OutputSize ? texelFetch(Fine, ivec2(gl_FragCoord.xy), 0).rgb : cubic(Fine, uv, size);
		color = mix(color, fine, detail);
	}
	FragColor = vec4(color, 1.0);
}
#endif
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
