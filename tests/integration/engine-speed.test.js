// SPDX-License-Identifier: GPL-2.0-or-later
// What a tick of the engine costs in two crowded places (SVCSETTLE-1: two getters once made every tick ten times as
// dear, and all other tests passed). It is measured against a piece of work that never changes, so the limits hold on a slow
// computer and on a busy one.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildMoment, findRecipe } from "@gemrb-js/scenarios";
import { bootOnSaves } from "@gemrb-js/scenarios/node";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const STEP_MS = 67;
const WARM = 60;
const ROUNDS = 8;
const TICKS = 25;

/** Milliseconds of a fixed piece of work: objects, maps and functions, as the engine has them. */
function yardstick() {
	const start = performance.now();
	const things = Array.from({ length: 2000 }, (_, id) => ({ id, x: id * 7, tags: new Map() }));
	let sum = 0;
	for (let round = 0; round < 40; round++)
		for (const thing of things) {
			thing.tags.set(round & 7, thing.x);
			sum += thing.tags.get(round & 3) ?? 0;
			thing.x = (thing.x * 31 + round) % 1009;
		}
	assert.ok(sum > 0);
	return performance.now() - start;
}

/** The quickest round counts: whatever else the computer does only adds time. */
function tickCost(eng, clock) {
	const tick = () => {
		clock.now += STEP_MS;
		eng.updateGameLoop();
	};
	for (let i = 0; i < WARM; i++) tick();
	for (let i = 0; i < 5; i++) yardstick();
	let best = Infinity;
	let unit = Infinity;
	for (let round = 0; round < ROUNDS; round++) {
		unit = Math.min(unit, yardstick());
		const start = performance.now();
		for (let i = 0; i < TICKS; i++) tick();
		best = Math.min(best, (performance.now() - start) / TICKS);
	}
	return { cost: best / unit, ms: best, unit };
}

/** About three times what each took on 2027-01-02. */
const LIMITS = { trademeet: 15, "tob-saradush": 20 };

test("a tick in a crowded place stays cheap", { skip, timeout: 120_000 }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-speed-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const clock = { now: 1000 };
	const eng = await bootOnSaves(root, { logger: quiet, getMilliseconds: () => clock.now });
	for (const [id, limit] of Object.entries(LIMITS)) {
		await buildMoment(eng, findRecipe(id));
		eng.setPause(false, { forced: true, quiet: true });
		const before = eng.game.gameTime;
		const { cost, ms, unit } = tickCost(eng, clock);
		assert.ok(eng.game.gameTime - before >= ROUNDS * TICKS, "the game runs");
		assert.ok(eng.game.getCurrentArea().actors.length > 80, "the place is crowded");
		t.diagnostic(
			`${id}: ${ms.toFixed(2)} ms a tick, ${cost.toFixed(2)} of the yardstick (${unit.toFixed(2)} ms)`,
		);
		assert.ok(
			cost < limit,
			`${id}: a tick costs ${cost.toFixed(2)} yardsticks, the limit is ${limit}`,
		);
	}
});
