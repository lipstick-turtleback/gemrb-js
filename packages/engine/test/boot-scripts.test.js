// Boot script/AI pins (docs/engine/boot-plan.md "creature AI / scripts"): the BCS
// pipeline end-to-end on the real demo disc — CRE script slots + combat stats +
// items import, area script attachment, and authored creature AI that attacks the
// party WITHOUT any host command (the interim retaliate-AI is not involved).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@grb/core";
import { bootEngine } from "../src/boot.js";
import { seedInstance } from "../src/core/RNG.js";
import { IE } from "../src/includes/ie_stats.js";
import { importCreature } from "../src/plugins/CREImporter/CREImporter.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;

async function bootArena() {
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
	map.actors.length = 0; // isolated arena
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	return { eng, map, pc, tick: (ms = 66) => (clock += ms) };
}

// --- synthetic: the APR fold + combat stat import (no game data needed) ---

test("CRE import folds the APR byte ×2/>10→−11 (CREImporter.cpp:1302–1305)", () => {
	const base = {
		scripts: [],
		items: [],
		itemSlots: [],
		saves: [],
		resistances: [],
		skills: [],
		proficiencies: [],
		acMods: [],
		hp: 10,
		maxHp: 10,
	};
	for (const [byte, expected] of [
		[1, 2],
		[3, 6],
		[5, 10],
		[6, 1],
		[7, 3],
		[0, 0],
	]) {
		const actor = importCreature({ ...base, numAttacks: byte }, {});
		assert.equal(actor.BaseStats[IE.IE_NUMBEROFATTACKS], expected, `APR byte ${byte}`);
	}
});

test("CRE import stamps THAC0/AC/saves signed (CREImporter.cpp:1290–1310)", () => {
	const actor = importCreature(
		{
			scripts: [],
			items: [],
			itemSlots: [],
			resistances: [],
			skills: [],
			proficiencies: [],
			acMods: [1, 2, 3, 4],
			hp: 10,
			maxHp: 10,
			thac0: -5,
			naturalAc: 7,
			saves: [-3, 1, 2, 3, 4],
			numAttacks: 1,
		},
		{},
	);
	assert.equal(actor.ToHit.base, -5, "ToHit byte stored raw (signed)");
	assert.equal(actor.AC.GetNatural(), 7);
	assert.equal(actor.BaseStats[IE.IE_ARMORCLASS], 7);
	assert.equal(actor.BaseStats[IE.IE_ACCRUSHINGMOD], 1);
	assert.equal(actor.BaseStats[IE.IE_ACSLASHINGMOD], 4);
	assert.equal(actor.BaseStats[IE.IE_SAVEVSDEATH], -3, "negative saves are real");
	assert.equal(actor.BaseStats[IE.IE_SAVEVSSPELL], 4);
});

// --- real-disc pins ---

test("CRE import attaches script slots, items and the equipped weapon (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootArena();
	await eng.cache.prefetchCreature("MEPFIR01");
	assert.ok(eng.cache.peekBcs("MEPFIR"), "creature BCS prefetched with the CRE");
	assert.ok(eng.cache.peekBcs("GENSHT01"), "override BCS prefetched");
	const foe = eng.gameData.getCreature("MEPFIR01");
	assert.equal(foe.Scripts[0]?.name, "GENSHT01", "SCR_OVERRIDE slot");
	assert.equal(foe.Scripts[7]?.name, "MEPFIR", "SCR_DEFAULT slot");
	// the MEPFIR creature weapon lands in the first melee slot (QuerySlot(10)=35)
	assert.equal(foe.inventory.getSlotItem(35)?.ItemResRef, "MEPFIR");
	assert.ok(foe.getStat(IE.IE_NUMBEROFATTACKS) > 0, "APR imported from the CRE byte");
	// the first AttackCore pass equips lazily; force it here to pin the cache path
	foe.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
	assert.ok(foe.getWeapon(false), "creature weapon resolves a melee header");
});

test("area script attaches to slot 7 and executes (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, tick } = await bootArena();
	assert.equal(
		map.Scripts[7]?.name,
		"AR0602",
		"area script in the last slot (AREImporter.cpp:1507)",
	);
	let executed = 0;
	const orig = eng.scriptRuntime.executeAction.bind(eng.scriptRuntime);
	eng.scriptRuntime.executeAction = (sender, action) => {
		if (sender === map) executed++;
		return orig(sender, action);
	};
	for (let t = 0; t < 200; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
	}
	assert.ok(executed > 0, "the authored AR0602 area script ran actions");
	assert.ok(pc.getStat(IE.IE_HITPOINTS) > 0, "party survived the opening dungeon scripts");
});

test("END-TO-END: authored creature AI attacks the party uncommanded (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	// seed 123: the mephit's script RNG lands its first swing early (tick ~33);
	// the intro area script is detached so it can't PlayDead the PC mid-fight.
	seedInstance(123);
	const { eng, map, pc, tick } = await bootArena();
	map.Scripts.fill(null);
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3720, y: 2878 }, true);
	map.addActor(foe, true);
	const hp0 = pc.getStat(IE.IE_HITPOINTS);
	let hitTick = -1;
	for (let t = 0; t < 1200 && hitTick < 0; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
		if (pc.getStat(IE.IE_HITPOINTS) < hp0) hitTick = t;
	}
	assert.ok(hitTick >= 0, "the mephit's BCS script damaged the PC without any host command");
	assert.ok(foe.Scripts.some(Boolean), "the attack came from a scripted creature");
});
