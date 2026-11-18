// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createMovementEffect } from "../src/core/GameScript/GSUtils.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
import {
	Actor,
	AreaMap,
	buildFxOpcodes,
	EFFECT_FLAGS,
	EffectQueue,
	FX_DURATION,
	Game,
	IE,
	IF,
	MovementState,
	OpcodeRegistry,
	Orient,
	Point,
	TileMap,
} from "../src/index.js";

const MOVE_TO_AREA = 0xba;
const leaveArea = travelActionLinks.find(([name]) => name === "leavearea")[1];

function setup({ resident = false } = {}) {
	const source = new AreaMap("AR1000", new TileMap());
	const destination = new AreaMap("AR2000", new TileMap());
	const loads = [];
	const game = new Game({
		loadMapResource: (name) => {
			loads.push(name);
			return name.toLowerCase() === "ar2000" ? destination : null;
		},
	});
	game.addMap(source);
	if (resident) game.addMap(destination);
	game.getMap("ar1000", true);

	const registry = new OpcodeRegistry();
	registry.registerOpcodes(buildFxOpcodes());
	registry.init({ [MOVE_TO_AREA]: "MoveToArea" });
	const effects = new EffectQueue({
		resolveEffect: (ref) => registry.resolveEffect(ref),
		getOpcodeDesc: (op) => registry.getOpcodeDesc(op),
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
	});
	const npc = new Actor({ fxqueue: effects });
	effects.setOwner(npc);
	npc.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	npc.setPos(new Point(60, 70));
	source.addActor(npc, true);
	return { game, source, destination, loads, npc, effects, registry };
}

test("LeaveArea makes a local NPC global until the destination is current", () => {
	const { game, source, destination, loads, npc, effects, registry } = setup();
	const id = npc.getGlobalID();
	const pos = new Point(301, 251);
	npc.setMovementState(MovementState.Moving);
	leaveArea(
		npc,
		{
			string0Parameter: "AR2000",
			pointParameter: pos,
			int0Parameter: Orient.N,
		},
		{ variables: { game } },
	);

	assert.deepEqual(loads, []);
	assert.equal(npc.getCurrentArea(), null);
	assert.equal(source.getActorByGlobalID(id), null);
	assert.equal(game.getActorByGlobalID(id), npc);
	assert.equal(npc.AreaName, "ar2000");
	assert.equal(npc.inMove(), false);
	assert.equal(npc.InParty, 0);
	assert.ok(npc.InternalFlags & IF.FROMGAME);
	assert.ok(registry.getOpcodeFlags(MOVE_TO_AREA) & EFFECT_FLAGS.REINIT_ON_LOAD);
	const [effect] = effects.effects;
	assert.equal(effect.Opcode, MOVE_TO_AREA);
	assert.equal(effect.Parameter6, 1);
	assert.equal(effect.persistent(game.gameTime), true);
	assert.deepEqual(effect.Pos, pos);
	assert.equal(effect.CasterID, id);

	assert.equal(game.getMap("AR2000", false), destination);
	assert.equal(npc.getCurrentArea(), destination);
	assert.equal(game.getCurrentArea(), source);
	// Exercise REINIT_ON_LOAD with a copy carrying the serialized Parameter6.
	effects.effects[0] = effect.clone();
	destination.updateEffects();
	assert.equal(effects.effects[0].Parameter6, 1);
	assert.equal(npc.getCurrentArea(), destination);
	assert.deepEqual(npc.Pos, new Point(60, 70));
	assert.equal(game.inStore(npc), 0);

	game.getMap("ar2000", true);
	destination.updateEffects();
	assert.deepEqual(loads, ["AR2000"]);
	assert.equal(game.inStore(npc), -1);
	assert.equal(npc.persistent(), false);
	assert.equal(destination.getActorByGlobalID(id), npc);
	assert.deepEqual(npc.Pos, pos);
	assert.equal(npc.getOrientation(), Orient.N);
	assert.equal(effects.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
	effects.cleanup();
	assert.equal(effects.getEffectsCount(), 0);
});

test("a resident destination attaches pending actors when selected and preserves the source fallback", () => {
	const { game, destination, npc, effects } = setup({ resident: true });
	npc.setOrientation(Orient.E, false);
	assert.equal(createMovementEffect(game, npc, "AR2000", new Point(), -1), true);
	assert.equal(npc.getCurrentArea(), null);
	game.getMap("AR2000", true);
	assert.equal(npc.getCurrentArea(), destination);
	destination.updateEffects();
	assert.deepEqual(npc.Pos, new Point(60, 70));
	assert.equal(npc.getOrientation(), Orient.E);
	assert.equal(effects.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("moving into the current area completes immediately, while a same-area action uses direct positioning", () => {
	const { game, source, destination, npc, effects } = setup({ resident: true });
	game.getMap("AR2000", true);
	const pos = new Point(188, 144);
	assert.equal(createMovementEffect(game, npc, "ar2000", pos, Orient.S), true);
	assert.equal(npc.getCurrentArea(), destination);
	assert.equal(source.actors.length, 0);
	assert.equal(game.inStore(npc), -1);
	assert.equal(effects.getEffectsCount(), 0);
	assert.deepEqual(npc.Pos, pos);
	assert.equal(createMovementEffect(game, npc, "ar2000", new Point(), -1), false);
});

test("projectile immunity blocks the generated effect without forcing an immediate transfer", () => {
	const { game, source, npc, effects } = setup();
	npc.addProjectileImmunity(0);
	assert.equal(createMovementEffect(game, npc, "ar2000", new Point(16, 16), 0), true);
	assert.equal(npc.getCurrentArea(), source);
	assert.equal(game.inStore(npc), -1);
	assert.equal(effects.getEffectsCount(), 0);
});

test("eviction detaches persistent NPCs and a fresh area reattaches the same actor", () => {
	const { game, source, npc } = setup({ resident: true });
	game.addNPC(npc);
	game.getMap("AR2000", true);
	game.delMap(game.findMap("AR1000"));
	assert.equal(npc.getCurrentArea(), null);
	assert.equal(npc.AreaName, "AR1000");
	assert.equal(source.actors.length, 0);
	assert.equal(game.getGlobalActorByGlobalID(npc.getGlobalID()), npc);
	// the evicted area is parked (SwapoutArea stand-in) and re-adopted with its persistents
	assert.equal(game.getMap("AR1000", true), source);
	assert.equal(npc.getCurrentArea(), source);
	assert.deepEqual(source.actors, [npc]);
	// AF_NOSAVE areas are dropped, so the next load imports a fresh map
	game.getMap("AR2000", true);
	source.AreaFlags |= 1;
	game.delMap(game.findMap("AR1000"));
	const replacement = new AreaMap("AR1000", new TileMap());
	game.services.loadMapResource = () => replacement;
	assert.equal(game.getMap("AR1000", true), replacement);
	assert.equal(npc.getCurrentArea(), replacement);
	assert.deepEqual(replacement.actors, [npc]);
});
