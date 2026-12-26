// SPDX-License-Identifier: GPL-2.0-or-later
// Boot loot-drop pins: a dying creature drops its droppable inventory + gold into
// a ground pile (Actor.CheckOnDeath → DropItem("",0) → Inventory.DropItemAtLocation
// resref overload → Map.AddItemToLocation/GetPile, Actor.cpp:5808, Inventory.cpp:842).

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView, Point } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { consolidateLoot } from "../src/plugins/GUIScript/GUIScript.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

async function bootLootArena() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null);
	const pump = (ticks, actor) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
			actor?.updateDrawingState?.();
		}
	};
	return { eng, map, pump };
}

test("sanitizeItem copies ITM flags so picked-up items stay droppable (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootLootArena();
	await eng.cache.prefetchItem("SW1H01");
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "F",
		abilities: { str: 18, con: 16 },
	});
	fighter.inventory.addSlotItemRes("SW1H01", 30, 0, 0, 0);
	const item = fighter.inventory.Slots[30];
	// SW1H01 ITM flags shift <<8 into the slot (Inventory.cpp SanitizeItem): the
	// MOVABLE bit (0x400) must be present so CalculateWeight does not mark it
	// UNDROPPABLE (which would block the death loot drop).
	assert.ok(item.Flags & 0x400, "MOVABLE flag copied from ITM");
	assert.equal(item.Flags & 8, 0, "not UNDROPPABLE");
});

test("a dying creature drops its inventory + gold into a ground pile (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootLootArena();
	await eng.cache.prefetchCreature("MEPFIR01");
	await eng.cache.prefetchItem("SW1H01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null);
	foe.inventory.addSlotItemRes("SW1H01", 18, 0, 0, 0);
	foe.BaseStats[45 /* IE_GOLD */] = 25;
	foe.damage(100, 0, null, 0, 0, 0, 0);
	pump(200, foe);
	const piles = map.tileMap.getContainers().filter((c) => c.containerType === 4);
	assert.equal(piles.length, 1, "one ground pile at the death spot");
	const dropped = piles[0].inventory.Slots.filter(Boolean).map((i) => i.ItemResRef);
	assert.ok(dropped.includes("SW1H01"), "sword dropped");
	assert.ok(dropped.includes("MISC07"), "gold coin dropped");
	const gold = piles[0].inventory.Slots.filter(Boolean).find((i) => i.ItemResRef === "MISC07");
	assert.equal(gold.Usages[0], 25, "gold amount carried");
	assert.equal(foe.BaseStats[45], 0, "actor gold zeroed");
	assert.equal(foe.inventory.Slots[18], null, "sword left the actor");
});

test("Quick Loot gathers explored heaps and opens a container for the selected PC", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootLootArena();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "LOOTER" });
	pc.setPos(new Point(3666, 2878), true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	const donor = map.getPile(new Point(3712, 2878));
	const hiddenPile = map.getPile(new Point(3840, 2878));
	const pile = map.getPile(pc.Pos);
	pc.setPos(pile.Pos, true);
	donor.inventory.addSlotItemRes("SW1H01", -1, 0, 0, 0);
	hiddenPile.inventory.addSlotItemRes("SW1H01", -1, 0, 0, 0);
	map.isExplored = (p) => p.equals(donor.Pos);
	let opened;
	eng.onContainerOpen = (actor, pile) => {
		opened = [actor, pile];
	};
	assert.equal(consolidateLoot(eng.guiScript), true);
	assert.ok(
		eng.scriptRuntime.getCurrentContainer(pc) === pile,
		"the actor's searchmap cell reuses its pile",
	);
	assert.equal(pile.inventory.getSlotItem(0)?.ItemResRef, "SW1H01");
	assert.equal(donor.inventory.getSlotCount(), 0);
	assert.equal(hiddenPile.inventory.getSlotCount(), 1);
	pump(60, pc);
	assert.ok(opened?.[0] === pc && opened?.[1] === pile, "UseContainer opens the gathered heap");
});
