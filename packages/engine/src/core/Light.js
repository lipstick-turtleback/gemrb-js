// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Light.cpp core/Light.h
// Purpose: Light implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// REF096-4: the port retains indexed sprites. Light.cpp:38–48 now writes ARGB32.
//
// CreateLight builds a radial light sprite: an 8-bit intensity buffer where
// each pixel's brightness falls off with Pythagorean distance from the center,
// drawn over the four ellipse quadrants. The buffer is paletted (index 0
// black, indices 1..255 white with alpha = index) and handed to the video
// driver to create the sprite.
//
// Deviations: a VideoDriver can be injected (tests); otherwise the engine-wide one
// is used, as upstream. The light palette is built once (module cache).
//
// Input constraint (upstream): CreateLight assumes PlotEllipse's 4-point
// quadrant groups (q1.y == q2.y == -q3.y). Square sizes delegate to PlotCircle, whose
// groups of eight are ordered otherwise, so they are filled by rows here (LIGHTROUND-1).

import { plotEllipse } from "@gemrb-js/formats/core/Geometry.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { VideoDriver } from "./Video/Video.js";

let lightPalette = null;

/** Legacy GetLightPalette (cf82209b, Light.cpp lines 13–28) — index 0 black, 1..255 white alpha=i. */
export function getLightPalette() {
	if (lightPalette) return lightPalette;
	const cols = [];
	cols[0] = ColorBlack;
	for (let i = 1; i < 256; i++) {
		cols[i] = new Color(0xff, 0xff, 0xff, i); // :13–13 ColorWhite, a = i
	}
	lightPalette = new Palette();
	lightPalette.copyColors(cols);
	return lightPalette;
}

/** CreateLight (Light.cpp:13–49). */
export function createLight(size, intensity, options = {}) {
	// an injected driver (tests), else the engine-wide VideoDriver (Light.cpp:48)
	const videoDriver = options.videoDriver ?? VideoDriver;
	const px = new Uint8Array(size.w * size.h); // :33 calloc

	const radii = size.center(); // :35
	const maxr = Math.max(radii.x, radii.y); // :36
	const r = new Region(-radii.x, -radii.y, size.w, size.h); // :37 Point() - radii

	const points = plotEllipse(r); // :39
	const lightAt = (x, y) => {
		// :34–37 — by the power of Pythagoras (uint8 truncation).
		const hyp = Math.trunc(Math.hypot(x, y)) & 0xff;
		const dist = Math.trunc((hyp / maxr) * intensity) & 0xff;
		return Math.max(0, Math.min(intensity, intensity - dist));
	};
	// Port deviation (rule 25; LIGHTROUND-1): two points of a circle after another share a row, four do
	// not mirror each other. Through the loop below the glow of BGLRY.PRO (255×255) was an hourglass
	// with one edge cut straight.
	const round = size.w === size.h;
	for (let i = 0; round && i < points.length; i += 2) {
		const { x: end, y } = points[i];
		for (let x = Math.abs(end); x >= 0; --x) {
			const light = lightAt(x, y);
			px[(radii.y + y) * size.w + radii.x + x] = light;
			px[(radii.y + y) * size.w + radii.x - x] = light;
		}
	}
	for (let i = 0; !round && i < points.length; i += 4) {
		const q1 = points[i];
		const q2 = points[i + 1];
		const q3 = points[i + 2];
		const q4 = points[i + 3];
		for (let x = q1.x; x >= 0; --x) {
			const light = lightAt(x, q1.y);
			px[(radii.y + q1.y) * size.w + radii.x + x] = light; // quad 1
			px[(radii.y + q2.y) * size.w + radii.x - x] = light; // quad 2
			px[(radii.y + q3.y) * size.w + radii.x - x] = light; // quad 3
			px[(radii.y + q4.y) * size.w + radii.x + x] = light; // quad 4
		}
	}

	r.x = radii.x; // :46 r.origin = radii
	r.y = radii.y;
	// :47 — a real PixelFormat: the old `{ paletted: true }` stand-in had no Bpp, so the
	// host driver read this 1-byte buffer as RGBA and its texture upload rejected the length
	const fmt = PixelFormat.paletted8Bit(getLightPalette(), true, 0);
	return videoDriver?.createSprite(r, px, fmt) ?? null; // :48
}
