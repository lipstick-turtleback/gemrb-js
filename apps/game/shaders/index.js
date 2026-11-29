// Registry of vendored post-processing shaders for the host's GLSL post chain
// (shader-post.js). The toolbar dropdown is built from this list; `?shader=<name>`
// (or a raw http(s) URL) also works without the dropdown. Add a vendored .glsl.js
// module here to make another libretro shader selectable.
// SPDX-License-Identifier: GPL-2.0-or-later

import xbrLv2 from "./xbr-lv2.glsl.js";

/** @type {Array<{ name: string, label: string, source: string, url: string }>} */
export const shaderRegistry = [
	{
		name: "xbr-lv2",
		label: "xBR-lv2 (libretro)",
		source: xbrLv2,
		url: "https://github.com/libretro/glsl-shaders/blob/master/xbr/shaders/xbr-lv2.glsl",
	},
];

/**
 * Resolve a dropdown/`?shader=` value to a registry entry or fetch a raw shader URL.
 *
 * @param {string} value registry name or http(s) URL (github blob URLs are rewritten
 *   to raw.githubusercontent.com)
 * @returns {Promise<{ name: string, source: string }>}
 */
export async function resolveShader(value) {
	const name = value.replace(/\.glsl$/i, "");
	const entry = shaderRegistry.find((s) => s.name === name);
	if (entry) return { name: entry.name, source: entry.source };
	if (!/^https?:\/\//i.test(value)) throw new Error(`unknown shader "${value}" (not in registry)`);
	const raw = value.replace(
		/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i,
		"https://raw.githubusercontent.com/$1/$2/",
	);
	const res = await fetch(raw);
	if (!res.ok) throw new Error(`fetch ${raw}: HTTP ${res.status}`);
	return { name: raw.split("/").pop() ?? raw, source: await res.text() };
}
