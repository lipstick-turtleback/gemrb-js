// Unit tests for the paperdoll palette port (packages/core/src/formats/paperdoll.js).
// Goldens hand-computed from CharAnimations.cpp:2930–2986 (SetupPaperdollColours)
// and Interface.h:643–662 (LoadPalette<SIZE>).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { Palette } from "../../engine/src/core/Palette.js";
import { palettesFromImageRows, setupPaperdollPalette } from "../../engine/src/core/Paperdoll.js";

/** Synthetic top-down RGBA image, 16 px wide; pixel (r,e) = gray value r*16+e. */
function syntheticImage(height, width = 16) {
	const rgba = new Uint8Array(width * height * 4);
	for (let r = 0; r < height; r++) {
		for (let e = 0; e < width; e++) {
			const o = (r * width + e) * 4;
			const v = r * 16 + e;
			rgba[o] = v;
			rgba[o + 1] = v;
			rgba[o + 2] = v;
			rgba[o + 3] = 255;
		}
	}
	return { width, height, rgba };
}

test("palettesFromImageRows: one palette per row, clipped to 16 (Interface.h:643–662)", () => {
	const pals = palettesFromImageRows(syntheticImage(3, 18));
	assert.equal(pals.length, 3);
	assert.ok(pals[0] instanceof Palette);
	assert.deepEqual(pals[0].get(0), [0, 0, 0, 255]);
	assert.deepEqual(pals[2].get(5), [37, 37, 37, 255]);
	// Clip (0,0,16,height): columns 16..17 of the image are not read,
	// so entries 16..255 stay the Color() default (0,0,0,0).
	assert.deepEqual(pals[1].get(16), [0, 0, 0, 0]);
	// A 12-wide BMP (the real BG2 MPALETTE is 12 wide) leaves 12..15 default.
	const narrow = palettesFromImageRows(syntheticImage(2, 12));
	assert.deepEqual(narrow[0].get(11), [11, 11, 11, 255]);
	assert.deepEqual(narrow[0].get(12), [0, 0, 0, 0]);
});

test("setupPaperdollPalette: zero colors assemble the seven groups + patches", () => {
	const palettes16 = palettesFromImageRows(syntheticImage(8));
	const pal = setupPaperdollPalette({ colors: [0, 0, 0, 0, 0, 0, 0], palettes16 });
	assert.ok(pal);
	// Slot 0 is the color key (untouched default transparent black)…
	assert.deepEqual(pal.get(0), [0, 0, 0, 0]);
	// …slot 1 is the opaque black shadow (CharAnimations.cpp:2977–2982).
	assert.deepEqual(pal.get(1), [0, 0, 0, 255]);
	// Group METAL at 0x04+0*12: row 0 entries 0..11 (the +1 offset offset
	// quirk lives inside the memcpy, not here).
	for (let k = 0; k < 12; k++) assert.deepEqual(pal.get(0x04 + k), [k, k, k, 255]);
	// All slots index row 0, so the last group (HAIR, idx 6) mirrors it.
	for (let k = 0; k < 12; k++) assert.deepEqual(pal.get(0x04 + 6 * 12 + k), [k, k, k, 255]);
	// Slots past a group's 12 entries still land inside the next group:
	// 0x04+15 = 0x13 = MINOR entry 3 → row0 entry 3.
	assert.deepEqual(pal.get(0x13), [3, 3, 3, 255]);
	// Patch blocks (CharAnimations.cpp:2957–2975), all reading row-0 groups:
	// 0x58←0x11 (minor entry 13%12=1), 0x60←0x1d (major 25%12=1), 0x70←0x05,
	// 0xb0←0x29 (skin 37%12=1), and the leather (0x35) loops to 0xff.
	assert.deepEqual(pal.get(0x58), [1, 1, 1, 255]);
	assert.deepEqual(pal.get(0x60), [1, 1, 1, 255]);
	assert.deepEqual(pal.get(0x70), [1, 1, 1, 255]);
	assert.deepEqual(pal.get(0xb0), [1, 1, 1, 255]);
	for (let i = 0x90; i <= 0xa0; i += 8) assert.deepEqual(pal.get(i), [1, 1, 1, 255]); // first leather loop stops < 0xa8
	assert.deepEqual(pal.get(0xa8), [0, 0, 0, 0]); // gap left at default (mirrors C++)
	assert.deepEqual(pal.get(0xb0), [1, 1, 1, 255]); // skin loop
	for (let i = 0xb8; i <= 0xf8; i += 8) assert.deepEqual(pal.get(i), [1, 1, 1, 255]); // second leather loop
	// The patch is 8 entries wide from source 0x11..0x18 → 0x58..0x5f;
	// 0x5f copies MINOR entry 8 (0x18−0x10) → row0 entry 8.
	assert.deepEqual(pal.get(0x5f), [8, 8, 8, 255]);
});

test("setupPaperdollPalette: per-slot colors pick per-row gradients + fallback", () => {
	const palettes16 = palettesFromImageRows(syntheticImage(8));
	// metal=0 minor=1 major=2 skin=3 leather=4 armor=5 hair=6 (Charcolors.txt order)
	const pal = setupPaperdollPalette({ colors: [0, 1, 2, 3, 4, 5, 6], palettes16 });
	// Group bases 0x04+idx*12: METAL row0, MINOR row1, MAJOR row2, SKIN row3,
	// LEATHER row4.
	assert.deepEqual(pal.get(0x04), [0, 0, 0, 255]); // row0 entry0
	assert.deepEqual(pal.get(0x10), [16, 16, 16, 255]); // row1 entry0
	assert.deepEqual(pal.get(0x1c), [32, 32, 32, 255]); // row2
	assert.deepEqual(pal.get(0x28), [48, 48, 48, 255]); // row3
	assert.deepEqual(pal.get(0x34), [64, 64, 64, 255]); // row4
	// Patch reads MINOR entry1 → 17, MAJOR entry1 → 33, SKIN entry1 → 49.
	assert.deepEqual(pal.get(0x58), [17, 17, 17, 255]);
	assert.deepEqual(pal.get(0x60), [33, 33, 33, 255]);
	assert.deepEqual(pal.get(0xb0), [49, 49, 49, 255]);
	assert.deepEqual(pal.get(0xb8), [65, 65, 65, 255]); // leather entry1 = 64+1
	// GetPalette16 out-of-range fallback → row 0 (Interface.h:400).
	const fb = setupPaperdollPalette({ colors: [0, 0, 0, 0, 0, 0, 99], palettes16 });
	assert.deepEqual(fb.get(0x04 + 6 * 12), [0, 0, 0, 255]); // HAIR row0 entry0
});

test("setupPaperdollPalette: part shift for weapon/shield/helmet (type>0)", () => {
	const palettes16 = palettesFromImageRows(syntheticImage(8));
	// Body part (type 0, shift 0): color 3 → row 3. Weapon part (type 1,
	// shift 8): color 0x103 = 259 → row 1 (CharAnimations.cpp:2932–2934).
	const body = setupPaperdollPalette({ colors: [3, 0, 0, 0, 0, 0, 0], palettes16, type: 0 });
	const weapon = setupPaperdollPalette({ colors: [259, 0, 0, 0, 0, 0, 0], palettes16, type: 1 });
	assert.deepEqual(body.get(0x04), [48, 48, 48, 255]); // row3 entry0
	assert.deepEqual(weapon.get(0x04), [16, 16, 16, 255]); // 259>>8 = 1 → row1 entry0
});

test("setupPaperdollPalette: missing gradient table → null (documented deviation)", () => {
	assert.equal(setupPaperdollPalette({ colors: [0, 0, 0, 0, 0, 0, 0], palettes16: [] }), null);
	assert.equal(
		setupPaperdollPalette({ colors: [0, 0, 0, 0, 0, 0, 0], palettes16: undefined }),
		null,
	);
});
