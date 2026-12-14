// SPDX-License-Identifier: GPL-2.0-or-later
// Button picture clipping (Button.cpp:152–182) — the law a wrong sentence used
// to state backwards: `overlayHeight` comes from the PICTURE's height, not the
// button's (:162–167), while the second blit clips to that height at `picPos`
// on the horizontal path (:175–176) and at `Frame.origin + r.origin` on the
// vertical one (:178–180). Player-visible: a paperdoll/description picture with
// `Clipping` 0.25 must show its bottom 75% of rows inside the picture box.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Button, ButtonFlags } from "../../../packages/engine/src/core/GUI/Button.js";
import { ViewFlags } from "../../../packages/engine/src/core/GUI/View.js";
import { BitOp, GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Region } from "../../../packages/engine/src/core/Region.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";

const sprite = (w, h, x = 0, y = 0) => ({
	Frame: { x, y, w, h },
	hasTransparency: () => true,
});

const fakeVideo = () => ({
	blits: [],
	tinted: [],
	blitSprite(spr, p, clip, flags) {
		this.blits.push({
			spr,
			x: p.x,
			y: p.y,
			clip: clip ? { x: clip.x, y: clip.y, w: clip.w, h: clip.h } : null,
			flags,
		});
	},
	blitGameSprite(spr, p, flags, tint) {
		this.tinted.push({ spr, x: p.x, y: p.y, flags, tint });
	},
});

/** 100x60 button at (10,20) with a 40x20 picture whose own Frame is offset (2,3). */
const button = (flags, clipping) => {
	const b = new Button(new Region(10, 20, 100, 60));
	b.window = { manager: { services: { hasFeature: () => false } } };
	const pic = sprite(40, 20, 2, 3);
	b.setPicture(pic);
	b.setPictureClipping(clipping);
	b.setFlags(ButtonFlags.PICTURE | flags, BitOp.OR);
	return b;
};

test("HORIZONTAL clipping sizes the overlay from the picture and clips at picPos (Button.cpp:162–176)", () => {
	const b = button(ButtonFlags.HORIZONTAL, 0.25);
	const video = fakeVideo();
	b.drawSelf(video, new Region(10, 20, 100, 60), null);

	// picPos = (100/2 - 40/2 + 10, 60/2 - 20/2 + 20) = (40,40), then + Frame(2,3).
	assert.equal(video.tinted.length, 1, "the full picture is tinted once");
	assert.deepEqual(
		[video.tinted[0].x, video.tinted[0].y, video.tinted[0].flags],
		[42, 43, BlitFlags.COLOR_MOD],
	);
	// overlayHeight = trunc(20 * 0.75) = 15, so the bottom 20-15 = 5 rows show.
	assert.equal(video.blits.length, 1);
	assert.deepEqual(
		[video.blits[0].x, video.blits[0].y, video.blits[0].clip],
		[42, 43, { x: 42, y: 43, w: 40, h: 5 }],
		"clip starts at picPos: Frame.origin is NOT added on the horizontal path",
	);
	assert.equal(video.blits[0].flags, BlitFlags.NONE);
});

test("a button-height overlay would show nothing; the picture height drives it (Button.cpp:162–167)", () => {
	// The old page claimed `frame.h * (1 - clipping)` = 60 * 0.75 = 45, clamped to
	// picture.h = 20, i.e. buttonHeight 0 — the picture would vanish.
	const b = button(ButtonFlags.HORIZONTAL, 0.25);
	const video = fakeVideo();
	b.drawSelf(video, new Region(10, 20, 100, 60), null);
	assert.equal(video.blits[0].clip.h, 5, "5 rows, not 0");

	// Clipping 0 -> the whole picture is overlay: the clip is clamped to picture.h.
	const full = button(ButtonFlags.HORIZONTAL, 0);
	const v2 = fakeVideo();
	full.drawSelf(v2, new Region(10, 20, 100, 60), null);
	assert.equal(v2.blits[0].clip.h, 0, "buttonHeight = 20 - 20");
});

test("the vertical path scales the width and adds Frame.origin to the blit (Button.cpp:178–180)", () => {
	const b = button(ButtonFlags.NONE, 0.5);
	const video = fakeVideo();
	b.drawSelf(video, new Region(10, 20, 100, 60), null);
	assert.equal(video.tinted.length, 0, "no overlay pass on the vertical path");
	// picPos is NOT shifted on this path: r = (40,40,trunc(40*0.5),20), and only the
	// blit position adds Frame.origin (2,3) -> (42,43). The clip stays r.
	assert.deepEqual(
		[video.blits[0].x, video.blits[0].y, video.blits[0].clip],
		[42, 43, { x: 40, y: 40, w: 20, h: 20 }],
		"r.w = trunc(40 * 0.5); only the blit origin adds Frame.origin",
	);
});

test("a disabled button without GREY_DISABLED_CONTROLS tints the picture with SEPIA (Button.cpp:112–121)", () => {
	const b = button(ButtonFlags.NONE, 0.5);
	b.setFlags(ViewFlags.Disabled, BitOp.OR);
	const video = fakeVideo();
	b.drawSelf(video, new Region(10, 20, 100, 60), null);
	assert.equal(video.blits[0].flags & BlitFlags.SEPIA, BlitFlags.SEPIA);

	// With the feature on, the base image takes GREY instead and the picture keeps NONE.
	const grey = button(ButtonFlags.NONE, 0.5);
	grey.window = {
		manager: { services: { hasFeature: (f) => f === GFFlags.GREY_DISABLED_CONTROLS } },
	};
	grey.setFlags(ViewFlags.Disabled, BitOp.OR);
	const v2 = fakeVideo();
	grey.drawSelf(v2, new Region(10, 20, 100, 60), null);
	assert.equal(v2.blits[0].flags & BlitFlags.SEPIA, 0, "no sepia on the feature path");
	assert.equal(
		v2.blits[0].flags & BlitFlags.GREY,
		BlitFlags.GREY,
		"the shared bf greys the picture too",
	);
});
