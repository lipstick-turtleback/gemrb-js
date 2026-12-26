// Synthetic pins for Projectile::Draw (8bpp palette + COLOR_MOD->ALPHA_MOD + BLENDED) +
// DrawChildren (delegate to child.drawTravel), Projectile.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { Projectile } from "../src/core/Projectile.js";

test("Draw: 8bpp uses palette; COLOR_MOD adds ALPHA_MOD; always BLENDED", () => {
	let blit = null;
	const ctx = {
		palette: "PAL",
		services: {
			videoDriver: {
				blitGameSpriteWithPalette: (s, pal, p, f) => {
					blit = { pal, f };
				},
			},
		},
	};
	Projectile.prototype.draw.call(
		ctx,
		{ format: { Bpp: 1 } }, // spr->Format().Bpp
		{ x: 0, y: 0 },
		BlitFlags.COLOR_MOD,
	);
	assert.equal(blit.pal, "PAL");
	assert.ok(blit.f & BlitFlags.ALPHA_MOD);
	assert.ok(blit.f & BlitFlags.BLENDED);
});

test("DrawChildren: each child drawTravel", () => {
	let n = 0;
	const ctx = { children: [{ drawTravel: () => n++ }, { drawTravel: () => n++ }] };
	Projectile.prototype.drawChildren.call(ctx, {}, 0);
	assert.equal(n, 2);
});

// r1332 pins for the verified draw/animation limbs (Projectile.cpp:99–146, 1363–1407, 1930–2020).

import { SixteenToFive2, SixteenToNine } from "@gemrb-js/formats/core/Orientation.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { PEF, ProjectileState, PTF } from "../src/core/Projectile.js";

test("CreateOrientedAnimations: 5-way mirror map and 9-way MIRRORX (Projectile.cpp:99–146)", () => {
	const cycles = [];
	const af = {
		getCycle: (c) => {
			cycles.push(c);
			return {
				setFrame() {},
				mirrorAnimation(f) {
					this.mirrored = f;
				},
				mirrored: 0,
			};
		},
	};
	const ctx = {
		Aim: 5,
		ExtFlags: 0,
		services: {},
		createOrientedAnimations: Projectile.prototype.createOrientedAnimations,
	};
	const anims = Projectile.prototype.createOrientedAnimations.call(ctx, af, 0);
	assert.equal(anims.length, 16);
	assert.deepEqual(cycles, SixteenToFive2, "5-way uses the SixteenToFive2 table");
	assert.equal(anims[0].mirrored, BlitFlags.NONE);
	assert.equal(anims[6].mirrored, BlitFlags.MIRRORY, "cycle 5..8 top-left: MIRRORY");
	assert.equal(anims[10].mirrored, BlitFlags.MIRRORX | BlitFlags.MIRRORY, "cycle 9..11 top-right");
	assert.equal(anims[13].mirrored, BlitFlags.MIRRORX, "cycle 12..15 bottom-right");

	cycles.length = 0;
	ctx.Aim = 9;
	const anims9 = Projectile.prototype.createOrientedAnimations.call(ctx, af, 0);
	assert.deepEqual(cycles, SixteenToNine);
	assert.equal(anims9[8].mirrored, BlitFlags.NONE);
	assert.equal(anims9[9].mirrored, BlitFlags.MIRRORX, "9-way: cycle > 8 mirrors X");

	cycles.length = 0;
	ctx.Aim = 16;
	Projectile.prototype.createOrientedAnimations.call(ctx, af, 0);
	assert.deepEqual(cycles, [...Array(16).keys()], "16-way: cycle == index, no mirroring");

	ctx.Aim = 3;
	cycles.length = 0;
	Projectile.prototype.createOrientedAnimations.call(ctx, af, 7);
	assert.ok(
		cycles.every((c) => c === 7),
		"default: every orientation uses seq",
	);
});

test("CreateAnimations: PEF_CYCLE rolls a random seq, Aim clamps to the cycle count (Projectile.cpp:45–70)", () => {
	const randArgs = null;
	const af = { getCycleCount: () => 4, getCycle: (c) => ({ setFrame() {}, mirrorAnimation() {} }) };
	const ctx = {
		Aim: 99,
		ExtFlags: PEF.CYCLE,
		services: { getFactoryResource: () => af },
		createCompositeAnimation: Projectile.prototype.createCompositeAnimation,
		createOrientedAnimations: Projectile.prototype.createOrientedAnimations,
	};
	// PEF.CYCLE with seq 0 → RAND(0, maxCycle-1); patch RAND through the module? no — assert the clamp + table choice
	const anims = Projectile.prototype.createAnimations.call(ctx, "BAM", 0);
	assert.equal(ctx.Aim, 4, "Aim clamped to maxCycle (Projectile.cpp:58–59)");
	assert.equal(anims.length, 16, "not PILLAR → oriented animations");
});

test("DrawTravel: PTF TRANS/BLEND/both map to ONE_MINUS_DST/DST/SRC (SQUAREDLIGHT-1); timestop adds GREY (Projectile.cpp:1930–2020)", () => {
	const blits = [];
	const frame = { Frame: { x: 0, y: 0, w: 4, h: 4 } };
	const anim = { nextFrame: () => frame, lastFrame: () => frame, animArea: new Region(0, 0, 4, 4) };
	const ctx = {
		ExtFlags: 0,
		Orientation: 0,
		NewOrientation: 0,
		Pos: new Point(100, 200),
		Origin: new Point(0, 0),
		Destination: new Point(500, 500),
		ZPos: 10,
		bend: 0,
		state: ProjectileState.TRAVELLING,
		tint: { r: 255, g: 255, b: 255, a: 255 },
		travelData: { flags: PTF.TRANS, anim: { 0: anim } },
		shadowAnim: {},
		light: null,
		children: [],
		drawSpark: 0,
		draw(spr, pos, f, tint) {
			blits.push({ spr, pos: { ...pos }, f });
		},
		services: {
			getGame: () => ({
				isTimestopActive: () => true,
				applyGlobalTint: (t, f) => ({ tint: t, flags: f }),
			}),
		},
	};
	const vp = new Region(0, 0, 640, 480);
	for (const [bits, blender] of [
		[PTF.TRANS, BlitFlags.ONE_MINUS_DST],
		[PTF.BLEND, BlitFlags.DST],
		[PTF.TRANS | PTF.BLEND, BlitFlags.SRC],
		[0, 0],
	]) {
		ctx.travelData.flags = bits;
		Projectile.prototype.drawTravel.call(ctx, vp, BlitFlags.NONE);
		assert.equal(
			blits.at(-1).f & BlitFlags.BLEND_MASK,
			blender,
			`travel flags ${bits}: one blender`,
		);
	}
	const main = blits.at(-1);
	assert.ok(main.f & BlitFlags.GREY, "timestop + !TIMELESS → GREY + lastFrame (:2013–2016)");
	assert.equal(main.pos.y, 200 - 10, "pos.y -= ZPos before the main blit (:2006)");
});

test("DrawingRegion: zero-size base, ZPos offset, child/travel/shadow expansion (Projectile.cpp:1363–1407)", () => {
	const ctx = {
		Pos: new Point(100, 200),
		Origin: new Point(0, 0),
		Destination: new Point(0, 0), // equal → no bend
		ZPos: 10,
		bend: 0,
		state: ProjectileState.TRAVELLING,
		children: [{ drawingRegion: () => new Region(500, 500, 20, 20) }],
		getOrientation: () => 0,
		travelData: { anim: { 0: { animArea: new Region(0, 0, 4, 4) } } },
		shadowAnim: { 0: { animArea: new Region(0, 0, 8, 8) } },
		light: { Frame: new Region(0, 0, 6, 6) },
	};
	const r = Projectile.prototype.drawingRegion.call(ctx, new Region(0, 0, 640, 480));
	assert.equal(r.y, 200 - 10, "base point at Pos with ZPos subtracted (:1366)");
	// children (500,500,20,20), travel anim at Pos (100,200,4,4), shadow at Pos+ZPos, light at Pos+ZPos
	assert.deepEqual([r.x, r.y, r.w, r.h], [100, 190, 420, 330]);
});

// LINEBLEND-1 (owner directive 2026-12-15, rule 25): the .pro travel blenders reach every
// travel shape. Upstream inlines the mapping after the POP/LINE branches return
// (Projectile.cpp:1971–1987 vs :1988–1996), so SCORCHER.PRO (line, TravelFlags 640) and the
// CG* casting-glow projectiles (popping, TravelFlags 128) were painted unblended.
function travelCtx(extFlags, travelFlags, extra = {}) {
	const blits = [];
	const frame = { format: { Bpp: 1 }, Frame: { x: 0, y: 0, w: 4, h: 4 } };
	const anim = { nextFrame: () => frame, lastFrame: () => frame, animArea: new Region(0, 0, 4, 4) };
	const ctx = {
		ExtFlags: extFlags,
		Orientation: 0,
		NewOrientation: 0,
		Pos: new Point(100, 200),
		Origin: new Point(0, 0),
		Destination: new Point(500, 500),
		ZPos: 10,
		bend: 0,
		state: ProjectileState.TRAVELLING,
		tint: { r: 255, g: 255, b: 255, a: 255 },
		travelData: { flags: travelFlags, anim: { 0: anim } },
		path: [{ point: { x: 120, y: 210 } }, { point: { x: 160, y: 240 } }],
		shadowAnim: {},
		light: null,
		children: [],
		drawSpark: 0,
		draw: Projectile.prototype.draw,
		drawPopping: Projectile.prototype.drawPopping,
		drawLine: Projectile.prototype.drawLine,
		services: {
			getGame: () => null,
			videoDriver: { blitGameSpriteWithPalette: (_s, _pal, p, f) => blits.push({ p, f }) },
		},
		...extra,
	};
	return { ctx, blits, frame };
}

test("drawLine: LINE gets the declared travel blenders, one blit per path node (LINEBLEND-1)", () => {
	const { ctx, blits } = travelCtx(16384 /* PEF.LINE */, PTF.TRANS | PTF.BLEND);
	Projectile.prototype.drawTravel.call(ctx, new Region(0, 0, 640, 480), BlitFlags.NONE);
	assert.equal(blits.length, 2, "one blit per path node (Projectile.cpp:1865–1869)");
	for (const blit of blits) {
		assert.ok(
			blit.f & BlitFlags.SRC,
			"both bits reach the line as their one blender (SQUAREDLIGHT-1)",
		);
		assert.ok(blit.f & BlitFlags.BLENDED, "draw() still adds BLENDED (:2104)");
	}
	assert.deepEqual(
		blits.map((b) => [b.p.x, b.p.y]),
		[
			[120, 200],
			[160, 230],
		],
		"node position minus the viewport origin and ZPos (:1864)",
	);
});

test("drawPopping: POP gets the declared travel blenders (LINEBLEND-1)", () => {
	const { ctx, blits } = travelCtx(0x20000 /* PEF.POP */, PTF.TRANS);
	Projectile.prototype.drawTravel.call(ctx, new Region(0, 0, 640, 480), BlitFlags.NONE);
	assert.equal(blits.length, 1, "the pop sequence draws once per frame (:1924–1940)");
	assert.ok(blits[0].f & BlitFlags.ONE_MINUS_DST, "PTF.TRANS reaches the pop sprite (:1988–1989)");
	assert.ok(blits[0].f & BlitFlags.BLENDED);
});

test("drawTravel: a .pro with TravelFlags 0 stays unblended (nothing is defaulted)", () => {
	const { ctx, blits } = travelCtx(16384 /* PEF.LINE */, 0);
	Projectile.prototype.drawTravel.call(ctx, new Region(0, 0, 640, 480), BlitFlags.NONE);
	assert.equal(blits.length, 2);
	for (const blit of blits) {
		assert.equal(
			blit.f & (BlitFlags.ONE_MINUS_DST | BlitFlags.DST | BlitFlags.SRC),
			0,
			"no invented blend flags",
		);
	}
});

test("LIGHTSPOT-1: the glow on the ground keeps its own colors, the sprite takes the projectile's", () => {
	const light = { format: { Bpp: 1 } };
	const { ctx, frame } = travelCtx(0, PTF.LIGHT, { light, palette: { sparks: true } });
	frame.format = { Bpp: 1 };
	const drawn = [];
	ctx.services.videoDriver.blitGameSpriteWithPalette = (sprite, palette, { y }) =>
		drawn.push([sprite === light ? "glow" : "sprite", palette, y]);
	Projectile.prototype.drawTravel.call(ctx, new Region(0, 0, 640, 480), BlitFlags.NONE);
	assert.equal(drawn[0][0], "glow");
	assert.equal(drawn[0][1], null, "upstream (:1968) hands over the palette of the sparks");
	assert.equal(drawn[1][1], ctx.palette);
	assert.equal(
		drawn[0][2] - drawn[1][2],
		10,
		"the glow is on the ground, the sprite flies above it",
	);
});

test("SHADOWBLEND-1: the shadow is blended as the record says", () => {
	const shadow = {};
	const { ctx } = travelCtx(0, PTF.TRANS | PTF.SHADOW, {
		shadowAnim: { 0: { nextFrame: () => shadow } },
	});
	const flags = [];
	ctx.services.videoDriver.blitGameSpriteWithPalette = (sprite, _palette, _at, f) =>
		flags.push([sprite === shadow, Boolean(f & BlitFlags.ONE_MINUS_DST)]);
	Projectile.prototype.drawTravel.call(ctx, new Region(0, 0, 640, 480), BlitFlags.NONE);
	assert.deepEqual(flags, [
		[true, true],
		[false, true],
	]);
});
