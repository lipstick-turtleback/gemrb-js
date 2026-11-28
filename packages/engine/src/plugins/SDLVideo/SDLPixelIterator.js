// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/SDLPixelIterator.h
// Purpose: SDLPixelIterator declarations for resource or engine plugin behavior.
// Readiness: 40% (partial)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// PixelFormatForSurface (SDLPixelIterator.h:14–37). The SDLPixelIterator wrapper
// (:40–60) is not needed: the engine's PixelFormatIterator reads the surface through
// the PixelFormat this returns.

import { Palette } from "../../core/Palette.js";
import { Color } from "../../core/RGBAColor.js";
import { PixelFormat } from "../../core/Video/Pixels.js";
import { SDL } from "./SDL.js";

/** PixelFormatForSurface (SDLPixelIterator.h:14–37). */
export function PixelFormatForSurface(surf, pal = null) {
	const fmt = surf.format;
	let palette = pal;
	if (fmt.palette && palette === null) {
		palette = new Palette();
		palette.copyColors(
			0,
			fmt.palette.colors.slice(0, fmt.palette.ncolors).map((c) => new Color(c.r, c.g, c.b, c.a)),
		);
	}
	const out = new PixelFormat(fmt.BytesPerPixel, fmt.Rmask, fmt.Gmask, fmt.Bmask, fmt.Amask);
	out.Rloss = fmt.Rloss;
	out.Gloss = fmt.Gloss;
	out.Bloss = fmt.Bloss;
	out.Aloss = fmt.Aloss;
	out.Rshift = fmt.Rshift;
	out.Gshift = fmt.Gshift;
	out.Bshift = fmt.Bshift;
	out.Ashift = fmt.Ashift;
	out.Depth = fmt.BitsPerPixel;
	out.ColorKey = SDL.SDL_GetColorKey(surf).key;
	out.HasColorKey = Boolean(SDL.SDL_HasColorKey(surf));
	out.RLE = false;
	out.palette = palette;
	return out;
}
