// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/control-drawing.md § "MapControl::DrawSelf — the minimap
// (MapControl.cpp:139–198)": the draw order (black frame fill, `SmallMap` blit, fog unless the
// debug flag suppresses it, the viewport outline, one ellipse per party member, then one marker
// per visible note), the two ellipse sizes (6x4 party, 12x10 note) and the reverse party loop
// (`while (i--)`). The control census is `control-drawing.census.test.js`.
import assert from "node:assert/strict";
import { test } from "node:test";

import { MapControl, MapNoteState } from "../../../packages/engine/src/core/GUI/MapControl.js";
import { MapDebugFlags } from "../../../packages/engine/src/core/Map.js";
import { Point, Region, Size } from "../../../packages/engine/src/core/Region.js";
import {
	ColorBlack,
	ColorGreen,
	ColorGreenDark,
} from "../../../packages/engine/src/core/RGBAColor.js";

/** A video seam that records the calls a `DrawSelf` makes, in order. */
function recordingVideo() {
	const calls = [];
	return {
		calls,
		drawRect(rgn, color, fill) {
			calls.push({ op: fill ? "fill" : "outline", rgn: [rgn.x, rgn.y, rgn.w, rgn.h], color });
		},
		blitSprite(sprite, pos) {
			calls.push({ op: "blit", sprite: sprite.name, pos: [pos.x, pos.y] });
		},
		drawPoints(points, color) {
			calls.push({ op: "points", count: points.length / 2, color });
		},
		drawEllipse(rgn, color) {
			calls.push({ op: "ellipse", rgn: [rgn.x, rgn.y, rgn.w, rgn.h], color });
		},
	};
}

const sheet = (name, w, h) => ({
	name,
	Frame: { x: 0, y: 0, w, h, origin: new Point(), size: new Size(w, h) },
});

/**
 * A minimap control over a 100x80 map on a 60x40 MOS inside a 100x80 frame at (10, 20), so
 * `mosRgn` is (30, 40, 60, 40) — every coordinate below is that arithmetic, not the port's.
 */
function minimap({
	debugFlags = 0,
	notes = [],
	mapFlags = null,
	value = MapNoteState.VIEW_NOTES,
} = {}) {
	const mos = sheet("mos", 60, 40);
	const pcs = [
		{ Pos: new Point(50, 40), Selected: true },
		{ Pos: new Point(0, 0), Selected: false },
	];
	const area = {
		SmallMap: mos,
		getSize: () => new Size(100, 80),
		isExplored: (p) => p.x < 50, // the left half of the map is explored
		hasActor: () => true,
		getMapNoteCount: () => notes.length,
		getMapNote: (i) => notes[i],
	};
	const game = {
		getCurrentArea: () => area,
		getPartySize: () => pcs.length,
		getPC: (i) => pcs[i],
	};
	const services = {
		getGame: () => game,
		getDebugFlags: () => debugFlags,
		getGameControl: () => ({ getViewport: () => new Region(0, 0, 50, 40) }),
		hasFeature: () => false,
	};
	const control = new MapControl(new Region(10, 20, 100, 80), mapFlags, services);
	control.setValue(value);
	return control;
}

test("MapControl::DrawSelf draws the minimap in the oracle's order (MapControl.cpp:139–198)", () => {
	const note = {
		Pos: new Point(20, 10),
		color: 0,
		readonly: true,
		getColor: () => ColorGreen,
	};
	const control = minimap({ notes: [note] });
	const video = recordingVideo();
	// View::Draw runs WillDraw first; that is where mosRgn is centred (MapControl.cpp:100–120).
	const frame = new Region(10, 20, 100, 80);
	control.willDraw(video, frame, null);
	control.drawSelf(video, frame, null);
	const ops = video.calls.map((call) => call.op);
	assert.deepEqual(ops, ["fill", "blit", "points", "outline", "ellipse", "ellipse", "ellipse"]);
	// 1. the black frame fill, over the control's own draw frame
	assert.deepEqual(video.calls[0].rgn, [10, 20, 100, 80]);
	assert.equal(video.calls[0].color, ColorBlack);
	// 2. the SmallMap blit, at the centred mosRgn origin: (10 + 50 − 30, 20 + 40 − 20)
	assert.deepEqual(video.calls[1].pos, [30, 40]);
	// 3. fog, one batched point run in black
	assert.equal(video.calls[2].color, ColorBlack);
	// 4. the viewport outline: (0,0,50,40) in game pixels scaled onto the MOS, plus its origin
	assert.deepEqual(video.calls[3].rgn, [30, 40, 30, 20]);
	assert.equal(video.calls[3].color, ColorGreen);
	// 5. party ellipses, 6x4 centred on convertPointFromGame(Pos). The loop is
	// `while (i--)` (MapControl.cpp:159–168), so the party is painted back to front:
	// PC 1 at (0,0) → (27,38) dark, then selected PC 0 at (50,40) → (57,58) green.
	assert.deepEqual(video.calls[4].rgn, [27, 38, 6, 4]);
	assert.equal(video.calls[4].color, ColorGreenDark);
	assert.deepEqual(video.calls[5].rgn, [57, 58, 6, 4]);
	assert.equal(video.calls[5].color, ColorGreen);
	// 6. no mapFlags BAM, so the note is a 12x10 ellipse at its own colour
	assert.deepEqual(video.calls[6].rgn, [36, 40, 12, 10]);
	assert.equal(video.calls[6].color, ColorGreen);
});

test("the fog pass is suppressed by the debug flag, and NO_NOTES hides the notes", () => {
	const hidden = minimap({ debugFlags: MapDebugFlags.SHOW_FOG_UNEXPLORED });
	const video = recordingVideo();
	hidden.willDraw(video, new Region(10, 20, 100, 80), null);
	hidden.drawSelf(video, new Region(10, 20, 100, 80), null);
	assert.equal(
		video.calls.some((call) => call.op === "points"),
		false,
		"DEBUG_SHOW_FOG_UNEXPLORED: the fog pass is skipped (MapControl.cpp:151–152)",
	);

	const note = { Pos: new Point(20, 10), readonly: true, getColor: () => ColorGreen };
	const quiet = minimap({ notes: [note], value: MapNoteState.NO_NOTES });
	const v2 = recordingVideo();
	quiet.willDraw(v2, new Region(10, 20, 100, 80), null);
	quiet.drawSelf(v2, new Region(10, 20, 100, 80), null);
	assert.equal(
		v2.calls.filter((call) => call.op === "ellipse").length,
		2,
		"NO_NOTES: the two party ellipses only (MapControl.cpp:172)",
	);

	// An unexplored read-only note is skipped (PST draws user notes regardless, :177–182).
	const unseen = minimap({
		notes: [{ Pos: new Point(90, 70), readonly: true, getColor: () => ColorGreen }],
	});
	const v3 = recordingVideo();
	unseen.willDraw(v3, new Region(10, 20, 100, 80), null);
	unseen.drawSelf(v3, new Region(10, 20, 100, 80), null);
	assert.equal(v3.calls.filter((call) => call.op === "ellipse").length, 2);
});
