// Pins the test-zone catalogue's tool: `scripts/area-census.mjs` must refuse to run without
// a game folder (rule 12 — no silent nothing-output) and, on the mounted BG2:EE install, must
// report the numbers `docs/engine/verification/test-zones.md` quotes for AR0706 (the owner's
// dialogue/trading/highlighting zone).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const run = promisify(execFile);
const SCRIPT = new URL("./area-census.mjs", import.meta.url).pathname;
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

test("area-census refuses to run without a game folder, naming the missing argument", async () => {
	const env = { ...process.env };
	delete env.GRB_DEV_GAME;
	delete env.GRB_GAME_PATH;
	await assert.rejects(
		run(process.execPath, ["--max-old-space-size=1024", SCRIPT, "AR0706"], { env }),
		(error) => {
			assert.equal(error.code, 2, "rule 12: a missing input is refused, not guessed");
			assert.match(error.stderr, /no game folder/);
			assert.match(error.stderr, /--game <root> or set GRB_DEV_GAME/);
			return true;
		},
	);
});

test("area-census reports AR0706 as the no-door, 5-chest shop its catalogue row claims", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to census the mounted BG2:EE install",
}, async () => {
	const { stdout } = await run(process.execPath, [
		"--max-old-space-size=1024",
		SCRIPT,
		"--game",
		GAME,
		"AR0706",
	]);
	const lines = stdout.trim().split("\n");
	assert.match(lines[0], /^area\tdoors\tsecret\ttraps\tchests\tinfopts\tactors\ttype$/);
	const cells = lines[1].split("\t");
	assert.equal(cells[0], "AR0706");
	// columns: area, doors, secret, traps, chests, infopts, actors, type
	assert.deepEqual(cells.slice(1, 7), ["0", "0", "0", "5", "1", "2"], "AR0706 census row");
	assert.equal(cells[7], "interior", "AREA_TYPE has no outdoor/day-night bits");
});
