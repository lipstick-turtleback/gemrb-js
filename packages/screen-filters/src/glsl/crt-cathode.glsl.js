// Independent implementation of the spatial effects described at
// https://github.com/jeff-strutb/nativeshvc#cathode (README, e83289e).
// SPDX-License-Identifier: MIT
import { VERTEX } from "./steps.glsl.js";

// Spread light at game resolution. Store its square root so the 8-bit target keeps dark shades.
export const GLASS = `${VERTEX}
vec3 light(vec2 offset) {
	vec3 c = texture(Texture, uv + offset / TextureSize).rgb;
	return c * c;
}

void main() {
	vec3 sum = 4.0 * light(vec2(0.0));
	sum += 2.0 * (light(vec2(-1.5, 0.0)) + light(vec2(1.5, 0.0))
		+ light(vec2(0.0, -1.5)) + light(vec2(0.0, 1.5)));
	sum += light(vec2(-1.5, -1.5)) + light(vec2(1.5, -1.5))
		+ light(vec2(-1.5, 1.5)) + light(vec2(1.5, 1.5));
	FragColor = vec4(sqrt(sum / 16.0), 1.0);
}
#endif
`;

export const SLOTS = `${VERTEX}
uniform sampler2D First;

// Two RGB triplets per tile. The dark joins move half a slot down on alternate triplets.
vec3 mask(vec2 pixel) {
	float stripe = mod(pixel.x, 3.0);
	vec3 rgb = 1.0 - abs(sign(vec3(stripe) - vec3(0.0, 1.0, 2.0)));
	float join = step(3.0, mod(pixel.y + 2.0 * floor(pixel.x / 3.0), 4.0));
	return 0.18 * (rgb - 1.0 / 3.0) + 0.16 * (0.25 - join);
}

void main() {
	// Fade the raster out near its sampling limit. Preserve narrow gaps between rows.
	float scale = OutputSize.y / TextureSize.y;
	float resolve = smoothstep(1.5, 2.5, scale);
	float row = uv.y * TextureSize.y;
	float phase = fract(row) - 0.5;
	float offset = mix(phase, 4.0 * phase * phase * phase, resolve);
	vec2 at = vec2(uv.x, (floor(row) + 0.5 + offset) / TextureSize.y);
	vec3 ink = texture(First, at).rgb;
	vec3 glass = texture(Texture, uv).rgb;
	float brightness = dot(ink, vec3(0.2126, 0.7152, 0.0722));
	vec3 color = sqrt(mix(ink * ink, glass * glass, 0.07));

	// A bright beam fills more of the gap between lines. Keep the modulation centred
	// on the input shade and leave room for both halves of the wave even near white.
	// At 2x both samples would hit a zero crossing. Move the crest onto a pixel.
	float crest = 0.25 * (1.0 - smoothstep(2.0, 3.0, scale));
	float beam = mix(0.34, 0.08, brightness) * cos(6.2831853 * (phase - crest));
	vec3 raster = beam + mask(floor(gl_FragCoord.xy));
	FragColor = vec4(color + resolve * min(color, 1.0 - color) * raster, 1.0);
}
#endif
`;
