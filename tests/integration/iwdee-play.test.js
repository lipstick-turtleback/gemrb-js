// SPDX-License-Identifier: GPL-2.0-or-later
// The beginning of Icewind Dale, played as a player does: the book of the campaign, the ready-made party, Hrothgar's
// talk, and out into Easthaven.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { startPlayer } from "./src/player.js";

const skip = process.env.GRB_TEST_IWDEE !== "1" && "set GRB_TEST_IWDEE=1 to use local game data";

test("IWD:EE: from the start menu to the streets of Easthaven", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-iwdee-"));
	const player = await startPlayer({
		root,
		game: gameFolder("Icewind Dale Enhanced Edition"),
		frame: "1366x768",
		menus: async (menu) => {
			await menu.wait(10);
			await menu.press({ x: 520, y: 360 }); // the left book: Icewind Dale
			for (const name of ["SINGLE PLAYER", "NEW GAME", "DONE"]) {
				const shown = () => menu.buttons().some(({ text }) => text.toUpperCase() === name);
				assert.ok(await menu.until(shown, 10), `there is a button "${name}"`);
				await menu.pressButton(menu.buttons().find(({ text }) => text.toUpperCase() === name).text);
				await menu.wait(8);
			}
		},
	});
	t.after(() => {
		player.close();
		rmSync(root, { recursive: true, force: true });
	});
	assert.equal(player.game.pcs.length, 6, "a party of six, as the game brings it");

	await player.wait(60);
	assert.ok(await player.pressButton("DONE"), "the pages of the prologue end with a button");
	assert.ok(await player.until(() => player.talk, 20), "Hrothgar speaks to the party by himself");
	await player.listen([]);
	assert.equal(player.talk, null, "the talk comes to its end");

	assert.ok(await player.leave("AR1000"), "the door of the inn leads into Easthaven");
	assert.equal(player.host.area, "AR1000");
});
