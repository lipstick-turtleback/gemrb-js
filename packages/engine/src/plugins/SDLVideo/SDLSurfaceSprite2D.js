// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/SDLSurfaceSprite2D.cpp plugins/SDLVideo/SDLSurfaceSprite2D.h
// Purpose: SDLSurfaceSprite2D implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/SDLVideo/SDLSurfaceSprite2D.{h,cpp}, SDL 2 branch
// (SDL_VERSION_ATLEAST(1, 3, 0)), against the injected SDL API (./SDL.js).
//
// Deviation (engine sprite construction): upstream creates every sprite through
// VideoDriver->CreateSprite, so every Sprite2D the driver sees is an SDLTextureSprite2D.
// The engine's importers construct plain Sprite2D objects, so the driver adopts them:
// SDLTextureSprite2D.forSprite(spr) keeps one texture sprite per engine sprite (over the
// same pixel memory and palette object) and re-syncs it when the engine swaps the
// pixels, palette, colour key or render flags. Nothing in the drawing logic changes.

import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { Palette } from "../../core/Palette.js";
import { Region } from "../../core/Region.js";
import { Color } from "../../core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "../../core/Sprite2D.js";
import { shaderGreyscale, shaderSepia, shaderTint } from "../../core/Video/Pixels.js";
import { decodeRLEData } from "../../core/Video/RLE.js";
import { SDL } from "./SDL.js";
import { PixelFormatForSurface } from "./SDLPixelIterator.js";

const versionOf = (pal) => pal?.getVersion?.()?.value ?? 0;
const packed = (c) => c.packed();

/** SDLVideoDriver::SetSurfacePalette (SDLVideo.cpp:487–499), SDL 2 branch. */
export function SetSurfacePalette(surf, pal, numcolors = 256) {
	if (pal) {
		return SDL.SDL_SetPaletteColors(surf.format.palette, pal, 0, numcolors) === 0;
	}
	return -1;
}

// ShadePalette's `Palette::Colors buffer` and the entry it shades (.cpp:165–181). One of
// each for the module: shadePalette runs synchronously and copyColors copies the bytes out.
const shadeBuffer = new Uint8Array(256 * 4);
const shadeColor = new Color();

/** SDLSurfaceSprite2D (SDLSurfaceSprite2D.h:15–61). */
export class SDLSurfaceSprite2D extends Sprite2D {
	/** SDLSurfaceSprite2D(const Region&, void* pixels, const PixelFormat&) (.cpp:14–37). */
	constructor(rgn, px, fmt) {
		super(rgn, px, fmt);
		this.surface = null;
		this.appliedBlitFlags = BlitFlags.NONE;
		this.appliedTint = new Color();
		this.surfaceInvalidated = true;
		this.palVersion = 0;
		this.shadedPalette = null;
		this.shadedPaletteVersion = 0;

		if (px) {
			this.surface = SDL.SDL_CreateRGBSurfaceFrom(
				px,
				this.Frame.w,
				this.Frame.h,
				fmt.Depth,
				this.Frame.w * fmt.Bpp,
				fmt.Rmask,
				fmt.Gmask,
				fmt.Bmask,
				fmt.Amask,
			);
		} else {
			// assert(fmt.Depth >= 8)
			this.surface = SDL.SDL_CreateRGBSurface(
				0,
				this.Frame.w,
				this.Frame.h,
				fmt.Depth,
				fmt.Rmask,
				fmt.Gmask,
				fmt.Bmask,
				fmt.Amask,
			);
			SDL.SDL_FillRect(this.surface, null, 0);
			this.pixels = this.surface?.pixels ?? null;
		}

		if (!this.surface) {
			// assert(surface) upstream; rule 12: name the refused format
			Log(LogLevel.ERROR, "SDLSurfaceSprite2D", `cannot create a surface: ${SDL.SDL_GetError()}`);
			return;
		}
		this.pitch = this.surface.pitch;

		this.updateColorKey();
		this.format = PixelFormatForSurface(this.surface, this.format.palette);

		if (this.format.palette) {
			this.updatePalette();
		}
	}

	/** SDLSurfaceSprite2D(const SDLSurfaceSprite2D&) (.cpp:43–61). */
	static copyOf(obj, Kind = SDLSurfaceSprite2D) {
		const s = new Kind(new Region(obj.Frame), null, obj.format);
		s.renderFlags = obj.renderFlags;
		s.appliedBlitFlags = obj.appliedBlitFlags;
		s.appliedTint = new Color(
			obj.appliedTint.r,
			obj.appliedTint.g,
			obj.appliedTint.b,
			obj.appliedTint.a,
		);
		s.surfaceInvalidated = obj.surfaceInvalidated;
		if (obj.shadedPalette) {
			s.shadedPalette = obj.shadedPalette.copy();
		}
		s.updatePalettesState(true, true);
		// note: make sure that src & dest have the same palette applied before this
		SDL.SDL_BlitSurface(obj.surface, null, s.surface, null);
		return s;
	}

	/** ~SDLSurfaceSprite2D (.cpp:63–66). */
	dispose() {
		SDL.SDL_FreeSurface(this.surface);
	}

	/** copy (.cpp:68–71). */
	copy() {
		return SDLSurfaceSprite2D.copyOf(this);
	}

	/** LockSprite (.cpp:73–83). */
	lockSprite() {
		SDL.SDL_LockSurface(this.surface);
		return this.surface.pixels;
	}

	/** UnlockSprite (.cpp:85–89). */
	unlockSprite() {
		SDL.SDL_UnlockSurface(this.surface);
		this.invalidate();
	}

	/** Invalidate (.cpp:91–94). */
	invalidate() {
		this.surfaceInvalidated = true;
	}

	/** UpdateColorKey (.cpp:96–106), SDL 2: no RLE acceleration. */
	updateColorKey() {
		SDL.SDL_SetColorKey(this.surface, this.format.HasColorKey ? 1 : 0, this.format.ColorKey);
	}

	/** HasTransparency (.cpp:108–116). */
	hasTransparency() {
		const fmt = this.surface?.format;
		if (!fmt) return Boolean(this.format?.HasColorKey);
		return SDL.SDL_ISPIXELFORMAT_ALPHA(fmt.format) || Boolean(this.format.HasColorKey);
	}

	/** ConvertFormatTo (.cpp:118–158), SDL 2 branch. */
	convertFormatTo(tofmt) {
		if (tofmt.Bpp === 0) {
			return false;
		}
		const fmt = SDL.SDL_MasksToPixelFormatEnum(
			tofmt.Bpp * 8,
			tofmt.Rmask,
			tofmt.Gmask,
			tofmt.Bmask,
			tofmt.Amask,
		);
		if (fmt !== SDL.SDL_PIXELFORMAT_UNKNOWN) {
			const ns = SDL.SDL_ConvertSurfaceFormat(this.surface, fmt, 0);
			if (ns) {
				this.freePixels = false;
				this.surface = ns;
				this.pixels = ns.pixels;
				this.pitch = ns.pitch;
				this.format = PixelFormatForSurface(ns);
				if (ns.format.palette) {
					this.updatePaletteForSurface(this.format.palette);
					this.palVersion = versionOf(this.format.palette);
				}
				return true;
			}
			Log(
				LogLevel.MESSAGE,
				"SDLSurfaceSprite2D",
				`Cannot convert sprite to format: ${SDL.SDL_GetPixelFormatName(fmt)}\nError: ${SDL.SDL_GetError()}`,
			);
		} else {
			// Port addition (rule 12): upstream falls through silently here.
			Log(
				LogLevel.WARNING,
				"SDLSurfaceSprite2D",
				"ConvertFormatTo: no SDL format for the requested masks",
			);
		}
		return false;
	}

	/** EnsureShadedPalette (.cpp:160–165). */
	ensureShadedPalette() {
		if (!this.shadedPalette) {
			this.shadedPalette = new Palette();
		}
	}

	/**
	 * ShadePalette (.cpp:163–188). Upstream shades into a stack `Palette::Colors` from
	 * `GetColorAt` references into the source block, allocating nothing; the port does the
	 * same with one reused byte buffer and one scratch Color (ALC-6). Every paletted blit
	 * shades the palette copy BlitGameSpriteWithPalette just made (Video.cpp:204–215).
	 */
	shadePalette(renderflags, tint) {
		const buffer = shadeBuffer;
		buffer.set(this.format.palette.colorData()); // buffer[0] = GetColorAt(0), then each entry
		const c = shadeColor;

		const startIndex = this.format.HasColorKey ? 1 : 0;
		for (let i = startIndex; i < 256; ++i) {
			const o = i * 4;
			c.r = buffer[o];
			c.g = buffer[o + 1];
			c.b = buffer[o + 2];
			c.a = buffer[o + 3];

			if (renderflags & BlitFlags.COLOR_MOD && tint) {
				shaderTint(tint, c);
			}

			if (renderflags & BlitFlags.ALPHA_MOD && tint) {
				// Port deviation (rule 25; TINTALPHA-1): .cpp:176–178 writes the tint's alpha over the palette's own,
				// so art with soft edges (WRITHING.BAM) got a solid black ground. It is multiplied here, as
				// SDL_SetTextureAlphaMod does for sprites without a palette (SDL20Video.cpp:466–470).
				c.a = Math.trunc((c.a * tint.a) / 255);
			}

			if (renderflags & BlitFlags.GREY) {
				shaderGreyscale(c);
			} else if (renderflags & BlitFlags.SEPIA) {
				shaderSepia(c);
			}
			buffer[o] = c.r;
			buffer[o + 1] = c.g;
			buffer[o + 2] = c.b;
			buffer[o + 3] = c.a;
		}

		this.shadedPalette.copyColors(buffer);
	}

	/** NeedToUpdatePalette (.cpp:193–196). */
	needToUpdatePalette() {
		return Boolean(this.format.palette) && this.palVersion !== versionOf(this.format.palette);
	}

	/** NeedToReshade (.cpp:198–201). */
	needToReshade(tint, flags) {
		return (
			flags !== this.appliedBlitFlags ||
			this.surfaceInvalidated ||
			this.needToUpdatePalette() ||
			(Boolean(flags & BlitFlags.COLOR_MOD) &&
				Boolean(tint) &&
				(packed(this.appliedTint) & 0xffffff00) !== (packed(tint) & 0xffffff00)) ||
			(Boolean(flags & BlitFlags.ALPHA_MOD) &&
				Boolean(tint) &&
				(packed(this.appliedTint) & 0xff) !== (packed(tint) & 0xff))
		);
	}

	/** PrepareForRendering (.cpp:203–240) — returns the flags the shading consumed. */
	prepareForRendering(renderflags, tint = null) {
		// Non-paletted surfaces can only have their pixels changed: refresh texture
		if (this.format.Bpp > 1) {
			if (this.surfaceInvalidated) {
				this.onSurfaceUpdate();
				this.surfaceInvalidated = false;
			}

			// All surface operations to be done by SDL
			return BlitFlags.NONE;
		}

		let blitFlags = (BlitFlags.GREY | BlitFlags.SEPIA) & renderflags;
		if (tint) {
			blitFlags |= (BlitFlags.COLOR_MOD | BlitFlags.ALPHA_MOD) & renderflags;
		}

		// Something has changed/is new?
		if (this.needToReshade(tint, blitFlags)) {
			// modifiers for shaded version of palette/surface?
			if (blitFlags) {
				this.ensureShadedPalette();
				this.shadePalette(blitFlags, tint);
			}

			const flagsChanged = blitFlags !== this.appliedBlitFlags;
			this.surfaceInvalidated = false;
			this.appliedBlitFlags = blitFlags;
			if (tint) {
				this.appliedTint = new Color(tint.r, tint.g, tint.b, tint.a);
			}

			this.updatePalettesState(flagsChanged, false);
		}

		return this.appliedBlitFlags;
	}

	/** UpdatePalette (.cpp:242–245). */
	updatePalette() {
		this.prepareForRendering(this.appliedBlitFlags, this.appliedTint);
	}

	/** UpdatePaletteForSurface (.cpp:247–254). */
	updatePaletteForSurface(pal) {
		SetSurfacePalette(this.surface, pal.colorData(), 0x01 << this.format.Depth);
		// must reset the color key or SDL 2 won't render properly
		SDL.SDL_SetColorKey(this.surface, this.format.HasColorKey ? 1 : 0, this.getColorKey());
	}

	/** GetColorKey (Sprite2D.h:110–111). */
	getColorKey() {
		return this.format.ColorKey;
	}

	/** UpdatePalettesState (.cpp:256–276). */
	updatePalettesState(flagsChanged, skipUpdate) {
		// effects modified?
		if (this.appliedBlitFlags && this.shadedPaletteVersion !== versionOf(this.shadedPalette)) {
			this.updatePaletteForSurface(this.shadedPalette);
			this.shadedPaletteVersion = versionOf(this.shadedPalette);
			// main palette modified or all effects lost?
		} else if (!this.appliedBlitFlags && (flagsChanged || this.needToUpdatePalette())) {
			this.updatePaletteForSurface(this.format.palette);
		}
		// version has been applied in either case
		this.palVersion = versionOf(this.format.palette);

		if (!this.appliedBlitFlags && this.shadedPalette) {
			this.shadedPalette = null;
			this.shadedPaletteVersion = 0;
		}

		if (!skipUpdate) this.onSurfaceUpdate();
	}

	/** OnSurfaceUpdate (.h:34) — virtual no-op. */
	onSurfaceUpdate() {}

	/** GetSurface (.cpp:278–281). */
	getSurface() {
		return this.surface;
	}
}

const adopted = new WeakMap(); // engine Sprite2D -> SDLTextureSprite2D

// ~SDLTextureSprite2D (.cpp:296–299) runs when the last Holder<Sprite2D> goes away. JS has
// no refcount: a texture sprite the engine simply drops (most never get an explicit
// dispose(), and adopted ones die with their engine sprite's WeakMap entry) would leave
// its SDL_Texture in the renderer's texture list forever. The registry is that
// destructor: when the sprite is collected, its texture is destroyed. The held value is
// the SDL_Texture alone, so it never keeps the sprite alive. dispose() unregisters.
const textureReaper =
	typeof FinalizationRegistry === "function"
		? new FinalizationRegistry((texture) => SDL.SDL_DestroyTexture(texture))
		: null;

/** SDLTextureSprite2D (SDLSurfaceSprite2D.h:68–82, .cpp:283–326). */
export class SDLTextureSprite2D extends SDLSurfaceSprite2D {
	constructor(rgn, pixels, fmt) {
		super(rgn, pixels, fmt);
		this.texFormat ??= SDL.SDL_PIXELFORMAT_UNKNOWN;
		this.texture ??= null;
		this.staleTexture ??= false;
		// Port deviation (owner directive 2026-12-12): the shaded twin of a 32-bit sprite.
		this.shadedMode = BlitFlags.NONE;
		this.shadedTexture = null;
		this.staleShaded = false;
	}

	/**
	 * Port deviation (owner directive 2026-12-12; not in the default GemRB build).
	 * Upstream's non-GL build greys and sepias only paletted sprites, through
	 * ShadePalette (.cpp:180–184). For `Bpp > 1` PrepareForRendering returns NONE
	 * (:202–210), and only the GL shader's u_greyMode (SDL20Video.cpp:478–485) reaches
	 * 32-bit textures. On EE the PVRZ tiles are 32-bit, so the pause grey
	 * (Map.cpp:929–932) and AF_DREAM sepia missed the whole floor. Here a 32-bit sprite
	 * draws from a twin texture with the same per-pixel shader (Pixels.h ShaderGreyscale /
	 * ShaderSepia), and reports GREY/SEPIA as consumed. The twin lives only while the
	 * effect is on, so at most one per sprite.
	 */
	prepareForRendering(renderflags, tint = null) {
		const consumed = super.prepareForRendering(renderflags, tint);
		if (this.format.Bpp <= 1) return consumed;
		let shade = BlitFlags.NONE;
		if (renderflags & BlitFlags.GREY) shade = BlitFlags.GREY;
		else if (renderflags & BlitFlags.SEPIA) shade = BlitFlags.SEPIA;
		if (shade !== this.shadedMode) {
			this.shadedMode = shade;
			this.staleShaded = true;
			if (!shade) this.#dropShaded();
		}
		return consumed | shade;
	}

	#dropShaded() {
		if (this.shadedTexture) {
			textureReaper?.unregister(this.shadedToken);
			SDL.SDL_DestroyTexture(this.shadedTexture);
		}
		this.shadedTexture = null;
		this.shadedToken = null;
	}

	/** The shaded twin texture, rebuilt when the mode or the pixels change. */
	#getShadedTexture(renderer) {
		if (this.shadedTexture && !this.staleShaded) return this.shadedTexture;
		const temp = SDL.SDL_ConvertSurfaceFormat(this.getSurface(), SDL.SDL_PIXELFORMAT_RGBA32, 0);
		if (!temp) {
			Log(LogLevel.ERROR, "SDLTextureSprite2D", `shaded texture: ${SDL.SDL_GetError()}`);
			this.shadedMode = BlitFlags.NONE;
			return this.getTexture(renderer);
		}
		const px = temp.pixels;
		const c = new Color();
		const shader = this.shadedMode === BlitFlags.GREY ? shaderGreyscale : shaderSepia;
		for (let y = 0; y < temp.h; y++) {
			let o = y * temp.pitch;
			for (let x = 0; x < temp.w; x++, o += 4) {
				c.r = px[o];
				c.g = px[o + 1];
				c.b = px[o + 2];
				shader(c);
				px[o] = c.r;
				px[o + 1] = c.g;
				px[o + 2] = c.b;
			}
		}
		if (this.shadedTexture) {
			SDL.SDL_UpdateTexture(this.shadedTexture, null, temp.pixels, temp.pitch);
		} else {
			this.shadedTexture = SDL.SDL_CreateTextureFromSurface(renderer, temp);
			if (this.shadedTexture) {
				this.shadedToken = {};
				textureReaper?.register(this, this.shadedTexture, this.shadedToken);
			} else {
				// rule 12: log, then draw unshaded rather than retry every frame
				Log(LogLevel.ERROR, "SDLTextureSprite2D", `shaded texture: ${SDL.SDL_GetError()}`);
				this.shadedMode = BlitFlags.NONE;
			}
		}
		SDL.SDL_FreeSurface(temp);
		this.staleShaded = false;
		return this.shadedTexture ?? this.getTexture(renderer);
	}

	/** ~SDLTextureSprite2D (.cpp:296–299). */
	dispose() {
		this.#dropShaded();
		textureReaper?.unregister(this);
		SDL.SDL_DestroyTexture(this.texture);
		this.texture = null;
		super.dispose();
	}

	/** copy (.cpp:305–308) via the copy constructor (.cpp:301–303). */
	copy() {
		const s = SDLSurfaceSprite2D.copyOf(this, SDLTextureSprite2D);
		s.texFormat = this.texFormat;
		s.staleTexture = this.staleTexture;
		return s;
	}

	/** GetTexture (.cpp:310–326), plus the shaded twin (port deviation above). */
	getTexture(renderer) {
		if (this.shadedMode && this.format.Bpp > 1) return this.#getShadedTexture(renderer);
		if (this.texture === null) {
			this.texture = SDL.SDL_CreateTextureFromSurface(renderer, this.getSurface());
			this.texFormat = SDL.SDL_QueryTexture(this.texture).format;
			if (this.texture) textureReaper?.register(this, this.texture, this);
		} else if (this.staleTexture) {
			const surface = this.getSurface();
			if (this.texFormat === surface.format.format) {
				SDL.SDL_UpdateTexture(this.texture, null, surface.pixels, surface.pitch);
			} else {
				const temp = SDL.SDL_ConvertSurfaceFormat(surface, this.texFormat, 0);
				// assert(temp) upstream; rule 12
				if (!temp) Log(LogLevel.ERROR, "SDLTextureSprite2D", `GetTexture: ${SDL.SDL_GetError()}`);
				else SDL.SDL_UpdateTexture(this.texture, null, temp.pixels, temp.pitch);
				SDL.SDL_FreeSurface(temp);
			}
			this.staleTexture = false;
		}
		return this.texture;
	}

	/** OnSurfaceUpdate (.cpp:328–331). */
	onSurfaceUpdate() {
		this.staleTexture = true;
		this.staleShaded = true;
	}

	/**
	 * The texture sprite standing for an engine sprite (see the header deviation). A
	 * driver-created sprite is itself; another Sprite2D gets one adopted copy over the
	 * same pixel memory, rebuilt when its pixels/format change and kept in step with
	 * its palette, colour key and render flags.
	 */
	static forSprite(spr) {
		if (spr instanceof SDLTextureSprite2D) return spr;
		let t = adopted.get(spr);
		const fmt = spr.format;
		if (
			!t ||
			t.sourcePixels !== spr.pixels ||
			t.sourceFormat !== fmt ||
			t.Frame.w !== spr.Frame.w
		) {
			t?.dispose();
			if (!fmt) {
				Log(
					LogLevel.ERROR,
					"SDLTextureSprite2D",
					`forSprite: ${spr.constructor?.name} ${spr.Frame?.w}x${spr.Frame?.h} has no pixel format (pixels: ${spr.pixels?.constructor?.name ?? spr.pixels})`,
				);
				return null;
			}
			if (fmt.RLE) {
				// SDLVideoDriver::CreateSprite (SDLVideo.cpp:351–366): SDL2 decodes RLE first
				const newfmt = Object.assign(Object.create(Object.getPrototypeOf(fmt)), fmt);
				newfmt.RLE = false;
				t = new SDLTextureSprite2D(
					spr.Frame,
					decodeRLEData(spr.pixels, spr.Frame.size, fmt.ColorKey),
					newfmt,
				);
			} else {
				t = new SDLTextureSprite2D(spr.Frame, spr.pixels, fmt);
			}
			t.sourcePixels = spr.pixels;
			t.sourceFormat = fmt;
			adopted.set(spr, t);
		} else {
			if (fmt.palette && t.format.palette !== fmt.palette) {
				t.format.palette = fmt.palette; // SetPalette replaced the palette object
				t.updatePalette();
			}
			if (fmt.HasColorKey !== t.format.HasColorKey || fmt.ColorKey !== t.format.ColorKey) {
				t.format.HasColorKey = fmt.HasColorKey;
				t.format.ColorKey = fmt.ColorKey;
				t.updateColorKey();
				t.invalidate();
			}
		}
		t.Frame = spr.Frame;
		t.renderFlags = spr.renderFlags;
		return t;
	}
}
