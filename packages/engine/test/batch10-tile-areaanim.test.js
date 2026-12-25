// Batch 10 wave-6 tile/area-animation (round 386): Tile (dual-animation map
// tile) and AreaAnimation (BAM-backed area animation: InitAnimation, Schedule,
// GetHeight, DrawingRegion, Update, Draw). Pins the tileIndex fallback, the
// cycle expansion + Mirror, the appearance-bit schedule, the Background
// priority, sync update, and the video-driver draw seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ANI_PRI_BACKGROUND,
	Animation,
	AnimationFactory,
	AnimationFlags,
	AreaAnimation,
	AreaAnimationFlags,
	BlitFlags,
	CycleEntry,
	Region,
	Sprite2D,
	Tile,
} from "../src/index.js";

const frame = (x = 0, y = 0, w = 10, h = 10) => new Sprite2D(new Region(x, y, w, h));
const makeFactory = () =>
	new AnimationFactory(
		"ANIM",
		[frame(), frame(), frame(), frame()],
		[new CycleEntry(2, 0), new CycleEntry(2, 2)],
		[0, 1, 2, 3],
	);

// ── Tile (Tile.h) ───────────────────────────────────────────────────────────

test("Tile GetAnimation selects tileIndex with slot-0 fallback (Tile.h:28–38)", () => {
	const a1 = new Animation([frame()], 15);
	const a2 = new Animation([frame()], 15);
	const t = new Tile(a1, a2);
	assert.equal(t.getAnimation(), a1, "tileIndex 0");
	t.tileIndex = 1;
	assert.equal(t.getAnimation(), a2);
	assert.equal(t.getAnimation(0), a1, "indexed overload");
	const single = new Tile(a1);
	single.tileIndex = 1; // slot 1 empty → fallback to slot 0
	assert.equal(single.getAnimation(), a1);
});

// ── AreaAnimation flags / height ────────────────────────────────────────────

test("AreaAnimationFlags values + GetHeight Background priority (AreaAnimation.h:23–44, .cpp:114)", () => {
	assert.equal(AreaAnimationFlags.Active, 1);
	assert.equal(AreaAnimationFlags.Background, 0x100);
	assert.equal(AreaAnimationFlags.AllCycles, 0x200);
	assert.equal(AreaAnimationFlags.Mirror, 0x800);
	assert.equal(ANI_PRI_BACKGROUND, -9999);
	const aa = new AreaAnimation();
	aa.height = 50;
	assert.equal(aa.getHeight(), 50);
	aa.flags |= AreaAnimationFlags.Background;
	assert.equal(aa.getHeight(), ANI_PRI_BACKGROUND);
});

// ── AreaAnimation.Schedule ──────────────────────────────────────────────────

test("Schedule requires Active and matches appearance bits (AreaAnimation.cpp:114–122)", () => {
	const aa = new AreaAnimation();
	aa.appearance = 0xffffffff;
	assert.equal(aa.schedule(1000), false, "inactive → false");
	aa.flags |= AreaAnimationFlags.Active;
	assert.equal(aa.schedule(1000), true, "all bits set");
	aa.appearance = 0;
	assert.equal(aa.schedule(1000), false, "no bits set");
});

// ── AreaAnimation.InitAnimation ─────────────────────────────────────────────

test("InitAnimation builds one piece per sequence, gameAnimation set (AreaAnimation.cpp:51–105)", () => {
	const aa = new AreaAnimation(null, { getFactoryResource: () => makeFactory() });
	aa.BAM = "ANIM";
	aa.flags = AreaAnimationFlags.Active;
	aa.sequence = 1;
	aa.initAnimation();
	assert.equal(aa.animation.length, 1);
	const piece = aa.animation[0];
	assert.equal(piece.getFrameCount(), 2, "cycle 1 has 2 frames");
	assert.equal(piece.gameAnimation, true);
	assert.ok(piece.flags & AnimationFlags.Active, "Active carried through the union");
});

test("InitAnimation AllCycles expands every cycle (AreaAnimation.cpp:87–100)", () => {
	const aa = new AreaAnimation(null, { getFactoryResource: () => makeFactory() });
	aa.BAM = "ANIM";
	aa.flags = AreaAnimationFlags.Active | AreaAnimationFlags.AllCycles;
	aa.initAnimation();
	assert.equal(aa.animation.length, 2);
});

test("InitAnimation Mirror flips the piece frames (AreaAnimation.cpp:80–82)", () => {
	const aa = new AreaAnimation(null, { getFactoryResource: () => makeFactory() });
	aa.BAM = "ANIM";
	aa.flags = AreaAnimationFlags.Active | AreaAnimationFlags.Mirror;
	aa.initAnimation();
	const sprite = aa.animation[0].getFrame(0);
	assert.ok(sprite.renderFlags & BlitFlags.MIRRORX);
});

test("InitAnimation without a factory is a no-op (AreaAnimation.cpp:53–57)", () => {
	const aa = new AreaAnimation(null, { getFactoryResource: () => null });
	aa.BAM = "MISSING";
	aa.initAnimation();
	assert.equal(aa.animation.length, 0);
});

// ── AreaAnimation.SetPalette / DrawingRegion ────────────────────────────────

test("SetPalette sets the flag and loads the palette (AreaAnimation.cpp:107–112)", () => {
	const pal = { id: "pal" };
	const aa = new AreaAnimation(null, { getPalette: () => pal });
	aa.setPalette("PAL01");
	assert.ok(aa.flags & AreaAnimationFlags.Palette);
	assert.equal(aa.PaletteRef, "PAL01");
	assert.equal(aa.palette, pal);
});

test("DrawingRegion expands by each animation area offset by Pos (AreaAnimation.cpp:129–142)", () => {
	const aa = new AreaAnimation(null, { getFactoryResource: () => makeFactory() });
	aa.BAM = "ANIM";
	aa.flags = AreaAnimationFlags.Active | AreaAnimationFlags.AllCycles;
	aa.Pos = { x: 100, y: 200 };
	aa.initAnimation();
	const r = aa.drawingRegion();
	assert.ok(r.w > 0 && r.h > 0, "region encompasses the animation areas");
});

// ── AreaAnimation.Update / Draw ─────────────────────────────────────────────

test("Update syncs a Sync-flagged first animation to the master (AreaAnimation.cpp:164–183)", () => {
	const opts = { getFactoryResource: () => makeFactory() };
	const master = new AreaAnimation(null, opts);
	master.BAM = "ANIM";
	master.flags = AreaAnimationFlags.Active;
	master.initAnimation();
	master.animation[0].setFrame(1);

	const aa = new AreaAnimation(null, opts);
	aa.BAM = "ANIM";
	aa.flags = AreaAnimationFlags.Active;
	aa.initAnimation();
	aa.animation[0].flags |= AnimationFlags.Sync;
	aa.update(master);
	assert.equal(
		aa.animation[0].frameIdx,
		master.animation[0].frameIdx % aa.animation[0].getFrameCount(),
	);
});

test("Draw applies transparency and dispatches to the video driver (AreaAnimation.cpp:144–162)", () => {
	const blits = [];
	const aa = new AreaAnimation(null, {
		getFactoryResource: () => makeFactory(),
		videoDriver: { blitGameSpriteWithPalette: (...args) => blits.push(args) },
	});
	aa.BAM = "ANIM";
	aa.flags = AreaAnimationFlags.Active;
	aa.transparency = 55;
	aa.initAnimation();
	const tint = { r: 255, g: 255, b: 255, a: 0 };
	aa.draw(new Region(0, 0, 640, 480), tint, BlitFlags.NONE);
	assert.equal(tint.a, 200, "255 - transparency");
	assert.equal(blits.length, 1);
	assert.ok(blits[0][3] & BlitFlags.ALPHA_MOD);
});

test("copyFrom copies fields and re-inits (AreaAnimation.cpp:17–44)", () => {
	const opts = { getFactoryResource: () => makeFactory() };
	const src = new AreaAnimation(null, opts);
	src.BAM = "ANIM";
	src.flags = AreaAnimationFlags.Active;
	src.sequence = 1;
	src.height = 30;
	src.unknown48 = 99;
	src.initAnimation();
	const dst = new AreaAnimation(src, opts);
	assert.equal(dst.BAM, "ANIM");
	assert.equal(dst.height, 30);
	assert.equal(dst.unknown48, 99, "AREAFILM-1: the size of a film goes into the next save");
	// Upstream quirk kept: operator= copies animation, then InitAnimation's
	// non-AllCycles branch push_backs without clearing → 1 copied + 1 appended.
	assert.equal(dst.animation.length, 2, "copied piece + re-init appended piece");
});
