// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Light.cpp core/Light.h
// Purpose: Light implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// CreateLight (Light.cpp:13–49) writes white ARGB32 pixels with radial alpha.
// The video driver can be injected by tests.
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

/** @deprecated Retained for callers of the old public API only. GetLightPalette (cf82209b, Light.cpp lines 13–28) — index 0 black, 1..255 white alpha=i. */
export function getLightPalette() {
	if (lightPalette) return lightPalette;
	const cols = [];
	cols[0] = ColorBlack;
	for (let i = 1; i < 256; i++) {
		cols[i] = new Color(0xff, 0xff, 0xff, i);
	}
	lightPalette = new Palette();
	lightPalette.copyColors(cols);
	return lightPalette;
}

/** CreateLight (Light.cpp:13–49). */
export function createLight(size, intensity, options = {}) {
	// an injected driver (tests), else the engine-wide VideoDriver (Light.cpp:48)
	const videoDriver = options.videoDriver ?? VideoDriver;
	const brightness = intensity & 0xff; // Light.h:12 takes uint8_t even for a VVC dword
	const px = new Uint32Array(size.w * size.h); // :16 calloc

	const radii = size.center(); // :18
	const maxr = Math.max(radii.x, radii.y); // :19
	const r = new Region(-radii.x, -radii.y, size.w, size.h); // :20 Point() - radii

	const points = plotEllipse(r); // :22
	const colorAt = (x, y) => {
		// :34–37 — by the power of Pythagoras (uint8 truncation).
		const hyp = Math.trunc(Math.hypot(x, y)) & 0xff;
		const dist = Math.trunc(Math.fround(Math.fround(hyp / maxr) * brightness)) & 0xff;
		const alpha = Math.max(0, brightness - dist);
		return (alpha << 24) | 0x00ffffff;
	};
	// Port deviation (rule 25; LIGHTROUND-1): two points of a circle after another share a row, four do
	// not mirror each other. Through the loop below the glow of BGLRY.PRO (255×255) was an hourglass
	// with one edge cut straight.
	const round = size.w === size.h;
	for (let i = 0; round && i < points.length; i += 2) {
		const { x: end, y } = points[i];
		for (let x = Math.abs(end); x >= 0; --x) {
			const color = colorAt(x, y);
			px[(radii.y + y) * size.w + radii.x + x] = color;
			px[(radii.y + y) * size.w + radii.x - x] = color;
		}
	}
	for (let i = 0; !round && i < points.length; i += 4) {
		const q1 = points[i];
		const q2 = points[i + 1];
		const q3 = points[i + 2];
		const q4 = points[i + 3];
		for (let x = q1.x; x >= 0; --x) {
			const color = colorAt(x, q1.y);
			px[(radii.y + q1.y) * size.w + radii.x + x] = color; // quad 1
			px[(radii.y + q2.y) * size.w + radii.x - x] = color; // quad 2
			px[(radii.y + q3.y) * size.w + radii.x - x] = color; // quad 3
			px[(radii.y + q4.y) * size.w + radii.x + x] = color; // quad 4
		}
	}

	r.x = radii.x; // :46 r.origin = radii
	r.y = radii.y;
	const fmt = PixelFormat.argb32Bit(); // :47
	return videoDriver?.createSprite(r, px, fmt) ?? null; // :48
}
