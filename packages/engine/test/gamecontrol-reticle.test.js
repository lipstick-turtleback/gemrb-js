// GameControl::DrawTargetReticle geometry (GameControl.cpp:317–380) and
// DrawTargetReticles (:390–413): quadrant points with the shimmer offset, eight
// segment lines to the center, waypoint + destination reticles in viewport space.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { globalColorCycle } from "../src/core/GUI/GUIAnimation.js";

function mkVideo() {
	const points = [];
	const lines = [];
	return {
		points,
		lines,
		drawPoint: (p, c) => points.push({ p, c }),
		drawLine: (a, b, c) => lines.push({ a, b, c }),
	};
}

test("reticle draws quadrant points and exactly eight segment lines", () => {
	const video = mkVideo();
	globalColorCycle.step = 4; // offset = 4 >> 1 = 2
	const gc = new GameControl(new Region(), { video });
	const p = new Point(40, 30);
	gc.drawTargetReticle(5, { r: 0, g: 255, b: 0, a: 255 }, p);
	assert.ok(video.points.length >= 4, "side-segment points drawn");
	assert.equal(video.lines.length, 8, "4 side + 4 top/bottom lines (:354–370)");
	// every line ends at the center plus a shimmer offset
	for (const l of video.lines) {
		const near = (pt) => Math.abs(pt.x - 40) <= 2 && Math.abs(pt.y - 30) <= 2;
		assert.ok(
			near(l.a) || near(l.b),
			`line ${JSON.stringify(l.a)}→${JSON.stringify(l.b)} touches the center`,
		);
	}
	globalColorCycle.step = 0;
});

test("the actor variant blends overColor when hovering (:382–388)", () => {
	const video = mkVideo();
	const gc = new GameControl(new Region(), { video });
	globalColorCycle.step = 4; // Blend(over, selected) at step 4 → midpoint (:385)
	const actor = {
		circleSize2Radius: () => 4,
		selectedColor: { r: 0, g: 200, b: 0, a: 255 },
		overColor: { r: 200, g: 0, b: 0, a: 255 },
		Over: true, // Selectable::Over (GameControl.cpp:401, GCF-4)
	};
	gc.drawTargetReticleForActor(actor, new Point(20, 20));
	assert.equal(video.points[0].c.r, 100);
	assert.equal(video.points[0].c.g, 100);
	globalColorCycle.step = 0;
});

test("DrawTargetReticles: waypoints then the destination (:396–412)", () => {
	const video = mkVideo();
	const actor = {
		shouldDrawReticle: () => true,
		getPath: () => [
			{ point: new Point(60, 60), waypoint: true },
			{ point: new Point(70, 70), waypoint: false },
		],
		Destination: new Point(70, 70),
		circleSize2Radius: () => 5,
		selectedColor: { r: 0, g: 0, b: 0, a: 255 },
		over: false,
	};
	const gc = new GameControl(new Region(), {
		video,
		game: { selected: [actor] },
	});
	gc.viewport = new Region(10, 10, 100, 100); // the host's ResizeViewport result
	gc.drawTargetReticles();
	const near = (pt, cx, cy) => Math.abs(pt.x - cx) <= 2 && Math.abs(pt.y - cy) <= 2;
	// one reticle per waypoint (60-10,60-10) plus the destination (70-10,70-10)
	const centers = video.lines.filter((l) => near(l.b, 50, 50)).length;
	assert.ok(centers >= 4, "waypoint reticle at viewport-space (50,50)");
	const dest = video.lines.filter((l) => near(l.b, 60, 60)).length;
	assert.ok(dest >= 4, "destination reticle at (60,60)");
});

test("DrawTargetReticles skips actors that opt out (:397–398)", () => {
	const video = mkVideo();
	const gc = new GameControl(new Region(0, 0, 100, 100), {
		video,
		game: {
			selected: [
				{ shouldDrawReticle: () => false, Destination: new Point(5, 5), getPath: () => [] },
			],
		},
	});
	gc.drawTargetReticles();
	assert.equal(video.lines.length, 0);
});
