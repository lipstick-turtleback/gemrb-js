// r1576 — verify UpdateDrawingRegion (Actor.cpp:8606–8662) in Actor.js against upstream:
// box starts as Region(Pos, Size(0,0)); each stance anim/shadow part expands it with the
// current frame's Frame rect re-based to Pos (partBBox.x = Pos.x − frame.x, same y);
// box.y −= elevation; SetBBox(box); each IE_MIRRORIMAGES entry expands by the BBox copy
// offset 3·Orientd[MirrorImageLocation[i]]; STATE_BLUR expands by BBox offset
// −3·trunc(Orientd[face]·movementRate/20); each vfxQueue entry expands by its drawingRegion,
// raised by the middle of the body when IE_VVC_HEIGHT (upstream: BBox.h; BODYMIDDLE-1); the result becomes drawingRegion.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE_VVC } from "../src/core/ScriptedAnimation.js";
import { Actor, Color, IE, Region } from "../src/index.js";

const OrientdX = [0, -4, -7, -9, -10, -9, -7, -4, 0, 4, 7, 9, 10, 9, 7, 4];
const OrientdY = [10, 9, 7, 4, 0, -4, -7, -9, -10, -9, -7, -4, 0, 4, 7, 9];
const MirrorImageLocation = [4, 12, 8, 0, 6, 14, 10, 2];

function mkActor({
	pos = { x: 100, y: 200 },
	anim = [],
	shadow = [],
	elevation = 0,
	mirror = 0,
	blur = false,
	moveRate = 9,
	face = 0,
	vfx = [],
} = {}) {
	const a = new Actor({});
	a.Pos = pos;
	a.currentStance = { anim, shadow };
	a.getElevation = () => elevation;
	a.Modified[IE.IE_MIRRORIMAGES] = mirror;
	a.Modified[IE.IE_MOVEMENTRATE] = moveRate;
	a.Modified[IE.IE_STATE_ID] = blur ? IE.STATE_BLUR : 0;
	a.getOrientation = () => face;
	a.vfxQueue = vfx;
	a.BBox = null;
	a.setBBox = (b) => {
		a.BBox = { x: b.x, y: b.y, w: b.w, h: b.h };
	};
	return a;
}

const part = (fx, fy, fw, fh) => ({
	first: { currentFrame: () => ({ Frame: { x: fx, y: fy, w: fw, h: fh } }) },
});

test("r1576: anim + shadow parts expand the box re-based to Pos; y −= elevation; SetBBox; drawingRegion stored (:8608–8625, :8660–8662)", () => {
	const a = mkActor({
		anim: [part(10, 20, 30, 40)],
		shadow: [part(5, 5, 10, 10)],
		elevation: 7,
	});
	a.updateDrawingRegion();
	// partBBox anim: x = 100−10 = 90, y = 200−20 = 180, w 30 h 40; shadow: 95,195,10,10
	// box: x 90, y 180, w 30, h 40 → then y −= 7 → 173
	assert.deepEqual(
		a.BBox,
		{ x: 90, y: 173, w: 30, h: 40 },
		"box = union of parts, y − elevation, SetBBox (:8619–8622)",
	);
	const dr = a.drawingRegion();
	assert.deepEqual(
		{ x: dr.x, y: dr.y, w: dr.w, h: dr.h },
		{ x: 90, y: 173, w: 30, h: 40 },
		"drawingRegion = box (:8661–8662)",
	);
});

test("r1576: parts without a current frame are skipped (:8612–8614)", () => {
	const a = mkActor({ anim: [{ first: { currentFrame: () => null } }, part(1, 1, 5, 5)] });
	a.updateDrawingRegion();
	assert.deepEqual(a.BBox, { x: 99, y: 199, w: 5, h: 5 });
});

test("r1576: mirror images expand by BBox + 3·Orientd[MirrorImageLocation[i]] (:8626–8636)", () => {
	const a = mkActor({ anim: [part(0, 0, 10, 10)], mirror: 2 });
	a.updateDrawingRegion();
	// BBox: x 100, y 200, w 10, h 10. mirror i=0: dir 4 → OrientdX[4] = −10 → box copy at x 70.
	// i=1: dir 12 → OrientdX[12] = 10 → copy at x 130. Union: x 70..140 → w 70.
	assert.deepEqual(
		a.BBox,
		{ x: 100, y: 200, w: 10, h: 10 },
		"SetBBox gets the pre-mirror box (:8624)",
	);
	const dr = a.drawingRegion();
	assert.equal(dr.x, 70, "mirror dir 4 → 3·(−10) = −30 (:8630–8634)");
	assert.equal(dr.w, 70, "union covers both mirror copies");
});

test("r1576: STATE_BLUR — trunc division by 20, offset −3·blur (:8638–8648)", () => {
	// face 8 (south): Orientd (0,-10); moveRate 25 → blury = trunc(0*25/20)=0? face 8: X 0, Y −10 → blury = trunc(−10*25/20) = trunc(−12.5) = −12 (C++ trunc toward zero)
	const a = mkActor({ anim: [part(0, 0, 10, 10)], blur: true, moveRate: 25, face: 8 });
	a.updateDrawingRegion();
	// BBox 100,200,10,10; blury −12 → blurBox.y −= (−12)*3 = +36 → y 236; box expands down to 236+10=246 → h 46
	const dr = a.drawingRegion();
	assert.equal(dr.y, 200);
	assert.equal(
		dr.h,
		46,
		"blur expands downward for south-facing (trunc toward zero, Actor.cpp:8644–8645)",
	);

	const b = mkActor({ anim: [part(0, 0, 10, 10)], blur: true, moveRate: 25, face: 2 }); // Orientd (−7, 7)
	b.updateDrawingRegion();
	// blurx = trunc(−7·25/20) = −8 → blurBox.x = 100 − (−24) = 124; blury = trunc(7·25/20) = 8 → blurBox.y = 200 − 24 = 176
	// union: x 100..134 → w 34, y 176..210 → y 176 h 34
	const dr2 = b.drawingRegion();
	assert.deepEqual(
		{ x: dr2.x, y: dr2.y, w: dr2.w, h: dr2.h },
		{ x: 100, y: 176, w: 34, h: 34 },
		"trunc toward zero on both axes (:8644–8647)",
	);
});

test("r1576: vfxQueue — the HEIGHT flag raises the overlay region by half the body, not all of it (:8650–8658, BODYMIDDLE-1)", () => {
	const vvcNoH = { SequenceFlags: 0, drawingRegion: () => ({ x: 90, y: 190, w: 50, h: 50 }) };
	const vvcH = {
		SequenceFlags: IE_VVC.HEIGHT,
		drawingRegion: () => ({ x: 95, y: 185, w: 20, h: 20 }),
	};
	const a = mkActor({ anim: [part(0, 0, 10, 10)], vfx: [vvcNoH, vvcH] });
	a.updateDrawingRegion();
	// BBox: 100,200,10,10. vvcNoH 90,190,50,50 → union x 90..140, y 190..240. vvcH: y 185−5 = 180, 20×20 → y 180..200
	// (the box is 10 high and there is no standing frame, so the middle is 5; upstream: 175).
	// Final: x 90, y 180, w 50, h 60.
	const dr = a.drawingRegion();
	assert.deepEqual(
		{ x: dr.x, y: dr.y, w: dr.w, h: dr.h },
		{ x: 90, y: 180, w: 50, h: 60 },
		"HEIGHT → r.y −= the middle of the body",
	);
});

test("Blur: the figure stays readable and its copies fade away behind it (BLURTRAIL-1)", () => {
	for (const [face, order] of [
		[14, [3, 2, 1, 0]], // the copies are behind: the farthest first
		[5, [0, 1, 2, 3]],
	]) {
		const a = mkActor({ anim: [part(10, 20, 30, 40)], blur: true, face });
		a.updateDrawingRegion();
		const drawn = [];
		a.drawActorSprite = (at, _flags, _parts, tint) => drawn.push([at.x, tint.a]);
		const draw = () =>
			a.draw(
				new Region(0, 0, 800, 600),
				new Color(255, 255, 255, 255),
				new Color(255, 255, 255, 255),
				0,
			);
		draw();
		const step = Math.trunc((OrientdX[face] * 9) / 20);
		const alpha = [175, 105, 70, 35];
		assert.deepEqual(
			drawn,
			order.map((k) => [100 - k * step, alpha[k]]),
			`face ${face}`,
		);
		// somebody who fades from sight does so under Blur as well
		drawn.length = 0;
		a.Modified[IE.IE_TRANSLUCENT] = 192;
		draw();
		assert.equal(Math.max(...drawn.map(([, alpha]) => alpha)), 63);
	}
});

test("INVISPULSE-1: an invisible friend can be seen at every moment of the pulse, an invisible enemy never", () => {
	const seen = (state, translucency, ea = IE.EA_PC) => {
		const a = mkActor({ anim: [part(10, 20, 30, 40)] });
		a.updateDrawingRegion();
		a.Modified[IE.IE_STATE_ID] = state;
		a.Modified[IE.IE_TRANSLUCENT] = translucency;
		a.Modified[IE.IE_EA] = ea;
		let alpha = 0;
		a.drawActorSprite = (_at, _flags, _parts, tint) => {
			alpha = tint.a;
		};
		const white = new Color(255, 255, 255, 255);
		a.draw(new Region(0, 0, 800, 600), white, white, 0);
		return alpha;
	};
	assert.deepEqual(
		[160, 200, 240].map((pulse) => seen(IE.STATE_INVISIBLE, pulse)),
		[155, 130, 105],
	);
	assert.equal(seen(IE.STATE_INVIS2, 240, IE.EA_ENEMY), 105, "one that has shown itself");
	assert.equal(seen(IE.STATE_INVISIBLE, 160, IE.EA_ENEMY), 0);
	assert.equal(seen(IE.STATE_INVISIBLE, 255), 0, "somebody who has faded away stays away");
	assert.equal(seen(0, 240), 15, "a ghost keeps its own look");
});
