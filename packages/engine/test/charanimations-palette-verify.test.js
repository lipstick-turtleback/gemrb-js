// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the CharAnimations palette batch verified r1221:
// SetupRGBModification (CharAnimations.cpp:2855–2908), SetupPaperdollColours
// (:2930–2984), LockPalette (:439–452).

import assert from "node:assert/strict";
import test from "node:test";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { Palette, RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import {
	CharAnimations,
	colorLocation,
	PaletteType,
	PSTCode,
	setupPaperdollColours,
	setupRGBModification,
} from "../src/core/CharAnimations.js";

function mkSrc(r = 10) {
	const src = new Palette();
	src.copyColors(Array.from({ length: 256 }, (_, i) => new Color(r, i & 0xff, 0, 255)));
	return src;
}

// Static (speed -1) ADD mods, each tagged by its rgb.r value.
function mkMods() {
	// Actor ColorMods: 8 entries per PaletteType group (Actor.cpp ColorModStorage).
	const mods = [];
	for (let i = 0; i < 8 * PaletteType.count; i++) {
		mods.push({ speed: -1, type: RGBModifier.ADD, rgb: { r: i + 1, g: 0, b: 0 } });
	}
	return mods;
}

test("setupRGBModification: gradient ranges map to tmods, copies keep blocks (:2855–2908)", () => {
	const pal = setupRGBModification(mkSrc(10), mkMods(), 0);
	const out = pal.colors;
	// transparency/shadow block copied unchanged
	for (let i = 0; i < 4; i++) assert.equal(out[i].r, 10, ":2864 copy 0–3");
	// twelve-color gradients: tmods 0..6 with overlapping overwrite order
	assert.equal(out[0x04].r, 11, "tmod0 (:2867)");
	assert.equal(out[0x0f].r, 11);
	assert.equal(out[0x10].r, 12, "tmod1 (:2869)");
	assert.equal(out[0x1c].r, 13, "tmod2 overwrites tmod1 tail (:2871)");
	assert.equal(out[0x28].r, 14, "tmod3 (:2873)");
	assert.equal(out[0x34].r, 15, "tmod4 (:2875)");
	assert.equal(out[0x40].r, 16, "tmod5 (:2877)");
	assert.equal(out[0x4c].r, 17, "tmod6 (:2879)");
	// eight-color blocks
	assert.equal(out[0x58].r, 12, "tmod1 (:2881)");
	assert.equal(out[0x60].r, 13, "tmod2 (:2883)");
	assert.equal(out[0x68].r, 12, "tmod1 (:2885)");
	assert.equal(out[0x70].r, 11, "tmod0 (:2887)");
	assert.equal(out[0x78].r, 15, "tmod4 (:2889)");
	assert.equal(out[0x80].r, 15, "tmod4 (:2891)");
	assert.equal(out[0x88].r, 12, "tmod1 (:2893)");
	assert.equal(out[0x90].r, 15, "tmod4 (:2895)");
	assert.equal(out[0xa7].r, 15);
	// 0xA8–0xAF copied unchanged (:2898)
	for (let i = 0xa8; i < 0xb0; i++) assert.equal(out[i].r, 10, `copy ${i}`);
	assert.equal(out[0xb0].r, 14, "tmod3 (:2901)");
	assert.equal(out[0xb8].r, 15, "tmod4 (:2903)");
	assert.equal(out[0xff].r, 15, "tmod4 reaches 0xff");
	// green channel untouched by ADD rgb.g=0
	assert.equal(out[0x04].g, 4, "src green preserved");
});

test("GEARCOLOR-1: weapon, offhand and helmet use colour locations 1 to 3, all body parts location 0", () => {
	const first = (type) => setupRGBModification(mkSrc(10), mkMods(), type).colors[0x04].r;
	// mods[8 * location] has r = 8 * location + 1, on top of the source's 10
	assert.deepEqual(
		[PaletteType.MAIN, PaletteType.MAIN_2, PaletteType.MAIN_5].map(first),
		[11, 11, 11],
	);
	assert.deepEqual(
		[PaletteType.WEAPON, PaletteType.OFFHAND, PaletteType.HELMET].map(first),
		[19, 27, 35],
	);
	assert.deepEqual(
		Object.values(PaletteType)
			.filter((type) => type < PaletteType.MAX)
			.map(colorLocation),
		[0, 0, 0, 0, 0, 1, 2, 3],
	);
});

test("setupPaperdollColours: gradients at shifted bytes, copy chains, shadow (:2930–2984)", () => {
	const getPalette16 = (v) => Array.from({ length: 16 }, (_, i) => new Color(v + i, 0, 0, 255));
	const colors = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77]; // type 0 → s=0, byte per dword
	const pal = setupPaperdollColours(colors, 0, getPalette16);
	const out = pal.colors;
	// gradient slots 0x04 + idx*12 (FIXME-offset law)
	for (let idx = 0; idx < 7; idx++) {
		assert.equal(out[0x04 + idx * 12].r, colors[idx], `gradient ${idx} (:2944–2948)`);
	}
	// copy chains (memcpy destinations, :2952–2979)
	assert.equal(out[0x58].r, out[0x11].r, "minor ← gradient1 slot+1 (:2952)");
	assert.equal(out[0x60].r, out[0x1d].r, "major ← gradient2 (:2954)");
	assert.equal(out[0x68].r, out[0x11].r, "minor (:2956)");
	assert.equal(out[0x70].r, out[0x05].r, "metal ← gradient0 (:2958)");
	assert.equal(out[0x78].r, out[0x35].r, "leather ← gradient4 (:2960)");
	assert.equal(out[0x80].r, out[0x35].r, "leather (:2962)");
	assert.equal(out[0x88].r, out[0x11].r, "minor (:2964)");
	for (let i = 0x90; i < 0xa8; i += 8)
		assert.equal(out[i].r, out[0x35].r, "leather band (:2966–2969)");
	assert.equal(out[0xb0].r, out[0x29].r, "skin ← gradient3 (:2972)");
	for (let i = 0xb8; i < 0xff; i += 8)
		assert.equal(out[i].r, out[0x35].r, "leather tail (:2975–2978)");
	// shadow color reset (:2981)
	assert.deepEqual([out[1].r, out[1].g, out[1].b, out[1].a], [0, 0, 0, 255]);

	// type byte-shift + clamp: type 4 → s=Clamp(32,0,31)=31 (:2931)
	const shifts = [];
	const spy = (v) => {
		shifts.push(v);
		return Array.from({ length: 16 }, () => new Color(1, 0, 0, 255));
	};
	setupPaperdollColours([0xffffffff, 0x1, 0x1, 0x1, 0x1, 0x1, 0x1], 4, spy);
	assert.equal(shifts[0], 0xffffffff >>> 31, "unsigned shift at clamped s (:2944)");
	setupPaperdollColours(colors, 3, spy); // s=24
	assert.equal(shifts[6], 0x1 >>> 24);
});

test("lockPalette: guards, forced init, MAIN palette lock (:439–452)", () => {
	const mk = (animType, mainPalette) => {
		const ca = Object.create(CharAnimations.prototype);
		ca.paletteLocked = false;
		ca.stanceID = 7;
		ca.PartPalettes = null;
		ca.calls = [];
		ca.getAnimType = () => animType;
		ca.setColors = (g) => ca.calls.push(`setColors:${g.length}`);
		ca.getAnimation = (stance, orient) => ca.calls.push(`getAnimation:${stance}:${orient}`);
		if (mainPalette !== undefined) ca.PartPalettes = new Array(PaletteType.MAX).fill(null);
		if (mainPalette) ca.PartPalettes[PaletteType.MAIN] = mainPalette;
		return ca;
	};

	// already locked → nothing
	const locked = mk(0, { tag: "pal" });
	locked.paletteLocked = true;
	locked.lockPalette([1, 2]);
	assert.deepEqual(locked.calls, [], ":441 early return");

	// PST animations never lock (:443–446)
	const pst = mk(PSTCode.ANIMATION_1, { tag: "pal" });
	pst.lockPalette([1, 2]);
	assert.deepEqual(pst.calls, [], "ANIMATION_1=56 gate (:443)");
	assert.equal(pst.paletteLocked, false);

	// forced init + lock only when MAIN palette exists
	const normal = mk(14, { tag: "pal" });
	normal.lockPalette([1, 2, 3]);
	assert.deepEqual(normal.calls, ["setColors:3", `getAnimation:7:${Orient.S}`], ":448–450");
	assert.equal(normal.paletteLocked, true, ":451–452");

	// no MAIN palette → init runs but stays unlocked
	const bare = mk(14, null);
	bare.lockPalette([1]);
	assert.deepEqual(bare.calls, ["setColors:1", `getAnimation:7:${Orient.S}`]);
	assert.equal(bare.paletteLocked, false);
});
