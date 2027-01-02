// SPDX-License-Identifier: GPL-2.0-or-later
// A page can open one game after another. Nothing of the last one may reach the next, or stay in memory (NEXTGAME-1, NEXTGAME-2):
// each game plays the same few seconds twice, with the other games in between, and both times must be equal to the last detail.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { buildMoment, findRecipe, snapshotGame } from "@gemrb-js/scenarios";
import { bootOnSaves } from "@gemrb-js/scenarios/node";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const GAMES = [
	["Baldur's Gate Enhanced Edition", "bg1-gnolls"],
	["Baldur's Gate II Enhanced Edition", "fight-25"],
	["Icewind Dale Enhanced Edition", "iwdee-foes"],
	["Icewind Dale II", "iwd2-targos"],
].filter(([name]) => existsSync(gameFolder(name)));
const skip =
	(process.env.GRB_TEST_EE !== "1" || GAMES.length < 2) && "needs GRB_TEST_EE=1 and two games";
const TICKS = 300;
const STEP_MS = 67;

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc");

/** Whether the collector takes it. It may need a few passes, and asking keeps the thing for the rest of the turn. */
async function isGone(ref) {
	for (let pass = 0; pass < 5; pass++) {
		await new Promise((done) => setTimeout(done, 20));
		collectGarbage();
		if (!ref.deref()) return true;
	}
	return false;
}

/** Plays a moment of a game. What happened in it, and a reference that does not keep the game. */
async function play(name, id) {
	const root = mkdtempSync(join(tmpdir(), "grb-next-game-"));
	const log = [];
	const say = (owner, text, ...rest) =>
		log.push([owner, text, ...rest].join(" ").replaceAll(root, ""));
	const quiet = () => {};
	const logger = {
		error: say,
		warning: say,
		message: say,
		once: say,
		debug: quiet,
		getLevel: () => 0,
	};
	let now = 1000;
	const eng = await bootOnSaves(root, {
		game: gameFolder(name),
		logger,
		getMilliseconds: () => now,
	});
	seedInstance(7n);
	const recipe = findRecipe(id);
	await buildMoment(eng, recipe);
	eng.setPause(false, { forced: true, quiet: true });
	for (let i = 0; i < TICKS; i++) {
		now += STEP_MS;
		eng.updateGameLoop();
	}
	const people = eng.game
		.getCurrentArea()
		.actors.map((actor) => [actor.getScriptName(), actor.Pos.x, actor.Pos.y, [...actor.Modified]]);
	const seen = structuredClone({ ...snapshotGame(eng, recipe), people, log });
	const game = new WeakRef(eng.game);
	eng.close();
	eng.dispose();
	rmSync(root, { recursive: true, force: true });
	return { seen, game };
}

test("a game plays the same after another one, and leaves the memory", {
	skip,
	timeout: 120_000,
}, async () => {
	const first = new Map();
	for (const round of [1, 2])
		for (const [name, id] of GAMES) {
			const { seen, game } = await play(name, id);
			assert.ok(await isGone(game), `${name}: something still holds the closed game`);
			assert.ok(seen.people.length > 5, `${name}: somebody is there`);
			if (round === 1) first.set(name, seen);
			else assert.deepEqual(seen, first.get(name), `${name} after ${GAMES.at(-1)[0]}`);
		}
});
