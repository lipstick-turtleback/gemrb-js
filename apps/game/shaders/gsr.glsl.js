// Snapdragon Game Super Resolution 1: enlarging and sharpening in one step. After
// sgsr/v1/include/glsl/sgsr1_shader_mobile.frag. Port: WebGL2 has no textureGather, so the twelve
// neighbours are read one by one; green stands for the brightness as there (OperationMode 1).
// SPDX-License-Identifier: GPL-2.0-or-later (project) — the filter itself is BSD-3-Clause, see below.
//
// Copyright (c) 2025, Qualcomm Innovation Center, Inc. All rights reserved.
// (https://github.com/SnapdragonStudios/snapdragon-gsr)
//
// Redistribution and use in source and binary forms, with or without modification, are permitted
// provided that the following conditions are met:
// 1. Redistributions of source code must retain the above copyright notice, this list of conditions
//    and the following disclaimer.
// 2. Redistributions in binary form must reproduce the above copyright notice, this list of
//    conditions and the following disclaimer in the documentation and/or other materials provided
//    with the distribution.
// 3. Neither the name of the copyright holder nor the names of its contributors may be used to
//    endorse or promote products derived from this software without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR
// IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
// FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR
// CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
// DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
// DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER
// IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT
// OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
import { VERTEX } from "./game-pixels.glsl.js";

export const GSR = `${VERTEX}
#define EDGE_THRESHOLD (8.0 / 255.0)
#define EDGE_SHARPNESS 2.0
#define MOST (23.0 / 255.0)

ivec2 last;
float g(ivec2 p) { return texelFetch(Texture, clamp(p, ivec2(0), last), 0).g; }

vec2 weight(vec2 d, float c, float s) {
	float x = dot(d, d) * 0.55 + clamp(abs(c) * s, 0.0, 1.0);
	float a = x - 4.0;
	float w = (x * a - a) * a * a;
	return vec2(w, w * c);
}

void main() {
	vec3 color = texture(Texture, uv).rgb;
	last = ivec2(TextureSize) - 1;
	vec2 at = uv * TextureSize - 0.5;
	ivec2 p = ivec2(floor(at));
	vec2 f = at - vec2(p);
	float c00 = g(p);
	float c10 = g(p + ivec2(1, 0));
	float c01 = g(p + ivec2(0, 1));
	float c11 = g(p + ivec2(1, 1));
	if (abs(c00 - c01) + abs(color.g - c00) + abs(color.g - c01) > EDGE_THRESHOLD) {
		float mean = (c00 + c01 + c10 + c11) * 0.25;
		vec4 near = vec4(c00, c10, c01, c11) - mean;
		vec4 rows = vec4(g(p + ivec2(0, -1)), g(p + ivec2(1, -1)), g(p + ivec2(0, 2)), g(p + ivec2(1, 2))) - mean;
		vec4 cols = vec4(g(p + ivec2(-1, 0)), g(p + ivec2(-1, 1)), g(p + ivec2(2, 0)), g(p + ivec2(2, 1))) - mean;
		vec4 one = vec4(1.0);
		float s = 2.181818 / (dot(abs(near), one) + dot(abs(rows), one) + dot(abs(cols), one));
		vec2 sum = weight(f, near.x, s) + weight(f - vec2(1.0, 0.0), near.y, s)
			+ weight(f - vec2(0.0, 1.0), near.z, s) + weight(f - 1.0, near.w, s)
			+ weight(f - vec2(0.0, -1.0), rows.x, s) + weight(f - vec2(1.0, -1.0), rows.y, s)
			+ weight(f - vec2(0.0, 2.0), rows.z, s) + weight(f - vec2(1.0, 2.0), rows.w, s)
			+ weight(f - vec2(-1.0, 0.0), cols.x, s) + weight(f - vec2(-1.0, 1.0), cols.y, s)
			+ weight(f - vec2(2.0, 0.0), cols.z, s) + weight(f - vec2(2.0, 1.0), cols.w, s);
		float lo = min(min(near.x, near.y), min(near.z, near.w));
		float hi = max(max(near.x, near.y), max(near.z, near.w));
		float sharp = clamp(EDGE_SHARPNESS * sum.y / sum.x, lo, hi);
		color = clamp(color + clamp(sharp - (color.g - mean), -MOST, MOST), 0.0, 1.0);
	}
	FragColor = vec4(color, 1.0);
}
#endif
`;
