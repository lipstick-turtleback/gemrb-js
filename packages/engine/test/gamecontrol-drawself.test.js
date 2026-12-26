// GameControl::DrawSelf (GameControl.cpp:577–623) and DrawTrackingArrows (:424–440):
// outlines + fog-updating drawMap, alt-mod debug bits, hover arrow, selection rect,
// on-screen text countdown, and tracking arrows around the tracked actor.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack, ColorGreen } from "@gemrb-js/formats/core/RGBAColor.js";
import { setModState } from "../src/core/GUI/EventMgr.js";
import { DF, GameControl } from "../src/core/GUI/GameControl.js";

function mkGc(extra = {}) {
	const gc = new GameControl(new Region(), extra);
	gc.viewport = new Region(10, 20, 100, 50);
	const arrows = [];
	gc.drawArrowMarker = (p, color) => arrows.push({ p, color });
	gc.arrows = arrows;
	return gc;
}

test("DrawSelf draws the map through the fog renderer and clears outlines state", () => {
	const calls = [];
	const map = { drawMap: (vp, fog, flags) => calls.push({ vp, fog, flags }) };
	const gc = mkGc({ game: { getCurrentArea: () => map }, fogRenderer: { tag: "fog" } });
	gc.outlineInfoPoints = () => {};
	gc.outlineDoors = () => {};
	gc.outlineContainers = () => {};
	gc.drawSelf(null, new Region(0, 0, 100, 50));
	assert.equal(calls.length, 1);
	assert.equal(calls[0].fog.tag, "fog");
	assert.equal(calls[0].flags, 0);
	assert.equal(calls[0].vp.origin.x, 10);
});

test("ALT mod adds DEBUG_SHOW_CONTAINERS|DOORS (:571–574)", () => {
	const calls = [];
	const map = { drawMap: (vp, fog, flags) => calls.push(flags) };
	const gc = mkGc({ game: { getCurrentArea: () => map } });
	gc.outlineInfoPoints = () => {};
	gc.outlineDoors = () => {};
	gc.outlineContainers = () => {};
	setModState(4, true); // GEM_MOD_ALT
	try {
		gc.drawSelf(null, new Region());
	} finally {
		setModState(4, false);
	}
	assert.equal(calls[0], 0x02 | 0x04);
});

test("hover arrow only while scripts run (:581–585)", () => {
	const gc = mkGc({ game: { getCurrentArea: () => ({ drawMap: () => {} }) } });
	gc.lastActorID = 7;
	gc.getLastActor = () => ({ Pos: new Point(30, 40) });
	gc.DialogueFlags = 0; // the ctor starts paused (GameControl.cpp:2766 FlagsChanged)
	gc.drawSelf(null, new Region());
	assert.equal(gc.arrows.length, 1);
	assert.equal(gc.arrows[0].color, ColorGreen);
	gc.arrows.length = 0;
	gc.DialogueFlags = DF.FREEZE_SCRIPTS;
	gc.drawSelf(null, new Region());
	assert.equal(gc.arrows.length, 0);
});

test("selection rect is drawn in viewport space (:587–593)", () => {
	const rects = [];
	const gc = mkGc({
		game: { getCurrentArea: () => ({ drawMap: () => {} }) },
		video: { init: () => 0, drawRect: (r, c) => rects.push({ r, c }) },
	});
	gc.isSelectionRect = true;
	gc.selectionRect = () => new Region(40, 60, 30, 20);
	gc.drawSelf(gc.services.video, new Region());
	assert.deepEqual(
		{ x: rects[0].r.x, y: rects[0].r.y, w: rects[0].r.w, h: rects[0].r.h },
		{
			x: 30,
			y: 40,
			w: 30,
			h: 20,
		},
	);
	assert.equal(rects[0].c, ColorGreen);
});

test("on-screen DisplayText counts down, then clears (:595–605)", () => {
	const gc = mkGc({
		game: { getCurrentArea: () => ({ drawMap: () => {} }) },
		hasFeature: (f) => f === GFFlags.ONSCREEN_TEXT,
		displaymsg: { getColor: () => ColorBlack },
	});
	gc.DisplayText = "hello";
	gc.DisplayTextTime = 2;
	gc.DialogueFlags = 0;
	gc.drawSelf(null, new Region());
	assert.equal(gc.DisplayTextTime, 1);
	gc.drawSelf(null, new Region());
	assert.equal(gc.DisplayTextTime, 0);
	gc.drawSelf(null, new Region());
	assert.equal(gc.DisplayText, ""); // SetDisplayText(u"", 0)
});

test("DrawTrackingArrows: arrows around the tracked actor (:424–440)", () => {
	const monsters = [
		{ Pos: new Point(5, 5), isInExtendedParty: () => false, getStat: () => 0 },
		{ Pos: new Point(9, 9), isInExtendedParty: () => true, getStat: () => 0 },
		{ Pos: new Point(11, 11), isInExtendedParty: () => false, getStat: (s) => (s === 195 ? 1 : 0) },
	];
	const map = {
		drawMap: () => {},
		getActorByGlobalID: () => ({ Pos: new Point(0, 0) }),
		getAllActorsInRadius: () => monsters,
	};
	const gc = mkGc({ game: { getCurrentArea: () => map } });
	gc.trackerID = 1;
	gc.distance = 200;
	gc.drawTrackingArrows();
	assert.equal(gc.arrows.length, 1); // party member + IE_NOTRACKING skipped
	assert.equal(gc.arrows[0].color, ColorBlack);
	assert.equal(gc.arrows[0].p.x, 5);
});

test("DrawTrackingArrows clears a stale tracker id (:439)", () => {
	const map = {
		drawMap: () => {},
		getActorByGlobalID: () => null,
		getAllActorsInRadius: () => [],
	};
	const gc = mkGc({ game: { getCurrentArea: () => map } });
	gc.trackerID = 99;
	gc.drawTrackingArrows();
	assert.equal(gc.trackerID, 0);
	assert.equal(gc.arrows.length, 0);
});
