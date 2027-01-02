// SPDX-License-Identifier: GPL-2.0-or-later
// A party walks through a real place while its ways are found on threads of their own, as in the page.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathFinderWorkerFactory } from "@gemrb-js/platform-node/pathfinder-worker";
import { buildMoment, findRecipe } from "@gemrb-js/scenarios";
import { bootOnSaves } from "@gemrb-js/scenarios/node";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("BG2:EE: the party arrives where threads have found the way", {
	skip,
	timeout: 60_000,
}, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-ways-"));
	const start = pathFinderWorkerFactory(
		import.meta.resolve("@gemrb-js/engine/core/PathFinderWorker.js"),
	);
	const ways = []; // of both threads
	let running = 0;
	let now = 1000;
	const eng = await bootOnSaves(root, {
		logger: quiet,
		getMilliseconds: () => now,
		config: { gamePath: root, PathfinderThreadsCount: 2 },
		createPathFinderWorker() {
			const { run, stop } = start();
			running++;
			return {
				async run(job) {
					const result = await run(job);
					ways.push({ who: job.request.instigatorIdentity, length: result.path.length });
					return result;
				},
				stop() {
					running--;
					stop();
				},
			};
		},
	});
	t.after(() => {
		eng.close();
		rmSync(root, { recursive: true, force: true });
	});
	await buildMoment(eng, findRecipe("trademeet"));
	assert.equal(running, 2);
	eng.setPause(false, { forced: true, quiet: true });
	const area = eng.game.getCurrentArea();
	const [hero] = eng.game.pcs;
	const from = { x: hero.Pos.x, y: hero.Pos.y };
	// the end of the longest way to one side
	const far = ([dx, dy]) => area.findPath(hero, { x: from.x + dx, y: from.y + dy }).at(-1)?.point;
	const distance = (to) => (to ? Math.hypot(to.x - from.x, to.y - from.y) : 0);
	const goal = [
		[300, 0],
		[-300, 0],
		[0, 260],
	]
		.map(far)
		.sort((a, b) => distance(b) - distance(a))[0];
	assert.ok(distance(goal) > 100, "there is a way from here");
	hero.walkTo(goal);
	assert.equal(hero.path.length, 0, "nobody waits for the way");
	const left = () => Math.hypot(hero.Pos.x - goal.x, hero.Pos.y - goal.y);
	for (let i = 0; i < 400 && left() > 40; i++) {
		now += 34;
		eng.updateGameLoop();
		await new Promise((next) => setTimeout(next, 1)); // the threads answer between two frames
	}
	assert.ok(left() <= 40, `still ${Math.round(left())} away`);
	assert.ok(
		ways.some(({ who, length }) => who === hero.getGlobalID() && length > 0),
		"the way came from a thread",
	);
	eng.close();
	assert.equal(running, 0, "the threads end with the game");
});
