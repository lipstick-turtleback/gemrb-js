// SPDX-License-Identifier: GPL-2.0-or-later
// The way from Baldur's Gate into Siege of Dragonspear: what its scripts ask of the engine.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE_INV_ITEM } from "@gemrb-js/engine/core/Inventory.js";
import { buildMoment } from "@gemrb-js/scenarios";
import { bootOnSaves } from "@gemrb-js/scenarios/node";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const folder = gameFolder("Baldur's Gate Enhanced Edition");
const skip =
	!(process.env.GRB_TEST_EE === "1" && existsSync(`${folder}/dlc/sod-dlc.zip`)) &&
	"set GRB_TEST_EE=1 and have BG1:EE with its expansion";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("from the Temple of Bhaal into Siege of Dragonspear", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-sod-"));
	let now = 1000;
	const films = [];
	const eng = await bootOnSaves(root, {
		game: folder,
		logger: quiet,
		getMilliseconds: () => now,
		makeMoviePlayer: (ref) => ({
			play: () =>
				/^end/i.test(ref) // the others are of the menu, which this engine opens as well
					? new Promise((end) => films.push({ ref: ref.toLowerCase(), end }))
					: Promise.resolve(true),
		}),
	});
	t.after(() => {
		eng.close?.();
		rmSync(root, { recursive: true, force: true });
	});
	const frames = async (count) => {
		for (let i = 0; i < count; i++) {
			now += 34;
			eng.updateGameLoop();
			await new Promise((next) => setImmediate(next)); // a film ends between two frames
		}
	};
	const temple = await buildMoment(eng, {
		id: "passage",
		area: "AR0125",
		at: [760, 760],
		party: ["Brogan", "npc:IMOEN", "npc:MINSC"],
	});
	temple.actors = temple.actors.filter((actor) => actor.InParty);
	const [hero, imoen] = eng.game.pcs;
	for (const pc of eng.game.pcs) for (let i = 0; i < 8; i++) pc.setScript("", i, false);
	const say = (line) => hero.addAction(eng.scriptRuntime.generateAction(line));

	// MOVIE-4: a film asked for during another one was lost
	say('StartMovie("endmovie")');
	say('StartMovie("endcrdit")');
	await frames(6);
	const { gameTime } = eng.game;
	await frames(30);
	assert.deepEqual([films.map((film) => film.ref), eng.game.gameTime], [["endmovie"], gameTime]);
	films[0].end(true);
	await frames(6);
	assert.deepEqual(
		films.map((film) => film.ref),
		["endmovie", "endcrdit"],
	);
	films[1].end(true);

	// CAMPAIGN-2: nobody took the party out of the temple
	say('MoveToCampaign("SoD")');
	await frames(6);
	assert.equal(eng.game.currentCampaign, "SOD");
	for (const pc of eng.game.pcs) {
		assert.equal(pc.AreaName.toUpperCase(), "BD0120", pc.getName());
		assert.ok(Math.hypot(pc.Pos.x - 760, pc.Pos.y - 1695) < 150, `${pc.getName()} at the start`);
		assert.ok(!temple.actors.includes(pc), "and no longer in the temple");
	}

	// TAKEITEMS-1, ACTIONID-1: what Imoen carries goes into one chest, and from there into another
	const chest = (area, name) => eng.game.getMap(area, false).getTileMap().getContainer(name);
	const from = chest("BD0120", "Imoen_import_eq");
	const to = chest("BD0103", "Imoen_equipment");
	const held = (inventory) => {
		const names = [];
		for (let i = 0; i < inventory.getSlotCount(); i++) {
			const item = inventory.getSlotItem(i);
			if (item && !(item.Flags & IE_INV_ITEM.UNDROPPABLE))
				names.push(item.ItemResRef.toLowerCase());
		}
		return names.sort();
	};
	const things = held(imoen.inventory);
	assert.ok(new Set(things).size < things.length, "she has two of something");
	const before = held(to.inventory);
	const take = eng.scriptRuntime.generateAction('TakeCreatureItems("Imoen",0)');
	eng.scriptRuntime.actions[take.actionID](from, take, eng.scriptRuntime);
	assert.deepEqual([held(from.inventory), held(imoen.inventory)], [things, []]);
	say('MoveContainerContents("BD0120*Imoen_import_eq","BD0103*Imoen_equipment")');
	await frames(6);
	assert.deepEqual([held(from.inventory), held(to.inventory)], [[], [...before, ...things].sort()]);
});
