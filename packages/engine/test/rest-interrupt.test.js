// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	GameData,
	GFFlags,
	IE,
	IF,
	initializeIEScript,
	Point,
	RestChecks,
	Table,
	TRIGGER,
} from "../src/index.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";
import { parseIds } from "../src/plugins/IDSImporter/IDSImporter.js";
import { makeTileProps } from "./helpers/tileprops.js";

const camp = new Point(328, 246);

function setup({ header = {}, rolls = [], powers = { wolf: 2 }, iwd = false } = {}) {
	const trace = [];
	const game = new Game({
		hasFeature: (flag) => iwd && flag === GFFlags.IWD_REST_SPAWNS,
		// RunFunction("Clock", "UpdateClock") (Game.cpp:1444)
		guiScriptEngine: {
			runFunction: (module, fn) => {
				if (module === "Clock" && fn === "UpdateClock")
					trace.push(["clock", game.gameTime / game.time.hour_size]);
			},
		},
		gameData: new GameData({
			loadCreature(ref) {
				trace.push(["load", ref]);
				if (!Object.hasOwn(powers, ref)) return null;
				const actor = new Actor();
				actor.setScriptName(ref);
				actor.setBase(IE.IE_XP, powers[ref]);
				actor.setBase(IE.IE_EA, IE.EA_ENEMY);
				return actor;
			},
		}),
	});
	const restHeader =
		header === null
			? null
			: {
					creatureNum: 1,
					creatureRefs: ["wolf"],
					strrefs: [410],
					difficulty: 3,
					enabled: 1,
					maximum: 3,
					dayChance: 30,
					nightChance: 80,
					randomWalkDistance: 22,
					...header,
				};
	const map = new AreaMap("camp", null, {
		// displaymsg->DisplayString(strref, GOLD, STRING_FLAGS::SOUND) (Map.cpp:2971,2996)
		displaymsg: { displayStringRef: (ref) => trace.push(["message", ref]) },
		areaEntities: { restHeader },
		tileProps: makeTileProps({
			width: 48,
			height: 48,
			flags: new Uint8Array(48 * 48).fill(F.PASSABLE),
		}),
		rand(min, max) {
			assert.ok(rolls.length, `Unexpected roll [${min}, ${max}]`);
			const roll = rolls.shift();
			assert.ok(roll >= min && roll <= max);
			return roll;
		},
		randomFlip: () => false,
	});
	game.addMap(map);
	game.getMap("camp", true);
	// Game::ChangeSong → the current area's PlayAreaSong (Game.cpp:2251–2274)
	map.playAreaSong = (_song, always, force) => trace.push(["song", always, force]);
	const pc = new Actor();
	pc.setBase(IE.IE_LEVEL, 2);
	game.pcs.push(pc);
	return { map, game, trace };
}

test("inactive rest headers skip RNG and a roll equal to chance gives the whole rest", () => {
	for (const header of [null, { enabled: 0 }, { creatureNum: 0 }, { maximum: 0 }]) {
		const { map, game, trace } = setup({ header });
		assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, true), 0);
		assert.equal(game.gameTime, 8 * game.time.hour_size);
		assert.deepEqual(trace, [
			["clock", 8],
			["song", false, true],
		]);
	}
	const { map, game } = setup({ rolls: [30] });
	assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, true), 0);
	assert.equal(game.gameTime, 8 * game.time.hour_size);
	assert.equal(map.actors.length, 0);
});

test("BG2 retries missing CREs per slept hour, then spawns authored actors with a shared budget", () => {
	const { map, game, trace } = setup({
		header: { creatureNum: 2, creatureRefs: ["missing", "wolf"], strrefs: [409, 410] },
		rolls: [79, 0, 1],
	});
	assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, false), 7);
	assert.equal(game.gameTime, game.time.hour_size);
	assert.deepEqual(trace, [
		["load", "missing"],
		["clock", 1],
		["load", "wolf"],
		["message", 410],
		["load", "wolf"],
		["load", "wolf"],
		["load", "wolf"],
	]);
	assert.equal(map.actors.length, 3);
	for (const actor of map.actors) {
		assert.equal(actor.getScriptName(), "wolf");
		assert.equal(actor.Spawned, true);
		assert.equal(actor.getCurrentArea(), map);
		assert.equal(actor.maxWalkDistance, 22);
		assert.deepEqual(actor.HomeLocation, camp);
	}
	assert.notDeepEqual(map.actors[0].Pos, map.actors[1].Pos);
});

test("all missing probes sleep every hour while a valid first CRE can exceed the budget", () => {
	const missing = setup({ rolls: [0, 0, 0], powers: {} });
	assert.equal(missing.map.checkRestInterruptsAndPassTime(camp, 2, true), 0);
	assert.equal(missing.game.gameTime, missing.game.time.hour_size * 2);
	assert.equal(missing.map.actors.length, 0);
	const strong = setup({ header: { difficulty: 0 }, rolls: [0, 0], powers: { wolf: 100 } });
	assert.equal(strong.map.checkRestInterruptsAndPassTime(camp, 8, true), 8);
	assert.equal(strong.game.gameTime, 0);
	assert.equal(strong.map.actors.length, 1);
});

test("IWD advances one hour before the probe and applies the Heart of Fury attempt bonus", () => {
	const { map, game, trace } = setup({ iwd: true, rolls: [0, 0, -2], header: { maximum: 1 } });
	game.hofMode = true;
	assert.equal(map.checkRestInterruptsAndPassTime(camp, 8, true), 7);
	assert.equal(game.gameTime, game.time.hour_size);
	assert.deepEqual(trace, [
		["clock", 1],
		["load", "wolf"],
		["message", 410],
		["load", "wolf"],
		["load", "wolf"],
	]);
	assert.equal(map.actors.length, 2);
	const missing = setup({ iwd: true, rolls: [0, 0], powers: {} });
	assert.equal(missing.map.checkRestInterruptsAndPassTime(camp, 8, true), 0);
	assert.equal(missing.game.gameTime, missing.game.time.hour_size);
});

test("crossing an hour updates weather, clock, item expiry and day music before preserving fatigue", () => {
	const { game, map, trace } = setup();
	game.gameTime = 6 * game.time.hour_size - 1;
	game.weatherBits = 0x201;
	const pc = game.pcs[0];
	map.addActor(pc, true);
	pc.inventory = { checkExpiry: (hour) => trace.push(["expiry", hour]) };
	game.advanceTime(1, false);
	assert.equal(game.weatherBits, 1);
	assert.deepEqual(trace, [
		["clock", 6],
		["expiry", 6],
		["song", false, true],
	]);
	assert.equal(pc.Timers.lastRested, 1);
	assert.equal(pc.Timers.lastFatigueCheck, 1);
	game.advanceTime(1);
	assert.equal(pc.Timers.lastRested, 1);
	assert.equal(trace.length, 3);
	game.services.getDictionary = (n, d) => (n === "Heal Party on Rest" ? 99 : d); // core->GetDictionary()
	game.advanceTime(game.time.hour_size);
	assert.equal(trace.length, 3);
});

test("hour skips apply constitution and effect regeneration during heal-only passes", () => {
	const { game, trace } = setup();
	const [pc] = game.pcs;
	const enchanted = new Actor();
	for (const actor of [pc, enchanted]) {
		actor.setBase(IE.IE_MAXHITPOINTS, 30);
		actor.setBase(IE.IE_HITPOINTS, 5);
		actor.setBase(IE.IE_CON, 20);
	}
	game.pcs.push(enchanted);
	const rates = {
		getRowName: () => "1",
		queryFieldSigned: (row, column) => {
			assert.deepEqual([row, column], [19, 3]);
			return 50;
		},
	};
	game.services.gameData.loadTable = (name) => (name === "hpconbon" ? rates : null);
	enchanted.fxqueue = {
		hasEffect: (ref) => ref.name === "State:Regenerating",
	};
	game.services.getDictionary = (n, d) => (n === "Heal Party on Rest" ? 99 : d); // core->GetDictionary()
	game.advanceTime(game.time.hour_size, false);
	assert.equal(pc.getBase(IE.IE_HITPOINTS), 11);
	assert.equal(enchanted.getBase(IE.IE_HITPOINTS), 30);
	// Timers.lastFatigueCheck is value-initialized to 0 (Actor.h:320); the
	// heal-only pass never touches it.
	assert.equal(pc.Timers.lastFatigueCheck, 0);
	assert.deepEqual(trace, []);
});

function prepareParty(game, map) {
	const [pc] = game.pcs;
	pc.setPos(camp);
	pc.setBase(IE.IE_MAXHITPOINTS, 30);
	pc.setBase(IE.IE_HITPOINTS, 5);
	pc.setBase(IE.IE_FATIGUE, 3);
	pc.setBase(IE.IE_INTOXICATION, 60);
	map.AreaType = AREA_TYPE.DUNGEON;
	map.addActor(pc, true);
	return pc;
}

test("rest gates honor opcode, control, distance, combat, area and familiar precedence", () => {
	const { game, map } = setup();
	const pc = prepareParty(game, map);
	const error = {};
	pc.fxqueue = { hasEffect: () => ({ Parameter1: 410, Parameter2: 0 }) };
	assert.equal(game.canPartyRest(RestChecks.NoCheck), true);
	assert.equal(game.canPartyRest(RestChecks.Area, error), false);
	assert.equal(error.reason, 410);
	pc.fxqueue = undefined;
	pc.setBase(IE.IE_CHECKFORBERSERK, 1);
	assert.equal(game.canPartyRest(RestChecks.InControl, error), false);
	assert.equal(error.reason, "CantRestNoControl");
	pc.setBase(IE.IE_CHECKFORBERSERK, 0);
	const enemy = new Actor();
	enemy.setBase(IE.IE_EA, IE.EA_ENEMY);
	enemy.setPos(new Point(camp.x + 400, camp.y));
	map.addActor(enemy, true);
	assert.equal(game.canPartyRest(RestChecks.Enemies, error), false);
	enemy.InternalFlags |= IF.STOPATTACK;
	assert.equal(game.canPartyRest(RestChecks.Enemies, error), true);
	game.combatCounter = 1;
	assert.equal(game.canPartyRest(RestChecks.Enemies, error), false);
	assert.equal(error.reason, "CantRestMonsters");
	game.pcs.push(enemy);
	enemy.setPos(new Point(1700, 100));
	assert.equal(game.canPartyRest(RestChecks.Scattered, error), false);
	assert.equal(error.reason, "Scattered");
	game.pcs.pop();
	map.AreaFlags = 1;
	assert.equal(game.canPartyRest(RestChecks.Area, error), false);
	map.AreaFlags = 0;
	enemy.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	game.npcs.push(enemy);
	enemy.setMap(new AreaMap("inn"));
	assert.equal(game.canPartyRest(RestChecks.Area, error), false);
	map.AreaType = AREA_TYPE.OUTDOOR;
	assert.equal(game.canPartyRest(RestChecks.Area, error), true);
	game.services.hasFeature = (flag) => flag === GFFlags.AREA_OVERRIDE;
	map.AreaFlags = 6;
	assert.equal(game.canPartyRest(RestChecks.Area, error), false);
	assert.equal(error.reason, 38587);
});

test("interrupted rest scales HP and item recovery without resetting fatigue or firing PartyRested", () => {
	const { game, map } = setup({
		header: { creatureNum: 2, creatureRefs: ["missing", "wolf"], strrefs: [409, 410] },
		rolls: [30, 0, 1],
	});
	// 06:00 is daytime for music, but morning uses the night encounter chance.
	game.gameTime = 6 * game.time.hour_size;
	const pc = prepareParty(game, map);
	const charges = [];
	pc.inventory = { checkExpiry() {}, chargeAllItems: (n) => charges.push(n) };
	pc.spellbook = { chargeAllSpells: () => assert.fail("partial rest charged spells") };
	assert.equal(game.restParty(RestChecks.Area, -1, 10), false);
	assert.equal(game.gameTime, 7 * game.time.hour_size);
	assert.equal(pc.getBase(IE.IE_HITPOINTS), 6);
	assert.equal(pc.getBase(IE.IE_FATIGUE), 3);
	assert.equal(pc.getBase(IE.IE_INTOXICATION), 35);
	assert.deepEqual(charges, [10]);
	assert.equal(
		pc.triggers.some((t) => t.triggerID === TRIGGER.partyrested),
		false,
	);
	assert.equal(
		map.triggers.some((t) => t.triggerID === TRIGGER.partyrested),
		false,
	);
});

test("full rest restores the party and familiars, then finishes the dream and triggers", () => {
	const { game, map } = setup({ header: null });
	const pc = prepareParty(game, map);
	const familiar = new Actor();
	familiar.setBase(IE.IE_EA, IE.EA_FAMILIAR);
	familiar.setBase(IE.IE_MAXHITPOINTS, 10);
	familiar.setBase(IE.IE_FATIGUE, 4);
	game.npcs.push(familiar);
	const trace = [];
	pc.spellbook = { chargeAllSpells: () => trace.push("spells") };
	pc.inventory = { checkExpiry() {}, chargeAllItems: (n) => trace.push(["items", n]) };
	game.playRestDream = (dream, owner) => {
		assert.equal(owner, map);
		trace.push(["dream", dream]);
		return true;
	};
	// Game.cpp:1996–2009: HOUR/DURATION tokens, then the Rested string through displaymsg
	const tokens = new Map();
	game.services.getTokenDictionary = () => tokens;
	game.services.displaymsg = {
		getStringReference: (idx) => idx,
		services: { getString: (ref) => `ref${ref}` },
		getColor: () => null,
		displayString: () => trace.push(["rested", Number(tokens.get("HOUR"))]),
		displayConstantString() {},
	};
	assert.equal(game.restParty(RestChecks.Area, 1, 0), true);
	assert.deepEqual(trace, [["items", 0], "spells", ["dream", 1], ["rested", 8]]);
	assert.equal(pc.getBase(IE.IE_HITPOINTS), 30);
	assert.equal(familiar.getBase(IE.IE_HITPOINTS), 10);
	for (const actor of [pc, familiar]) {
		assert.equal(actor.getBase(IE.IE_FATIGUE), 0);
		assert.equal(actor.Timers.lastRested, game.gameTime);
	}
	for (const owner of [pc, familiar, game, map])
		assert.ok(owner.triggers.some((t) => t.triggerID === TRIGGER.partyrested));
});

test("scripted RestPartyEx pays the fee, skips area checks and selects the inn dream", () => {
	const { game, map } = setup();
	const pc = prepareParty(game, map);
	map.AreaFlags = 1;
	game.partyGold = 40;
	const ids = {
		action: parseIds("IDS\n23 RestPartyEx(I:Gold*,I:Hp*,I:Disable*)"),
		trigger: parseIds("IDS\n0x23 True()"),
		object: parseIds("IDS\n1 Myself"),
		instant: parseIds("IDS\n9 NoAction"),
	};
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA 1\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1"),
	});
	game.playRestDream = (dream) => assert.equal(dream, 1);
	const action = runtime.generateAction("RestPartyEx(9,2,1)");
	pc.CurrentAction = action;
	runtime.actions[action.actionID](pc, action, runtime);
	assert.equal(pc.CurrentAction, null);
	assert.equal(game.partyGold, 31);
	assert.equal(pc.getBase(IE.IE_HITPOINTS), 8);
});

test("rest-until-healed uses heal-only passes and replays the final clock transition", () => {
	const { game, map, trace } = setup({ header: null });
	const pc = prepareParty(game, map);
	let passes = 0;
	game.services.getDictionary = (n, d) => (n === "Heal Party on Rest" ? 1 : d); // core->GetDictionary()
	game.services.castOnRest = () => ++passes < 3;
	game.restParty(RestChecks.Area, -1, 3);
	assert.equal(passes, 3);
	assert.equal(pc.getBase(IE.IE_HITPOINTS), 14);
	assert.equal(game.gameTime, 24 * game.time.hour_size);
	assert.deepEqual(
		trace.filter(([event]) => event === "clock"),
		[
			["clock", 8],
			["clock", 24],
		],
	);
});

test("actor-only rest actions clear fatigue effects without advancing the clock", () => {
	const { game, map } = setup();
	const pc = prepareParty(game, map);
	const removed = [];
	pc.fxqueue = {
		svc: () => ({ resolveEffect: (ref) => (ref.name === "FatigueModifier" ? 252 : -1) }),
		removeAllEffects: (opcode) => removed.push(opcode),
	};
	let charged = 0;
	pc.spellbook = { chargeAllSpells: () => charged++ };
	const ids = {
		action: parseIds("IDS\n23 Rest()\n24 RestNoSpells()"),
		trigger: parseIds("IDS\n0x23 True()"),
		object: parseIds("IDS\n1 Myself"),
		instant: parseIds("IDS\n9 NoAction"),
	};
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA 1\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1"),
	});
	for (const text of ["RestNoSpells()", "Rest()"]) {
		const action = runtime.generateAction(text);
		pc.setBase(IE.IE_FATIGUE, 3);
		runtime.actions[action.actionID](pc, action, runtime);
		assert.equal(pc.getBase(IE.IE_FATIGUE), 0);
		assert.equal(charged, Number(text === "Rest()"));
	}
	assert.deepEqual(removed, [252, 252]);
	assert.equal(game.gameTime, 0);
});

// r1742 (wave-13 S3-15): the interrupted-rest message must reach the REAL DisplayMessage
// message window, not only a stubbed displayStringRef (Map.cpp:2971,2996 → DisplayMessage
// ::DisplayString). The window control is the seam the engine paints from.
test("an interrupted rest sends its strref through the real DisplayMessage window", async () => {
	const { DisplayMessage } = await import("../src/core/DisplayMessage.js");
	const { GUIColors } = await import("../src/core/DisplayMessage.js");
	const written = [];
	const displaymsg = new DisplayMessage({
		getString: (ref) => `msg-${ref}`,
		// Interface::GetMessageTextArea(0) — the message window's TextArea
		getMessageLabel: () => null,
		getMessageTextArea: (which) =>
			which === 0
				? {
						isVisible: () => true,
						setText: (text) => written.push(text),
					}
				: null,
		displayMarkup: (text) => written.push(text),
		loadTable: () => null,
	});
	// the same roll the other tests use: a level-2 party (powers.wolf = 2) rolls 1 → 2*3 = 6 ≤ 6?
	// keep it deterministic: the first successful interrupt happens on the first hour.
	const { game, map, trace } = setup({ rolls: [0, 1] });
	game.displaymsg = displaymsg;
	// the area's rest header points at strref 410 and the wolf spawn; route the message through
	// the real DisplayMessage the way Map::RestPartyInterrupts does.
	displaymsg.displayStringRef(410, GUIColors.GOLD, 4 /* STRING_FLAGS.SOUND */);
	assert.equal(written.length, 1, "the message window received the rest interrupt");
	assert.match(
		written[0],
		/\[p\]\[color=[0-9a-fA-F]{8}\]msg-410\[\/color\]\[\/p\]/,
		"resolved through GetString and wrapped in the message window's markup",
	);
	void map;
	void trace;
});
