// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createGameSources, parseBcs, TYPE_BY_EXT } from "@grb/core";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import {
	AreaMap,
	addItem,
	bootArea,
	buildScriptRegistry,
	evaluateTrigger,
	Game,
	GroundContainer,
	IF_REALLYDIED,
	makeInventory,
	makeStack,
	putIntoContainer,
	Scriptable,
	takeFromContainer,
} from "@grb/sim";

const IDS = [
	"0x4042 PartyHasItem(S:ITEM*)",
	"0x4061 HasItem(S:RESREF*,O:OBJECT*)",
	"0x4075 Contains(S:RESREF*,O:OBJECT*)",
].join("\n");
const trigger = (id, str0, object = null, int0 = 0) => ({ id, str0, object, int0 });

test("inventory triggers follow transfers and resolve only the right Scriptable type", () => {
	const game = new Game({ scriptRegistry: buildScriptRegistry({ triggerIdsText: IDS }) });
	const owner = new Scriptable({ scriptName: "NPC" });
	const pc = new Scriptable({ scriptName: "PC" });
	owner.inv = makeInventory();
	pc.inv = makeInventory();
	game.party.push(pc);
	const chest = new GroundContainer({
		block: { name: "Chest" },
		items: [makeStack({ resref: "Key01", flags: 0x80000001 })],
	});
	const otherArea = new AreaMap({ id: "AROTHER" });
	otherArea.containers.push(new GroundContainer({ block: { name: "Chest" } }));
	game.addMap(otherArea);
	const area = new AreaMap({ id: "ARTEST" });
	area.containers.push(chest);
	game.addMap(area);
	area.addActor(owner, game);
	area.addActor(pc, game);
	const check = (t, sender = owner) => evaluateTrigger(t, sender, game);
	const namedChest = { fields: new Array(13).fill(0), name: "chest" };
	const contains = trigger(117, "key01", namedChest, 0x80000001);
	const partyHas = trigger(66, "KEY01");

	assert.equal(check(contains), 1, "name resolves to the sender's own area's chest");
	assert.equal(check({ ...contains, int0: 3 }), 0, "every required flag must be set");
	assert.equal(check(trigger(97, "key01", namedChest)), 1, "HasItem also accepts containers");
	assert.equal(check(trigger(117, ""), chest), 1, "empty Contains matches any direct item");
	assert.equal(check(partyHas), 0);
	takeFromContainer(chest, pc.inv, 0);
	assert.equal(check(contains), 0);
	assert.equal(check({ ...contains, flags: 1 }), 1, "the runner still applies TF_NEGATE");
	assert.equal(check(partyHas), 1);
	assert.equal(check(trigger(97, "key01", "Player1")), 1);
	assert.equal(check(trigger(117, "key01", "Player1")), 0, "Contains rejects actors");
	assert.equal(check(trigger(97, "key01"), pc), 1, "absent object uses the sender");
	assert.equal(check(trigger(97, "key01", { ...namedChest, name: "missing" }), pc), 0);
	putIntoContainer(pc.inv, chest, 0);
	assert.equal(check(contains), 1);
	assert.equal(check(partyHas), 0);
});

test("PartyHasItem scans the living-size prefix, skipping dead members within it", () => {
	const game = new Game({ scriptRegistry: buildScriptRegistry({ triggerIdsText: IDS }) });
	const dead = new Scriptable();
	const alive = new Scriptable();
	dead.inv = makeInventory();
	alive.inv = makeInventory();
	addItem(dead.inv, makeStack({ resref: "deadkey" }));
	addItem(alive.inv, makeStack({ resref: "livekey", flags: 1 }));
	dead.internalFlags |= IF_REALLYDIED;
	game.party.push(dead, alive);
	const check = (key, flags) => evaluateTrigger(trigger(66, key, null, flags), game, game);
	assert.equal(check("deadkey"), 0);
	assert.equal(check("livekey"), 0, "GetPC(0, true) misses the living slot after the dead one");
	game.party.reverse();
	assert.equal(check("livekey", 1), 1);
	assert.equal(check("livekey", 2), 0);
});

const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to check BG2 demo data";

test("real compiled inventory triggers see a booted CRE and live ARE containers", {
	skip,
}, async () => {
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression: nodeCompression },
	);
	const triggerIdsText = new TextDecoder().decode(
		await scheduler.getBytes("trigger", TYPE_BY_EXT.ids),
	);
	const game = new Game({ scheduler, scriptRegistry: buildScriptRegistry({ triggerIdsText }) });
	const triggersIn = async (name) => {
		const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.bcs);
		return parseBcs({ name, bytes }).blocks.flatMap((b) => b.conditions.flatMap((c) => c.triggers));
	};
	const { map: street } = await bootArea({ scheduler, game, areaResRef: "AR0702" });
	const brelm = street.actors.find((actor) => actor.creResRef === "BRELM");
	assert.equal(evaluateTrigger(trigger(97, "sw1h01"), brelm, game), 1, "BRELM's saved sword");
	const hasPlayerKey = (await triggersIn("DOOREXIT")).find(
		(t) => t.id === 97 && t.object.fields[7] === 21,
	);
	game.party.push(brelm);
	assert.equal(evaluateTrigger(hasPlayerKey, brelm, game), 0);
	addItem(brelm.inv, makeStack({ resref: hasPlayerKey.str0 }));
	assert.equal(
		evaluateTrigger(hasPlayerKey, brelm, game),
		1,
		"compiled Player1 uses its first filter",
	);

	const { map: asylum } = await bootArea({ scheduler, game, areaResRef: "AR1512" });
	const contains = (await triggersIn("AR1512")).find(
		(t) => t.id === 117 && t.object.name === "Asysta01",
	);
	const source = asylum.containers.find((c) =>
		c.items.some((item) => item.resref.toUpperCase() === "MISCA9"),
	);
	const goal = asylum.containers.find((c) => c.scriptName === "Asysta01");
	assert.equal(evaluateTrigger(contains, asylum.script, game), 0);
	const index = source.items.findIndex((item) => item.resref.toUpperCase() === "MISCA9");
	takeFromContainer(source, brelm.inv, index);
	putIntoContainer(brelm.inv, goal, brelm.inv.items.length - 1);
	assert.equal(evaluateTrigger(contains, asylum.script, game), 1);
});
