// SPDX-License-Identifier: GPL-2.0-or-later
// GAMEOVER-1: when nobody of the party lives, BALDUR.BCS of the Enhanced Editions calls GameOver. The window that says so
// stays until the player takes Load or Quit; it used to be skipped for the main menu.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { startPlayer } from "./src/player.js";

for (const [game, gate] of [
	["Icewind Dale Enhanced Edition", "GRB_TEST_IWDEE"],
	["Baldur's Gate Enhanced Edition", "GRB_TEST_EE"],
]) {
	const skip = process.env[gate] !== "1" && `set ${gate}=1 to use local game data`;
	test(`${game}: the party falls, and the player says what comes next`, { skip }, async (t) => {
		const root = mkdtempSync(join(tmpdir(), "grb-over-"));
		const player = await startPlayer({ root, game: gameFolder(game), frame: "1366x768" });
		t.after(() => {
			player.close();
			rmSync(root, { recursive: true, force: true });
		});
		await player.wait(60);
		await player.pressButton("DONE"); // the pages of the prologue
		await player.wait(40);
		if (player.talk) await player.listen([]);
		for (const pc of player.game.pcs) {
			pc.setBase(IE.IE_HITPOINTS, 0);
			pc.die(null);
		}
		const offered = () => player.buttons().map(({ text }) => text.toUpperCase());
		assert.ok(await player.until(() => offered().includes("QUIT"), 10), "the window opens");
		await player.wait(150);
		assert.ok(player.map, "the game waits for an answer");
		assert.ok(offered().includes("LOAD"));
		assert.ok(await player.pressButton("QUIT"));
		await player.wait(60);
		assert.ok(!player.map, "and ends with it");
		const closed = [...player.complaints.keys()].filter((line) => line.includes("hotkey"));
		assert.deepEqual(closed, [], "no closed window is laid out again");
	});
}
