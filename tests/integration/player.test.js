// SPDX-License-Identifier: GPL-2.0-or-later
// The scripted player: a new game of Baldur's Gate through its own windows, a house, a save, and on from that save.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getScriptingView } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { startPlayer } from "./src/player.js";

const BG1EE = gameFolder("Baldur's Gate Enhanced Edition/");

test("a player starts Baldur's Gate, visits the inn, saves, and goes on from the save", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use the local games",
}, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-player-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	let seed = 7;
	const rand = () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 2 ** 32;
	};
	const inventoryOpens = async (player) => {
		await player.key("KeyI", "i");
		await player.wait(6);
		const isOpen = Boolean(getScriptingView("WIN_INV", 0));
		await player.key("KeyI", "i");
		await player.wait(6);
		return isOpen && !getScriptingView("WIN_INV", 0);
	};

	// Somebody may want to talk on the way.
	const goes = async (player, to) => {
		for (let i = 0; i < 6 && player.host.area !== to; i++) {
			for (let k = 0; k < 20 && player.talk; k++) await player.answer(0);
			await player.leave(to);
		}
		assert.equal(player.host.area, to);
	};

	const first = await startPlayer({ root, game: BG1EE, rand });
	try {
		assert.equal(first.host.area, "AR2600", "Candlekeep");
		await first.until(() => getScriptingView("WIN_TOP", 0), 10);
		await first.pressButton("DONE"); // the tale of the prologue
		await first.until(() => !getScriptingView("WIN_TOP", 0), 5);
		const [hero] = first.game.pcs;
		assert.equal(hero.getStat(0), hero.getStat(1), "unhurt (NEWHP-1)");
		assert.ok(await inventoryOpens(first), "a letter key works from the start (LETTERKEYS-1)");
		await goes(first, "AR2616"); // the inn
		await goes(first, "AR2600");
		await first.save("inn");
	} finally {
		first.close();
	}

	const second = await startPlayer({ root, game: BG1EE, rand, save: "inn" });
	try {
		assert.equal(second.host.area, "AR2600");
		assert.equal(second.game.pcs.length, 1);
		assert.ok(await inventoryOpens(second), "and after a load");
	} finally {
		second.close();
	}
});
