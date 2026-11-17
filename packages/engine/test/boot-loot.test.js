// SPDX-License-Identifier: GPL-2.0-or-later
// Boot loot-drop pins: a dying creature drops its droppable inventory + gold into
// a ground pile (Actor.CheckOnDeath → DropItem("",0) → Inventory.DropItemAtLocation
// resref overload → Map.AddItemToLocation/GetPile, Actor.cpp:5808, Inventory.cpp:842).
import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@grb/engine";
import { bootEngine } from "../src/boot.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;

async function bootLootArena() {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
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
