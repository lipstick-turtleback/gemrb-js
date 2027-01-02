// SPDX-License-Identifier: GPL-2.0-or-later
// The beginning of Icewind Dale, played as a player does: the book of the campaign, the ready-made party, Hrothgar's
// talk, and out into Easthaven.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/engine";
import { DAMAGE } from "@gemrb-js/engine/includes/damages.js";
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

	// A troll gets up again unless fire or acid finishes it: a ring, a spell and effects of the game's own files.
	const [hero] = player.game.pcs;
	const { scriptRuntime } = hero.services;
	hero.movementCommand(
		`CreateCreature("TROLL",[${hero.Pos.x + 40}.${hero.Pos.y + 40}],0)`,
		scriptRuntime,
	);
	const find = () =>
		player
			.people()
			.find((one) => one.inventory.Slots.some((item) => item?.ItemResRef === "REG1HP2"));
	assert.ok(await player.until(find, 10), "a troll stands in the street");
	const troll = find();
	for (const one of player.game.pcs) one.setBase(IE.IE_MINHITPOINTS, 1);
	const asleep = () => troll.getStat(IE.IE_STATE_ID) & IE.STATE_SLEEP;
	const rings = () =>
		troll.inventory.Slots.filter((item) => /^reg1hp2$/i.test(item?.ItemResRef ?? "")).length;
	troll.damage(60, 0, null);
	assert.ok(await player.until(asleep, 20), "beaten down it falls, and does not die");
	assert.equal(rings(), 0, "its healing is gone");
	assert.ok(await player.until(() => !asleep(), 60), "after a while it stands up");
	assert.ok(troll.getBase(IE.IE_HITPOINTS) > 20, "with new strength");
	assert.equal(rings(), 1, "and its healing is back");
	await player.wait(1);
	assert.equal(troll.getStat(IE.IE_MINHITPOINTS), 1, "no blow kills it");
	troll.damage(60, 0, null);
	assert.ok(await player.until(asleep, 20), "it falls again");
	const before = hero.getBase(IE.IE_XP);
	troll.damage(6, DAMAGE.DAMAGE_FIRE, hero);
	await player.wait(2);
	assert.ok(hero.getBase(IE.IE_XP) > before, "fire kills it in its sleep");
	assert.ok(
		await player.until(() => troll.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD, 20),
		"and it does not get up any more",
	);
});
