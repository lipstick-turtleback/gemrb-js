// Pass-2 recheck follow-up (round 265): Effect FirstApply / SetPosition.
// EffectQueue.cpp:1141-1143: on first apply fx.FirstApply=1 and SetPosition(target->Pos);
// cleared after the handler (:1253). The port's _applyStep now sets fx.firstApply and
// carries the target position (a pre-set point-target position is preserved). op 120
// (Protection:Weapons) now reads fx.firstApply instead of a private decode marker.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { EffectQueue, FX_DURATION, FX_RESULT } from "@grb/sim";

const game = (t) => ({ gameTime: t, time: { ticksPerSec: 15 } });
const mkFx = (o) => ({
	opcode: 500,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 60,
	parameter1: 0,
	parameter2: 0,
	...o,
});

test("firstApply is 1 on first apply, 0 on refresh, cleared after the handler", () => {
	const seen = [];
	const owner = { pos: { x: 10, y: 20 } };
	const q = new EffectQueue(
		{
			500: (fx) => {
				seen.push(fx.firstApply);
				return FX_RESULT.APPLIED;
			},
		},
		owner,
	);
	const fx = mkFx();
	q.applyEffectOnTarget(fx, owner, game(0));
	assert.equal(seen[0], 1, "first-apply handler sees firstApply=1");
	assert.equal(fx.firstApply, 0, "cleared after the handler (:1253)");
	q.refresh(game(1));
	assert.equal(seen[1], 0, "refresh handler sees firstApply=0");
});

test("SetPosition carries the target position on first apply", () => {
	const q = new EffectQueue({ 500: () => FX_RESULT.APPLIED }, null);
	const owner = { pos: { x: 10, y: 20 } };
	const fx = mkFx();
	q.applyEffectOnTarget(fx, owner, game(0));
	assert.deepEqual(fx.position, { x: 10, y: 20 }, "fx.position = target.pos");
});

test("a pre-set point-target position is preserved", () => {
	const q = new EffectQueue({ 500: () => FX_RESULT.APPLIED }, null);
	const owner = { pos: { x: 10, y: 20 } };
	const fx = mkFx({ position: { x: 99, y: 99 } });
	q.applyEffectOnTarget(fx, owner, game(0));
	assert.deepEqual(fx.position, { x: 99, y: 99 }, "point-target position kept");
});

test("a targetless apply does not set a position", () => {
	const q = new EffectQueue({ 500: () => FX_RESULT.APPLIED }, null);
	const fx = mkFx();
	q.applyEffectOnTarget(fx, null, game(0));
	assert.equal(fx.position, undefined, "no target → no position");
});
