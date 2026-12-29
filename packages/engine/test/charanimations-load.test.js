// CharAnimations' animation loading half (CharAnimations.cpp:998–1253), SetupColors
// (:496–583), DropAnims (:645–648) and Selectable::DrawCircle (Selectable.cpp:32–59).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Animation, AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import {
	AnimCode,
	AvatarStruct,
	CharAnimations,
	PaletteType,
	Stance,
} from "../src/core/CharAnimations.js";
import { Selectable } from "../src/core/Scriptable/Selectable.js";

function bamPalette() {
	const p = new Palette();
	p.copyColors(Array.from({ length: 256 }, (_, i) => new Color(i, i, i, 255)));
	return p;
}

/** A fake BAM factory: every cycle is a 3-frame paletted animation; records requests. */
function factory(requests, palette = bamPalette()) {
	const frame = () =>
		new Sprite2D(
			new Region(5, 10, 10, 20),
			new Uint8Array(200),
			PixelFormat.paletted8Bit(palette, true, 0),
			10,
		);
	return (ref) => {
		requests.push(ref);
		return {
			getCycleCount: () => 300,
			getCycle: (c) => {
				const a = new Animation([frame(), frame(), frame()]);
				a.cycle = c;
				return a;
			},
		};
	};
}

function anims(animType, services = {}) {
	const row = new AvatarStruct();
	row.AnimID = 0x6000;
	row.AnimationType = animType;
	row.Prefixes = ["CDMB", "CDMB", "CDMB", "CDMB"];
	row.PaletteType = "";
	row.Size = 1;
	const ca = new CharAnimations(services);
	ca.AvatarTable = [row];
	ca.AvatarsRowNum = 0;
	ca.setArmourLevel(0);
	return ca;
}

test("GetAnimation loads each part from its BAM cycle and caches it (CharAnimations.cpp:1015–1082)", () => {
	const requests = [];
	const ca = anims(AnimCode.ONE_FILE, { getFactoryResource: factory(requests) });
	const parts = ca.getAnimation(Stance.AWAKE, 3);
	assert.equal(parts.length, 1);
	assert.ok(parts[0] instanceof Animation);
	assert.deepEqual(requests, ["CDMB"], "ONE_FILE reads ResRefBase");
	assert.equal(
		parts[0].cycle,
		1 * 16 + 3,
		"one_file[AWAKE] (1) * 16 + orientation (CharAnimations.cpp:1384)",
	);
	assert.equal(parts[0].gameAnimation, true, "affected by game flags");
	assert.equal(ca.getAnimation(Stance.AWAKE, 3), parts, "the second call is cached");
	assert.equal(requests.length, 1);
});

test("GetAnimation marks one-shot stances Once and plays EMERGE reversed (:1028–1050)", () => {
	const ca = anims(AnimCode.ONE_FILE, { getFactoryResource: factory([]) });
	assert.ok(ca.getAnimation(Stance.ATTACK, 0)[0].flags & AnimationFlags.Once);
	assert.ok(!(ca.getAnimation(Stance.WALK, 0)[0].flags & AnimationFlags.Once));
	const emerge = ca.getAnimation(Stance.EMERGE, 0)[0];
	assert.ok(emerge.playReversed && emerge.flags & AnimationFlags.Once);
});

test("GetAnimation mirrors the west half for mirrored animation types (:1051–1070)", () => {
	const ca = anims(AnimCode.CODE_MIRROR_2, { getFactoryResource: factory([]) });
	const east = ca.getAnimation(Stance.AWAKE, 4)[0];
	const west = ca.getAnimation(Stance.AWAKE, 12)[0];
	assert.equal(east.getFrame(0).renderFlags & BlitFlags.MIRRORX, 0);
	assert.ok(west.getFrame(0) !== undefined);
	assert.ok(west.animArea !== undefined);
});

test("GetAnimation stores half-resolution types under both orientations of a pair (:1095–1108)", () => {
	const requests = [];
	const ca = anims(AnimCode.TWO_FILES, { getFactoryResource: factory(requests) });
	const parts = ca.getAnimation(Stance.AWAKE, 5);
	assert.equal(ca.Anims[Stance.AWAKE][4], parts);
	assert.equal(ca.Anims[Stance.AWAKE][5], parts);
	ca.getAnimation(Stance.AWAKE, 4);
	assert.equal(requests.length, 1, "the pair partner is served from the cache");
});

test("a missing actor BAM fails the whole animation (:960–966)", () => {
	const ca = anims(AnimCode.ONE_FILE, { getFactoryResource: () => null, log() {} });
	assert.equal(ca.getAnimation(Stance.AWAKE, 0), null);
});

test("the first load copies the BAM palette and recolours it from the paperdoll gradients (:983–999, SetupColors)", () => {
	const gradients = [];
	const ca = anims(AnimCode.ONE_FILE, {
		getFactoryResource: factory([]),
		getPalette16: (i) => {
			gradients.push(i);
			const p = new Palette();
			p.copyColors(
				0,
				Array.from({ length: 16 }, () => new Color(i, 0, 0, 255)),
			);
			return p;
		},
	});
	ca.Colors = [1, 2, 3, 4, 5, 6, 7];
	ca.getAnimation(Stance.AWAKE, 0);
	const main = ca.PartPalettes[PaletteType.MAIN];
	assert.ok(main, "MAIN palette copied from frame 0");
	assert.deepEqual(gradients.slice(0, 7), [1, 2, 3, 4, 5, 6, 7], "one gradient per colour slot");
	assert.equal(main.colors[0x04].r, 1, "metal gradient lands at 0x04");
	assert.equal(main.colors[0x10].r, 2, "minor gradient at 0x10");
	assert.equal(ca.getPartPalette(0), main);
});

test("DropAnims empties the stance cache (:645–648)", () => {
	const requests = [];
	const ca = anims(AnimCode.ONE_FILE, { getFactoryResource: factory(requests) });
	ca.getAnimation(Stance.AWAKE, 0);
	ca.dropAnims();
	ca.getAnimation(Stance.AWAKE, 0);
	assert.equal(requests.length, 2);
});

test("DrawCircle draws an ellipse of CircleSize2Radius × sizeFactor × (8, 6) at Pos - p (Selectable.cpp:32–59)", () => {
	const drawn = [];
	const sel = new Selectable(0, {
		videoDriver: { drawEllipse: (r, c) => drawn.push([r.x, r.y, r.w, r.h, c.g]) },
	});
	sel.Pos = new Point(100, 80);
	sel.getStat = () => 200; // not a PC (EA 200): PCs dim their base colour
	sel.setCircle(2, 1, new Color(0, 0xff, 0, 0xff));
	sel.drawCircle(new Point(10, 20));
	// size 2 → radius base 4 → 32 × 24 centred on (90, 60)
	assert.deepEqual(drawn[0], [74, 48, 32, 24, 0xff]);
	sel.setCircle(0, 1, new Color(0, 0xff, 0, 0xff));
	sel.drawCircle(new Point(0, 0));
	assert.equal(drawn.length, 1, "circle size 0 draws nothing");
});
