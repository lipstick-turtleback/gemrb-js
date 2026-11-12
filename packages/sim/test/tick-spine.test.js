// Pass-1 parity recheck (round 233): the tick/update spine branch diff
// against GlobalTimer.cpp / Game.cpp / Map.cpp / Scriptable.cpp. Each test
// pins a law the recheck found missing or drifted:
//   - SortQueues descending-Y run order (Map.cpp:2465–2472)
//   - display-queue effect cleanup on dead actors (Map.cpp:566–571)
//   - current-area-only fog/effects/projectiles (GlobalTimer.cpp:151/169–171)
//   - DelMap never removes the current map (Game.cpp, MapIndex guard)
//   - IF_JUSTDIED one-last-script-pass (Actor.cpp:5660, Scriptable.cpp:199/268)
//   - HELPLESS skip burns JUSTDIED down (Map.cpp:510)
//   - pending triggers arm TriggerCountdown even without a fire
//     (Scriptable.cpp:264–266)
//   - charmed evaluation throttle (Scriptable.cpp:252–254)
//   - SUMMONDISABLE pauses evaluation (Scriptable.cpp:306–307)
//   - ST_TRAVEL exempt from TRAP_DEACTIVATED (Map.cpp:595–604)
//   - mid-pass area departure skip (Map.cpp:489–491)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	die,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	Game,
	IF_JUSTDIED,
	IF_REALLYDIED,
	Scriptable,
	STAT,
	STATE_CHARMED,
	STATE_HELPLESS,
	StatTable,
	TYPE,
} from "../src/index.js";

function setup(opts = {}) {
	const game = new Game({ rng: () => 0.5, ...opts });
	const map = new AreaMap({ id: "TEST" });
	game.addMap(map);
	return { game, map };
}

/** Actor whose first update() lands on its stagger phase (ticks 1 ≡ id 1). */
function makeActor(map, game, name, { y = 100, pc = false } = {}) {
	const a = new Scriptable({ type: TYPE.ACTOR, scriptName: name });
	a.stats = new StatTable();
	a.hp = a.hpMax = 20;
	a.pos = { x: 160, y };
	a.isPC = pc;
	map.addActor(a, game);
	if (pc) game.party.push(a);
	a.globalId = 1;
	a.ticks = 0;
	return a;
}

const recorder = (log) => ({
	update(owner) {
		log.push(owner.scriptName);
		return {};
	},
});

test("SortQueues: the run queue evaluates in descending screen-Y order", () => {
	const { game, map } = setup();
	const log = [];
	const low = makeActor(map, game, "LOW", { y: 100, pc: true });
	const high = makeActor(map, game, "HIGH", { y: 200 });
	low.scripts[0] = recorder(log);
	high.scripts[0] = recorder(log);
	map.updateScripts(game);
	// Map.cpp:2465–2472 `b->Pos.y < a->Pos.y` — the lower-on-screen actor
	// scripts first, regardless of insertion order.
	assert.deepEqual(log, ["HIGH", "LOW"]);
});

test("display queue: dead actors still get their effect queues cleaned up", () => {
	const { game, map } = setup();
	const corpse = makeActor(map, game, "CORPSE", { pc: true });
	corpse.internalFlags |= IF_REALLYDIED; // REALLYDIED alone = fully dead
	let cleanups = 0;
	corpse.fxqueue = { cleanup: () => cleanups++ };
	map.runModeFor = (a) => (a.dead ? "display" : "run");
	map.updateScripts(game);
	// Map.cpp:566–571: "clean up effects on dead actors too".
	assert.equal(cleanups, 1);
});

test("fog/effects/projectiles run on the current area only", () => {
	const game = new Game({ rng: () => 0.5, maxMapsLoaded: 2 });
	const old = new AreaMap({ id: "OLD" });
	game.addMap(old);
	const cur = new AreaMap({ id: "CUR" });
	game.addMap(cur);
	assert.equal(game.currentMap, cur);

	const calls = { old: [], cur: [] };
	const mkQueue = (side) =>
		new EffectQueue(
			{
				999: (_fx, _c, _t, g) => {
					calls[side].push(g.gameTime);
					return FX_RESULT.APPLIED;
				},
			},
			{},
		);
	const oldie = makeActor(old, game, "OLDIE");
	oldie.fxqueue = mkQueue("old");
	oldie.fxqueue.applyEffectOnTarget(
		{ opcode: 999, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 10 },
		{},
		game,
	);
	const pc = makeActor(cur, game, "PC", { pc: true });
	pc.fxqueue = mkQueue("cur");
	pc.fxqueue.applyEffectOnTarget(
		{ opcode: 999, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 10 },
		{},
		game,
	);

	// First apply already called each handler once (INSTANT_LIMITED applies
	// on application) — count only the per-tick refreshes from here.
	calls.old.length = 0;
	calls.cur.length = 0;
	game.advanceTicks(2);
	// GlobalTimer.cpp:151/169–171: `map = game->GetCurrentArea()` — the
	// hibernating area's effects do not refresh until the party returns.
	assert.ok(calls.cur.length >= 1, "current area refreshed");
	assert.deepEqual(calls.old, [], "old area hibernates");
});

test("eviction never removes the current map (DelMap MapIndex guard)", () => {
	const { game } = setup({ maxMapsLoaded: 5 });
	const evicted = [];
	game.saveHook = (m) => evicted.push(m.id);
	const b = new AreaMap({ id: "B" });
	const c = new AreaMap({ id: "C" });
	game.addMap(b);
	game.addMap(c);
	game.currentMap = game.maps[0]; // TEST becomes current again: [B, C, TEST]
	game.maxMapsLoaded = 1;
	game.updateScripts(); // #evict runs at the tail of UpdateScripts
	assert.deepEqual(
		game.maps.map((m) => m.id),
		["TEST"],
	);
	assert.deepEqual(evicted, ["B", "C"]);
});

test("IF_JUSTDIED grants exactly one last script pass, then the dead gate closes", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "DYING", { pc: true });
	a.scripts[0] = recorder(log);
	die(a);
	// Actor.cpp:5660 sets both flags; the dead getter stays false while
	// JUSTDIED is set (Scriptable.cpp:199).
	assert.equal(a.dead, false);
	assert.ok(a.internalFlags & IF_JUSTDIED);
	map.updateScripts(game);
	assert.deepEqual(log, ["DYING"], "one last chance");
	assert.equal(a.internalFlags & IF_JUSTDIED, 0, "spent (Scriptable.cpp:268)");
	assert.equal(a.dead, true);
	a.ticks = 0; // re-align the stagger so only the dead gate can block
	map.updateScripts(game);
	assert.deepEqual(log, ["DYING"], "no second pass");
});

test("the HELPLESS skip burns JUSTDIED down without a script pass", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "STONED", { pc: true });
	a.scripts[0] = recorder(log);
	die(a);
	a.state = STATE_HELPLESS;
	map.updateScripts(game);
	// Map.cpp:510: the helpless continue clears IF_JUSTDIED — otherwise the
	// corpse would never count as dead for fog/combat/target consumers.
	assert.deepEqual(log, []);
	assert.equal(a.internalFlags & IF_JUSTDIED, 0);
	assert.equal(a.dead, true);
});

test("pending triggers arm TriggerCountdown even when no block fires", () => {
	const { game, map } = setup();
	const a = makeActor(map, game, "LISTENER", { pc: true });
	a.scripts[0] = { update: () => ({ fired: false }) };
	a.addTrigger(0x70, 1); // TRIGGER_CLICKED
	a.ticks = a.globalId; // align stagger for direct calls
	assert.equal(a.tickScripting({ game, map, world: game }), true);
	// Scriptable.cpp:264–266: the countdown is armed BEFORE ExecuteScript,
	// not on success — 5 armed, same-tick decrement leaves 4.
	assert.equal(a.triggerCountdown, 4);
	assert.equal(a.triggers.length, 1, "unconsumed triggers stay pending");
});

test("charmed actors throttle script evaluation until 5 idle ticks", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "CHARMED", { pc: true });
	a.scripts[0] = recorder(log);
	a.state = STATE_CHARMED;
	a.ticks = a.globalId;
	for (let i = 0; i < 5; i++) {
		assert.equal(a.tickScripting({ game, map, world: game }), false);
	}
	assert.deepEqual(log, []);
	assert.equal(a.idleTicks, 5);
	// Scriptable.cpp:252–254: IdleTicks < 5 vetoes needsUpdate.
	assert.equal(a.tickScripting({ game, map, world: game }), true);
	assert.deepEqual(log, ["CHARMED"]);
});

test("SUMMONDISABLE pauses script evaluation like CASTERHOLD", () => {
	for (const stat of [STAT.SUMMONDISABLE, STAT.CASTERHOLD]) {
		const { game, map } = setup();
		const log = [];
		const a = makeActor(map, game, "HELD", { pc: true });
		a.scripts[0] = recorder(log);
		a.stats.seedBase(stat, 1);
		a.ticks = a.globalId;
		// Scriptable.cpp:306–307: GetStat(IE_CASTERHOLD) || GetStat(IE_SUMMONDISABLE).
		assert.equal(a.tickScripting({ game, map, world: game }), false);
		assert.deepEqual(log, []);
	}
});

test("paused evaluation still runs the per-pass bookkeeping (Scriptable.cpp:264–272)", () => {
	const { game, map } = setup();
	const a = makeActor(map, game, "HELD2", { pc: true });
	a.scripts[0] = { update: () => ({ fired: true }) };
	a.stats.seedBase(STAT.CASTERHOLD, 1);
	a.addTrigger(0x70, 1);
	a.idleTicks = 9;
	a.internalFlags |= IF_JUSTDIED | IF_REALLYDIED;
	a.ticks = a.globalId;
	assert.equal(a.tickScripting({ game, map, world: game }), false);
	// Upstream does arm/idle-reset/JUSTDIED-burn/decrement BEFORE ExecuteScript,
	// and the casterhold return lives inside ExecuteScript — so a held actor
	// burns the death flag and drains the countdown instead of sticking them.
	assert.equal(a.triggerCountdown, 4, "armed 5, decremented to 4");
	assert.equal(a.idleTicks, 0);
	assert.equal(a.internalFlags & IF_JUSTDIED, 0, "last pass spent despite hold");
	assert.equal(a.triggers.length, 1, "triggers stay pending while suppressed");
});

test("cutscene suppresses scripts but not the bookkeeping", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "DYING-IN-CUTSCENE", { pc: true });
	a.scripts[0] = recorder(log);
	die(a);
	a.ticks = a.globalId;
	game.cutSceneMode = true;
	assert.equal(a.tickScripting({ game, map, world: game }), false);
	assert.deepEqual(log, [], "no script pass in a cutscene (Scriptable.cpp:282–286)");
	// Scriptable.cpp:268 precedes ExecuteScript, so the flag burns even here —
	// a death inside a cutscene must not hold the JUSTDIED window open.
	assert.equal(a.internalFlags & IF_JUSTDIED, 0);
	assert.equal(a.dead, true);
	game.cutSceneMode = false;
});

test("travel regions keep updating while TRAP_DEACTIVATED; triggers do not", () => {
	const { game, map } = setup();
	makeActor(map, game, "PC", { pc: true });
	let travel = 0;
	let silenced = 0;
	let active = 0;
	map.infoPoints.push(
		{ type: 2, flags: 0x100, update() {}, scriptable: { update: () => travel++ } },
		{ type: 1, flags: 0x100, update() {}, scriptable: { update: () => silenced++ } },
		{ type: 1, flags: 0, update() {}, scriptable: { update: () => active++ } },
	);
	map.updateScripts(game);
	// Map.cpp:595–604: wasActive = !(Flags & TRAP_DEACTIVATED) || Type == ST_TRAVEL.
	assert.equal(travel, 1, "ST_TRAVEL exempt");
	assert.equal(silenced, 0, "deactivated trigger silent");
	assert.equal(active, 1);
});

test("an actor that left the map mid-pass no longer scripts from this side", () => {
	const { game, map } = setup();
	const log = [];
	const a = makeActor(map, game, "LEAVER", { pc: true });
	a.scripts[0] = recorder(log);
	const other = new AreaMap({ id: "OTHER" });
	// The area script runs first and can move actors (Map.cpp:424 snapshot
	// law); the run loop re-checks GetCurrentArea (Map.cpp:489–491).
	map.script = {
		update() {
			a.map = other;
		},
	};
	map.updateScripts(game);
	assert.deepEqual(log, []);
});
