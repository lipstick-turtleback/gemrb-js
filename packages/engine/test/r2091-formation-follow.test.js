// SPDX-License-Identifier: GPL-2.0-or-later
// Round r2091 — party formation/follow (first sweep of the area).
//
//  - PF-3: the formation angle is a C `float_t` and reaches RotatePoint as a float sum
//    (GameControl.cpp:153 adds M_PI_2 to a float_t, :213 adds the float stepAngle), so the
//    formation point is computed from float32 angles, never doubles. The difference only
//    shows on the sweep path, where the accumulated angle is large enough to move a
//    truncated coordinate.
//  - PF-2: Actor::CommandActor's `clearPath` defaults to true (Actor.h:729), so a one-argument
//    call stops the walk in progress.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, rotatePoint } from "@gemrb-js/formats/core/Geometry.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

const f = Math.fround;
const RADIUS = 18;

/** GameControl::GetFormationPoint (GameControl.cpp:137–229) transcribed, `useFloat` false
 * modelling the double-angle shape the port had before r2091. `sweeps` replays `NextDest`. */
function referenceFormationPoint(
	origin,
	pos,
	angle,
	formation,
	{ useFloat = true, sweeps = 0 } = {},
) {
	const FORMATIONSIZE = 10;
	const direction = pos % 2 === 0 ? 1 : -1;
	const a = useFloat ? f(angle + Math.PI / 2) : angle + Math.PI / 2;
	const stepVec = new Point(0, 0);
	let vec;
	if (pos < FORMATIONSIZE) {
		vec = rotatePoint(formation[pos] ?? new Point(0, 0), a);
		stepVec.y = RADIUS;
	} else {
		vec = rotatePoint(formation[FORMATIONSIZE - 1] ?? new Point(0, 0), a);
		stepVec.x = RADIUS * direction;
	}
	vec.y = Math.trunc(vec.y * 0.75);
	let dest = new Point(vec.x + origin.x, vec.y + origin.y);
	let step = 0;
	let stepAngle = 0;
	const start = new Point(vec.x, vec.y);
	const nextDest = () => {
		const increment = (Math.PI / 4 / (step + 1)) * direction;
		stepAngle = useFloat ? f(stepAngle + f(increment)) : stepAngle + increment;
		if (stepAngle > Math.PI || stepAngle < -Math.PI) {
			step++;
			stepAngle = 0;
			if (stepVec.y !== 0) stepVec.y += RADIUS;
			else stepVec.x += RADIUS * direction;
		}
		const rotated = rotatePoint(stepVec, useFloat ? f(a + stepAngle) : a + stepAngle);
		rotated.y = Math.trunc(rotated.y * 0.75);
		return new Point(origin.x + start.x + rotated.x, origin.y + start.y + rotated.y);
	};
	for (let i = 0; i < sweeps; i++) dest = nextDest();
	return dest;
}

function formationRow() {
	// formatio.2da row 6 — the 2BY3 every shipped BG2:EE game starts on.
	const cells = [
		[0, 0],
		[-32, 0],
		[32, 0],
		[-64, 0],
		[64, 0],
		[-96, 0],
		[96, 0],
		[-128, 0],
		[128, 0],
		[0, 32],
	];
	return cells.map(([x, y]) => new Point(x, y));
}

function formationContext(row, blocked = () => 1 | 192) {
	return {
		services: {
			getFormation: () => row,
			game: {
				getFormation: () => 0,
				// GameControl.cpp:203 sweeps on only when the point is explored and NOT
				// PathMapFlags::PASSABLE|ACTOR, so "fine" is explored + passable set.
				getCurrentArea: () => ({ isExplored: () => true, getBlocked: blocked }),
			},
		},
	};
}

test("PF-3: the formation point uses the float32 angle the oracle stores (GameControl.cpp:153,213)", () => {
	const row = formationRow();
	const ctx = formationContext(row);
	const call = (origin, pos, angle, exclude = []) =>
		GameControl.prototype.getFormationPoint.call(ctx, origin, pos, angle, exclude);

	// Straight path (no sweep): the ported point is the transcription's point.
	let compared = 0;
	for (const angle of [0, 0.1, 0.3, 0.7, 1.0, 1.9, 2.5, 3.3, 4.7, 5.9, 6.2]) {
		for (const pos of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
			const origin = new Point(1000, 800);
			const got = call(origin, pos, angle);
			const want = referenceFormationPoint(origin, pos, angle, row);
			assert.deepEqual(
				{ x: got.x, y: got.y },
				{ x: want.x, y: want.y },
				`angle ${angle} pos ${pos}`,
			);
			compared++;
		}
	}
	assert.equal(compared, 121);

	// The angle is a float32, so a large angle rounds coarsely: at 100000.3 the f32 spacing is
	// 0.0078 rad, which moves a 128-px formation slot by whole pixels. Pinning these cases makes
	// a revert to the double angle fail, which the straight-path loop above cannot see.
	const origin = new Point(1000, 800);
	let discriminating = 0;
	for (const angle of [100000.3, 12345.678, 98765.43, 65432.1]) {
		for (const pos of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
			const want = referenceFormationPoint(origin, pos, angle, row);
			const doubled = referenceFormationPoint(origin, pos, angle, row, { useFloat: false });
			const got = call(origin, pos, angle);
			assert.deepEqual(
				{ x: got.x, y: got.y },
				{ x: want.x, y: want.y },
				`angle ${angle} pos ${pos}`,
			);
			if (doubled.x !== want.x || doubled.y !== want.y) discriminating++;
		}
	}
	assert.ok(discriminating > 0, "the pinned angles are float32-sensitive");
});

test("PF-2: commandActor stops the walk when the caller omits clearPath (Actor.h:729, Actor.cpp:3808–3812)", () => {
	const walking = () => {
		const actor = new Actor({});
		actor.clearActions = () => {
			actor.actionsCleared = true;
		};
		actor.clearPath = (flag) => {
			actor.pathCleared = flag;
		};
		actor.addAction = (action) => {
			actor.queued = action;
		};
		actor.svc = () => ({ commandSndFreq: 0, pstflags: 0 });
		actor.RAND = () => 50;
		return actor;
	};
	const action = { actionID: 1 };
	const explicitOff = walking();
	explicitOff.commandActor(action, false);
	assert.equal(explicitOff.pathCleared ?? false, false, "an explicit false still skips ClearPath");
	const byDefault = walking();
	byDefault.commandActor(action);
	assert.equal(byDefault.pathCleared, true, "omitted clearPath = true clears the path");
	assert.equal(byDefault.queued, action);
});
