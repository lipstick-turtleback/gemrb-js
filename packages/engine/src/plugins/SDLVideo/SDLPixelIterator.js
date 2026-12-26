// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/SDLPixelIterator.h
// Purpose: SDLPixelIterator declarations for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// PixelFormatForSurface (SDLPixelIterator.h:14–37). The SDLPixelIterator wrapper
// (:40–60), MakeSDLPixelIterator, SurfaceRect, ColorFill, Blit and BlitBlendedRect
// (:63–121) are used only by the SDL 1.2 driver (SDL12Video.cpp:109,289–369) and are
// intentionally not ported: this compat layer targets SDL2, where SDLSurfaceSprite2D
// reads the surface through the PixelFormat this returns.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { SDL } from "./SDL.js";

/** PixelFormatForSurface (SDLPixelIterator.h:14–37). */
export function PixelFormatForSurface(surf, pal = null) {
	const fmt = surf.format;
	let palette = pal;
	if (fmt.palette && palette === null) {
		// Rule-12 port addition: upstream asserts ncolors <= 256 (SDLPixelIterator.h:18).
		if (fmt.palette.ncolors > 256) {
			Log(
				LogLevel.WARNING,
				"SDLVideo",
				"PixelFormatForSurface: palette has {} colors (> 256)",
				fmt.palette.ncolors,
			);
		}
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
