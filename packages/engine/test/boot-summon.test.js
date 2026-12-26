// The summon opcode on the BG2 demo: fx_summon_creature (op 0x43, FXOpcodes.cpp:2876)
// reaches Interface::SummonCreature through the opcode context, so applying it puts a
// controlled creature on the map. Until 2026-11-20 the context hook was unset and every
// summon spell silently did nothing.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

const clock = { now: 0 };
async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock.now,
	});
	await eng.loadCampaignTemplate();
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601", true);
	const pc = eng.createPartyMember({ classId: 2, level: 3, animId: 0x6000, name: "F" });
	eng.game.joinParty(pc); // Map::UpdateScripts only runs areas holding the party
	map.addActor(pc, true);
	pc.setPosition(map.actors[0].Pos, true);
	return { eng, map, pc };
}

test("fx_puppet_master (Project Image) puts a working illusionary copy on the map (op 0xec)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc } = await boot();
	const before = map.actors.length;
	const fx = pc.fxqueue.createEffect(
		{ name: "ProjectImage", opcode: -1 },
		0,
		2, // project image
		FX_DURATION.INSTANT_PERMANENT,
	);
	assert.ok(fx);
	eng.scriptRuntime.applyEffect(fx, pc, pc);
	assert.equal(map.actors.length, before + 1, "Actor::CopySelf added the copy");
	const copy = map.actors.at(-1);
	assert.notEqual(copy, pc);
	assert.equal(copy.getBase(IE.IE_SEX), IE.SEX_ILLUSION);
	assert.equal(copy.getScriptName(), "COPY");
	assert.ok(copy.inventory && copy.inventory !== pc.inventory, "its own inventory");
	assert.equal(
		copy.inventory.getSlotItem(18)?.ItemResRef,
		pc.inventory.getSlotItem(18)?.ItemResRef,
		"a project image carries the inventory",
	);
	assert.ok(copy.fxqueue, "its own effect queue");
});

test("fx_summon_creature on a PC adds a controlled summon to the map (op 0x43)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601", true);
	const pc = eng.createPartyMember({ classId: 2, level: 3, animId: 0x6000, name: "F" });
	eng.game.joinParty?.(pc);
	map.addActor(pc, true);
	pc.setPosition(map.actors[0].Pos, true);
	const ref = map.actors.find((a) => a !== pc && a.creResRef)?.creResRef; // a CRE the area loaded
	assert.ok(ref);
	const before = map.actors.length;
	const fx = pc.fxqueue.createEffect(
		{ name: "SummonCreature", opcode: -1 },
		0,
		0, // Parameter2 0 → EAM_ALLY
		FX_DURATION.INSTANT_PERMANENT,
	);
	assert.ok(fx, "the opcode resolves");
	fx.Resource = ref;
	fx.Pos = pc.Pos;
	eng.scriptRuntime.applyEffect(fx, pc, pc);
	assert.equal(map.actors.length, before + 1, "one creature summoned");
	const summon = map.actors.at(-1);
	assert.notEqual(summon, pc);
	assert.equal(summon.getBase(IE.IE_EA), IE.EA_CONTROLLED, "a PC's ally summon is controlled");
	assert.equal(summon.objects.LastSummoner, pc.getGlobalID());
});

test("fx_monster_summoning uses the boot-wired Interface 2DA lookup (op 0x7f)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc } = await boot();
	const table = eng.gameData.loadTable("MONSUM01");
	assert.ok(table && table.getRowCount() > 0, "the BG2 summoning table loaded");
	seedInstance(2);
	const row = RAND(0, table.getRowCount() - 1);
	const creature = table.queryField(row, 0);
	assert.ok(creature, "the selected row names a creature");
	seedInstance(2);
	const requested = [];
	const getCreature = eng.gameData.getCreature.bind(eng.gameData);
	eng.gameData.getCreature = (ref, ...args) => {
		requested.push(ref);
		return getCreature(ref, ...args);
	};
	const before = map.actors.length;
	const fx = pc.fxqueue.createEffect(
		{ name: "MonsterSummoning", opcode: -1 },
		0,
		0,
		FX_DURATION.INSTANT_PERMANENT,
	);
	assert.ok(fx, "the opcode resolves");
	fx.Pos = pc.Pos;
	eng.scriptRuntime.applyEffect(fx, pc, pc);
	assert.equal(map.actors.length, before + 1, "the table-selected creature was summoned");
	const summon = map.actors.at(-1);
	assert.deepEqual(requested, [creature], "the selected table row reached GetCreature");
	assert.equal(summon.getBase(IE.IE_EA), IE.EA_CONTROLLED);
});

test("fx_teleport_to_target jumps a PC onto a random [ENEMY] of the area (op 0x10e)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc } = await boot();
	const enemies = map.actors.filter((a) => a.getStat(IE.IE_EA) === IE.EA_ENEMY);
	assert.ok(enemies.length > 0, "AR0601 has hostile mephits");
	const fx = pc.fxqueue.createEffect(
		{ name: "TeleportToTarget", opcode: -1 },
		0,
		0,
		FX_DURATION.INSTANT_PERMANENT,
	);
	eng.scriptRuntime.applyEffect(fx, pc, pc);
	assert.ok(
		enemies.some((e) => Math.abs(e.Pos.x - pc.Pos.x) < 40 && Math.abs(e.Pos.y - pc.Pos.y) < 40),
		"the PC now stands at one of them",
	);
});

test('a death sets SPRITE_IS_DEAD<name>, so Dead("name") turns true (Actor.cpp:5861–5862)', {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc } = await boot();
	const victim = map.actors.find((a) => a !== pc && a.getStat(IE.IE_EA) === IE.EA_ENEMY);
	victim.setScriptName("Mephit1"); // AR0601's creatures are unnamed ("None")
	const name = victim.getScriptName();
	const dead = () => eng.scriptRuntime.evaluateString(pc, `Dead("${name}")`);
	assert.equal(dead(), 0);
	victim.die(pc);
	// the game loop finishes the dying (JUSTDIED, the die stance) and then CheckOnDeath runs
	for (let i = 0; i < 300 && !eng.game.locals.find(`SPRITE_IS_DEAD${name}`); i++) {
		clock.now += 100;
		eng.updateGameLoop();
		// the frame loop's DrawMap advances the animations (Actor::UpdateDrawingState), which is
		// what moves a dying actor out of its die stance
		for (const a of map.actors) a.updateDrawingState();
	}
	assert.equal(eng.game.locals.find(`SPRITE_IS_DEAD${name}`)?.value, 1);
	assert.equal(dead(), 1, "the authored Dead() check sees it");
});
