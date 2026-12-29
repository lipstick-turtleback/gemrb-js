// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	AreaMap,
	buildFxOpcodes,
	EffectQueue,
	FX_DURATION,
	Game,
	GameData,
	IE,
	OpcodeRegistry,
	Table,
} from "../src/index.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

function party(game, needs) {
	return needs.map((needed, index) => {
		const actor = new Actor({ InParty: index + 1 });
		actor.getAnyActiveCasterLevel = () => 9;
		actor.setBase(IE.IE_MAXHITPOINTS, 50);
		actor.setBase(IE.IE_HITPOINTS, 50 - needed);
		game.pcs.push(actor);
		return actor;
	});
}

test("rest casts group healing first, then strongest healing, then round-robin utility", () => {
	const calls = [];
	const data = new GameData({
		loadTable: () =>
			new Table(
				"2DA V1.0\n0\nFLAGS AMOUNT LIMIT\nweak 8 4 0\nstrong 8 8 4\nward 8 0 0\nall 24 5 0",
			),
	});
	const stock = new Map([
		["weak", 2],
		["strong", 1],
		["ward", 2],
		["all", 1],
	]);
	const game = new Game({
		gameData: data,
		castRestSpell(caster, target, ref, level, deplete, delay) {
			assert.deepEqual([level, deplete, delay], [0, true, true]);
			calls.push([caster.InParty, target.InParty, ref.toLowerCase()]);
			stock.set(ref.toLowerCase(), stock.get(ref.toLowerCase()) - 1);
			return true;
		},
	});
	const [, caster] = party(game, [8, 21]);
	caster.spellbook = {
		haveSpell: (ref) => stock.get(ref.toLowerCase()) > 0,
		getTypes: () => 2,
		countSpells: (ref, type) => (type === 1 ? stock.get(ref.toLowerCase()) : 0),
	};
	assert.equal(game.castOnRest(), false);
	assert.deepEqual(calls, [
		[2, 2, "all"],
		[2, 2, "strong"],
		[2, 2, "weak"],
		[2, 1, "weak"],
		[2, 1, "ward"],
		[2, 2, "ward"],
	]);
});

test("a group cast repeats while anyone is injured — the void cast result is ignored (Scriptable.cpp:1244, Game.cpp:2105–2110; fixed r1596)", () => {
	let calls = 0;
	const game = new Game({
		gameData: new GameData({
			loadTable: () => new Table("2DA V1.0\n0\nFLAGS AMOUNT LIMIT\nall 24 8 0"),
		}),
		castRestSpell: () => {
			calls++;
			return false; // void upstream — the return value must not gate the loop
		},
	});
	const [actor] = party(game, [10]);
	// r1750 (wave-14 S3-01): the HealAll arm is bounded by the memorized copies it counts, so
	// the stub carries the book surface a real Spellbook has (getTypes/countSpells).
	actor.spellbook = {
		haveSpell: () => true,
		getTypes: () => 1,
		countSpells: () => 2,
	};
	// 10 needed, 8 per cast: cast #1 → 2 still needed → cast #2 → -6 → nobody injured → stop
	assert.equal(game.castOnRest(), false);
	assert.equal(calls, 2);
});

test("player cutscene takes priority over the text dream and ARE movies override restmov rows", () => {
	const calls = [];
	const game = new Game({
		gameData: new GameData({
			// gamedata->Exists("player1d", IE_BCS_CLASS_ID, true) (Game.cpp:2002)
			exists: (ref) => ref === "player1d",
			loadTable: (name) =>
				name === "restmov"
					? new Table("2DA V1.0\n*\nREST\nDEFAULT camp\nCITY inn\nFOREST forest")
					: null,
		}),
		playMovie: (name) => calls.push(name),
	});
	const [actor] = party(game, [0]);
	actor.services.scriptRuntime = {
		createScript(name, owner, slot) {
			assert.deepEqual([name, owner, slot], ["player1d", actor, 0]);
			return { update: () => calls.push("script"), dispose: () => calls.push("release") };
		},
	};
	const map = new AreaMap("camp", null, {
		area: { dream1: "nightare", dream2: "dayare", areaType: AREA_TYPE.FOREST },
	});
	assert.equal(game.playRestDream(0, map), true);
	assert.deepEqual(calls, ["script", "release", "nightare"]);
	game.gameTime = game.time.hour_size * 12;
	assert.equal(game.getRestMovie(9, map), "dayare");
	assert.equal(game.getRestMovie(1, map), "inn");
	assert.equal(
		game.getRestMovie(0, new AreaMap("forest", null, { AreaType: AREA_TYPE.FOREST })),
		"forest",
	);
	assert.equal(game.playRestDream(-1, map), false);
	assert.equal(calls.length, 3);
	// Day/night transition movie: upstream picks nightmovies (col 2) when it IS day
	// and daymovies (col 1) at night (Game.cpp:1512–1514) — verbatim, inversion included
	const daynight = new Table(
		"2DA V1.0\n*\nREST DAY NIGHT\nDEFAULT camp daymv0 nightmv0\nCITY inn daymv nightmv\n",
	);
	const game2 = new Game({
		gameData: new GameData({ loadTable: (name) => (name === "restmov" ? daynight : null) }),
	});
	const cityMap = new AreaMap("city", null, { AreaType: AREA_TYPE.CITY });
	assert.equal(game2.getDayNightMovie(cityMap, true), "nightmv", "day → col 2 (nightmovies)");
	assert.equal(game2.getDayNightMovie(cityMap, false), "daymv", "night → col 1 (daymovies)");
});

test("text dream advances only after its chapter and chance gates and grants the reputation power", () => {
	const events = [];
	const text = new Table("2DA V1.0\n*\nSPELL\nGOOD_POWER good\nBAD_POWER bad");
	let roll = 34;
	const game = new Game({
		gameData: new GameData({
			getResourceStream: (name) => (name === "drmtxt2" ? { size: 10 } : null),
			loadTable: (name) => (name === "drmtxt2" ? text : null),
			// gamedata->Exists(TextScreen, IE_2DA_CLASS_ID) (Game.cpp:1738)
			exists: (name) => name === "drmtxt2",
		}),
		rand: () => roll,
		setEventFlag: (flag) => events.push(flag),
	});
	const [actor] = party(game, [0]);
	actor.learnSpell = (spell, flags) => events.push([spell, flags]); // Actor::LearnSpell
	game.locals.set("CHAPTER", 2);
	game.reputation = 100;
	assert.equal(game.playRestDream(0), true);
	assert.equal(game.getGlobal("DREAM", 1), 1);
	roll = 33;
	assert.equal(game.playRestDream(0), true);
	assert.equal(game.getGlobal("DREAM", 1), 2);
	assert.equal(game.textScreen, "drmtxt2");
	assert.deepEqual(events, [["good", 10], 8192]);
});

test("a chapter that has not passed the dream counter draws nothing at all", () => {
	// Game.cpp:1738 is one `&&` chain, so C++ stops at the first false limb:
	// `chapter > dream` guards the `Roll(1,100,0)`, which in turn guards `Exists`.
	// A precomputed roll would move the random stream on a rest that shows no
	// dream, so every later draw in the session would differ from upstream.
	const draws = [];
	const lookups = [];
	const text = new Table("2DA V1.0\n*\nSPELL\nGOOD_POWER good\nBAD_POWER bad");
	const game = new Game({
		gameData: new GameData({
			loadTable: (name) => {
				if (name === "drmtxt2") lookups.push(name);
				return name === "drmtxt2" ? text : null;
			},
			exists: (name) => {
				lookups.push(`exists:${name}`);
				return name === "drmtxt2";
			},
		}),
		rand: (sides, size) => {
			draws.push([sides, size]);
			return 33;
		},
		setEventFlag: () => {},
	});
	party(game, [0]);
	game.locals.set("CHAPTER", 1);
	game.locals.set("DREAM", 1); // chapter is not greater than the dream counter
	game.textDream();
	assert.deepEqual(draws, [], "no roll before the chapter limb passes");
	assert.deepEqual(lookups, [], "and no gamedata->Exists either");
	assert.equal(game.textScreen, "drmtxt2", "the name is formatted before the test (:1720)");
	assert.equal(game.getGlobal("DREAM", 1), 1);

	game.locals.set("CHAPTER", 2);
	game.textDream();
	assert.deepEqual(draws, [[1, 100]], "one d100 once the chapter limb passes");
	assert.deepEqual(lookups, ["exists:drmtxt2", "drmtxt2"], "Exists, then LoadTable");
	assert.equal(game.getGlobal("DREAM", 1), 2);
});

test("full rest installs healed-message protection and the opcode clears its second parameter", () => {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes(buildFxOpcodes());
	registry.init(new Map([[0x10b, "Protection:String"]]));
	const game = new Game();
	const [actor] = party(game, [1]);
	const queue = new EffectQueue({ resolveEffect: (ref) => registry.resolveEffect(ref) });
	actor.fxqueue = queue;
	game.restParty(undefined, -1);
	const effect = queue.hasOpcodeWithParamPair(0x10b, 14022, 0);
	assert.equal(effect.Duration, game.gameTime + game.time.round_size);
	assert.equal(effect.TimingMode, FX_DURATION.INSTANT_LIMITED);
	const desc = registry.findEffect("Protection:String");
	effect.Parameter2 = 4;
	desc.fn(null, actor, effect);
	assert.equal(effect.Parameter2, 0);
});

test("an empty drmtxt2 placeholder cannot trigger a dream (Game.cpp:1760–1764)", () => {
	const game = new Game({ gameData: { getResourceStream: () => ({ size: 0 }) } });
	assert.equal(game.hasTextDreams(), false);
});
