// Timothy Lottes' public domain CRT filter, after the libretro glsl-shaders port:
// https://github.com/libretro/glsl-shaders/blob/master/crt/shaders/crt-lottes.glsl
// Reworked in two passes (2026-12-24): the one pass read 42 pixels for every one it drew. Each line is
// now spread sideways once, sharp and for the glow, and the second pass only adds lines up. Without the
// curved screen, which a flat game window never had.
// Loaded through the host post-processing chain (shader-post.js); the engine never sees it.
// SPDX-License-Identifier: GPL-2.0-or-later (project) — the filter itself is public domain
import { VERTEX } from "./game-pixels.glsl.js";

/** Rows 2n and 2n + 1 are the game's row n: sharp, and wide for the glow. As square roots of light. */
export const LOTTES_ACROSS = `#version 330
#pragma parameter hardPix "hardPix" -3.0 -20.0 0.0 1.0
#pragma parameter hardBloomPix "hardBloomPix" -1.5 -2.0 -0.5 0.1
#pragma parameter brightBoost "brightBoost" 1.0 0.0 2.0 0.05
${VERTEX.replace("#version 330\n", "")}
uniform float hardPix;
uniform float hardBloomPix;
uniform float brightBoost;
// sRGB to light, within a 400th of the exact curve
vec3 light(vec3 c) {
	return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
}
void main() {
	ivec2 row = ivec2(gl_FragCoord.xy);
	bool glow = (row.y & 1) == 1;
	float x = uv.x * TextureSize.x;
	int mid = int(floor(x));
	float off = 0.5 - fract(x);
	float hard = glow ? hardBloomPix : hardPix;
	int reach = glow ? 3 : 2;
	int last = int(TextureSize.x) - 1;
	vec3 sum = vec3(0.0);
	float all = 0.0;
	for (int i = -reach; i <= reach; i++) {
		float d = off + float(i);
		float w = exp2(hard * d * d);
		sum += w * light(brightBoost * texelFetch(Texture, ivec2(clamp(mid + i, 0, last), row.y >> 1), 0).rgb);
		all += w;
	}
	FragColor = vec4(sqrt(sum / all), 1.0);
}
#endif
`;

export const LOTTES_DOWN = `#version 330
#pragma parameter hardScan "hardScan" -8.0 -20.0 0.0 1.0
#pragma parameter hardBloomScan "hardBloomScan" -2.0 -4.0 -1.0 0.1
#pragma parameter bloomAmount "bloomAmount" 0.15 0.0 1.0 0.05
#pragma parameter shadowMask "shadowMask" 3.0 0.0 4.0 1.0
#pragma parameter maskDark "maskDark" 0.5 0.0 2.0 0.1
#pragma parameter maskLight "maskLight" 1.5 0.0 2.0 0.1
${VERTEX.replace("#version 330\n", "")}
uniform float hardScan;
uniform float hardBloomScan;
uniform float bloomAmount;
uniform float shadowMask;
uniform float maskDark;
uniform float maskLight;
vec3 row(int x, int y) {
	vec3 c = texelFetch(Texture, ivec2(x, clamp(y, 0, int(TextureSize.y) - 1)), 0).rgb;
	return c * c;
}
vec3 mask(vec2 at) {
	if (shadowMask < 0.5) return vec3(1.0);
	float line = 1.0;
	float x;
	if (shadowMask < 1.5) { // compressed TV style
		float odd = fract(at.x / 6.0) < 0.5 ? 1.0 : 0.0;
		line = fract((at.y + odd) * 0.5) < 0.5 ? maskDark : maskLight;
		x = fract(at.x / 3.0);
	} else if (shadowMask < 2.5) x = fract(at.x / 3.0); // aperture grille
	else if (shadowMask < 3.5) x = fract((at.x + at.y * 3.0) / 6.0); // stretched VGA
	else x = fract((floor(at.x) + floor(at.y * 0.5) * 3.0) / 6.0); // VGA
	vec3 m = vec3(maskDark);
	if (x < 0.333) m.r = maskLight;
	else if (x < 0.666) m.g = maskLight;
	else m.b = maskLight;
	return m * line;
}
void main() {
	int x = int(gl_FragCoord.x);
	float y = uv.y * TextureSize.y * 0.5;
	int mid = int(floor(y));
	float off = 0.5 - fract(y);
	vec3 color = vec3(0.0);
	for (int i = -2; i <= 2; i++) {
		float d = off + float(i);
		if (abs(i) < 2) color += exp2(hardScan * d * d) * row(x, 2 * (mid + i));
		color += bloomAmount * exp2(hardBloomScan * d * d) * row(x, 2 * (mid + i) + 1);
	}
	color *= mask(gl_FragCoord.xy * 1.000001);
	FragColor = vec4(mix(color * 12.92, 1.055 * pow(color, vec3(0.41666)) - 0.055, step(0.0031308, color)), 1.0);
}
#endif
`;
