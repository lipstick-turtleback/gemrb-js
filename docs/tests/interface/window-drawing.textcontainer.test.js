// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/window-drawing.md § "ContentContainer / TextContainer":
// the margin law in `ContentContainer::WillDraw` (TextContainer.cpp:293–313). The page's point is
// that the four edges do not move the same way — left pushes and shrinks, **right grows** when the
// gap is smaller than `margin.right` (`:305`, `sc.w += margin.right - diff`), and the vertical
// edges only shift. That asymmetry is what a re-implementation gets wrong, and it is why the
// three fixups below are literals rather than a replay of the port's own arithmetic.
import assert from "node:assert/strict";
import { test } from "node:test";

import { ContentContainer } from "../../../packages/engine/src/core/GUI/TextSystem/TextContainer.js";
import { Region } from "../../../packages/engine/src/core/Region.js";

/** A video seam that records the clip `willDraw` installs, and nothing else. */
function recorder() {
	const clips = [];
	return {
		clips,
		setScreenClip: (clip) => clips.push([clip.x, clip.y, clip.w, clip.h]),
	};
}

test("the left edge pushes and shrinks; the right edge grows the clip", () => {
	const container = new ContentContainer(new Region(0, 0, 200, 100));
	container.setMargin({ top: 2, right: 8, bottom: 2, left: 4 });

	const video = recorder();
	// drawFrame (10,10,100,50), incoming clip (0,0,112,50).
	// left: diff = 0 - 10 = -10 < 4 → x += 14 → 14, w -= 14 → 98.
	// right: diff = (10 + 100) - (0 + 112) = -2 < 8 → w += 8 - (-2) = 10 → 108 (it GREW).
	// vertical: the clip's own y is 0, so y += 2 and h -= 4 (the drawFrame origin is not added).
	container.willDraw(video, new Region(10, 10, 100, 50), new Region(0, 0, 112, 50));
	assert.deepEqual(video.clips, [[14, 2, 108, 46]]);
	assert.ok(video.clips[0][2] > 98, "the right-edge fixup widened the clip past the left fixup");
});

test("a right gap of at least margin.right leaves the width alone", () => {
	const container = new ContentContainer(new Region(0, 0, 200, 100));
	container.setMargin({ top: 0, right: 8, bottom: 0, left: 0 });

	const first = recorder();
	// drawFrame (10,10,100,50) ends at 110; the clip ends at 100, so diff = 10 >= 8 → no change.
	container.willDraw(first, new Region(10, 10, 100, 50), new Region(10, 10, 90, 50));
	assert.deepEqual(first.clips, [[10, 10, 90, 50]], "a gap wider than margin.right is left as is");

	const second = recorder();
	// The clip ends at 108, so diff = 110 - 108 = 2 < 8 → w += 6 → 104.
	container.willDraw(second, new Region(10, 10, 100, 50), new Region(10, 10, 98, 50));
	assert.deepEqual(second.clips, [[10, 10, 104, 50]], "w 98 + (8 - 2)");
});

test("DidDraw restores the incoming clip, not the narrowed one", () => {
	const container = new ContentContainer(new Region(0, 0, 200, 100));
	container.setMargin({ top: 2, right: 8, bottom: 2, left: 4 });
	const video = recorder();
	const clip = new Region(0, 0, 112, 50);
	container.willDraw(video, new Region(10, 10, 100, 50), clip);
	container.didDraw(video, new Region(10, 10, 100, 50), clip);
	assert.deepEqual(video.clips.at(-1), [0, 0, 112, 50]);
});
