// SPDX-License-Identifier: GPL-2.0-or-later
// TooltipBackground / Tooltip geometry (Tooltip.cpp:13–128), pinned headlessly.
// Sprites mimic BG2 TOOLSCRL (probed on EE data): paper pos(96,24) 182x46,
// left curl pos(0,24) 15x48, right curl pos(7,24) 15x48.

import assert from "node:assert/strict";
import test from "node:test";
import { Tooltip, TooltipBackground } from "../src/core/GUI/Tooltip.js";
import { Point, Region, Size } from "../src/core/Region.js";

const sprite = (name, x, y, w, h) => ({
	name,
	Frame: { x, y, w, h, origin: new Point(x, y), size: new Size(w, h) },
});

function fakeVideo() {
	const blits = [];
	const clips = [];
	return {
		blits,
		clips,
		blitSprite(spr, p, clip) {
			blits.push({ name: spr.name, p, clip });
		},
		setScreenClip(c) {
			clips.push(c);
		},
	};
}

test("TooltipBackground draws the paper under the curls and clips the text (Tooltip.cpp:47–80)", () => {
	const paper = sprite("paper", 96, 24, 182, 46);
	const left = sprite("left", 0, 24, 15, 48);
	const right = sprite("right", 7, 24, 15, 48);
	const bg = new TooltipBackground(paper, left, right);
	bg.setMargin(5);
	bg.setAnimationSpeed(10);
	// The ctor Resets before the speed lands (Interface.cpp:1539–1541), so the
	// background starts fully rolled open (:22–30 → 9999) until Tooltip::SetText
	// re-resets it (:99).
	assert.equal(bg.animationPos, 9999);
	new Tooltip("x", { stringSize: () => new Size(0, 0), print: () => {} }, {}, bg);
	assert.equal(bg.animationPos, 15 + 15, "SetText resets to the curled start (:99)");

	const video = fakeVideo();
	const startPos = bg.animationPos;
	// a tooltip text region of 44x26 at (178, 87)
	const textr = new Region(new Point(178, 87), new Size(44, 26));
	bg.draw(video, textr);

	// rect = text + 2*margin, shifted left by margin; dp = center − animPos/2
	const rectW = 44 + 10;
	const dpX = 178 - 5 + Math.trunc(rectW / 2) - Math.trunc(30 / 2);
	const [paperBlit, leftBlit, rightBlit] = video.blits;
	assert.equal(paperBlit.name, "paper");
	// paper raster lands at dp.x + Frame.x + 3, clipped from dp.x + leftW (:57–60)
	assert.equal(leftBlit.p.x, dpX);
	assert.equal(rightBlit.p.x, dpX + startPos - 1);
	const clip = paperBlit.clip;
	assert.equal(clip.x, dpX + 15);
	assert.equal(clip.w, startPos + 1 - 15 - 15);

	// unroll advances and clamps at min(MaxTextSize, region) + curls (:75–79)
	const maxw = Math.min(bg.maxTextSize().w, rectW) + 15 + 15;
	for (let i = 0; i < 40; i++) bg.draw(video, textr);
	assert.equal(bg.animationPos, maxw);

	// at the fully unrolled state the right curl overlaps the paper's clipped
	// edge: its raster starts at p.x − Frame.x (:64–66).
	video.blits.length = 0;
	bg.draw(video, textr);
	const steady = video.blits;
	const steadyClip = steady[0].clip;
	// dp slides as the paper unrolls: dp.x = rect.x + rect.w/2 − animPos/2
	const steadyDp = 178 - 5 + Math.trunc(rectW / 2) - Math.trunc(maxw / 2);
	assert.equal(steady[2].p.x, steadyDp + maxw - 1);
	// TOOLSCRL's right curl (xpos 7) lands 6px past the paper's clipped edge —
	// upstream math (Tooltip.cpp:64–66) leaves this seam; the paper's own edge
	// pixels are transparent there. A seam override is polish, not this port.
	assert.equal(steady[2].p.x - right.Frame.x, steadyClip.x + steadyClip.w + 6);
});

test("Tooltip centers text and keeps the background clip (Tooltip.cpp:89–126)", () => {
	const paper = sprite("paper", 96, 24, 182, 46);
	const bg = new TooltipBackground(
		paper,
		sprite("left", 0, 24, 15, 48),
		sprite("right", 7, 24, 15, 48),
	);
	bg.setMargin(5);
	const printed = [];
	const video = {
		blitSprite() {},
		setScreenClip() {},
	};
	const font = {
		stringSize: () => new Size(44, 26),
		print: (rgn, text, align) => printed.push({ rgn, text, align }),
	};
	const tt = new Tooltip("CLERIC\n56/56", font, { fg: {}, bg: {} }, bg);
	tt.draw(video, new Point(200, 100));
	assert.equal(printed.length, 1);
	// centered at pos, then the paper height re-centers vertically (:107–126)
	assert.equal(printed[0].rgn.x, 200 - 22);
	assert.equal(printed[0].rgn.h, bg.maxTextSize().h);
	assert.equal(printed[0].rgn.y, 100 - Math.trunc(bg.maxTextSize().h / 2));
});
