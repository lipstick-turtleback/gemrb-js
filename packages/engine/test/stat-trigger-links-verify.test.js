// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the previously-unchecked StatTriggerLinks batch, reviewed
// line-by-line against Triggers.cpp (owner r1216): AnimState, AreaFlag, Frame,
// OnScreen, CalendarDay/GT/LT (+ the typo'd CalanderDay trio), Summoned, Reset,
// InMyGroup, Vacant, IsRotation, IsFacingObject, IsExtendedNight, IsWeather,
// IsCreatureHiddenInShadows, IsPathCriticalObject, InCutSceneMode,
// CheckAreaDiffLevel, NightmareModeOn (+ IsHeartOf Fury alias), Delay,
// RandomStatCheck, Unusable, SystemVariable_Trigger, UsedExit, the EE TODO
// stubs, INI, IsForcedRandomEncounterActive, StuffGlobalRandom, reserved,
// OnIsland, IsSpellTargetValid and PCInStore.

import assert from "node:assert/strict";
import test from "node:test";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import {
	Actor,
	AREA_TYPE,
	AreaMap,
	GAMVersion,
	getOrient,
	HCStrings,
	Highlightable,
	IE,
	IF,
	Modal,
	Point,
	ScriptableType,
	Table,
	TileMap,
	TRIGGER,
} from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

const trig = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	resref0Parameter: "",
	resref1Parameter: "",
	objectParameter: null,
	flags: 0,
	...o,
});

/** GetScriptableFromObject seam: the runtime hands back the trigger's object. */
function rt(target, game = {}, extra = {}) {
	return {
		matching: { getScriptableFromObject: () => target, game },
		log: extra.log,
		rand: extra.rand,
		variables: extra.variables,
		dictionary: extra.dictionary,
		calendar: extra.calendar,
		gameControl: extra.gameControl,
		inCutSceneMode: extra.inCutSceneMode,
		getCurrentStore: extra.getCurrentStore,
		randomNumValue: extra.randomNumValue,
	};
}

const actorFake = (extra = {}) => ({ Type: ScriptableType.ST_ACTOR, getStat: () => 0, ...extra });

// --- AnimState (Triggers.cpp:3250–3259) ---

test("animstate: target actor stance equals int0", () => {
	const target = actorFake({ getStance: () => 5 });
	assert.equal(handlers.animstate(null, trig({ int0Parameter: 5 }), rt(target)), 1);
	assert.equal(handlers.animstate(null, trig({ int0Parameter: 6 }), rt(target)), 0);
	assert.equal(handlers.animstate(null, trig({ int0Parameter: 5 }), rt(null)), 0);
	// As<Actor> rejects non-actors (ST_DOOR target)
	assert.equal(
		handlers.animstate(null, trig({ int0Parameter: 5 }), rt({ Type: ScriptableType.ST_DOOR })),
		0,
	);
});

// --- AreaFlag (Triggers.cpp:2956–2963, gemrb extension) ---

test("areaflag: map AreaFlags bit test; no map returns 1", () => {
	const sender = { getCurrentArea: () => ({ AreaFlags: 0x4 }) };
	assert.equal(handlers.areaflag(sender, trig({ int0Parameter: 0x4 }), rt(null)), 1);
	assert.equal(handlers.areaflag(sender, trig({ int0Parameter: 0x8 }), rt(null)), 0);
	assert.equal(
		handlers.areaflag({ getCurrentArea: () => null }, trig({ int0Parameter: 1 }), rt(null)),
		1,
	);
});

// --- Frame (Triggers.cpp:3891–3907) ---

test("frame: area animation frame within [int0,int1]; null object is a safe 0", () => {
	const sender = {
		getCurrentArea: () => ({
			getAnimation: (name) => (name === "anim1" ? { frame: 3 } : null),
		}),
	};
	assert.equal(
		handlers.frame(
			sender,
			trig({ objectParameter: { objectNameVar: "anim1" }, int0Parameter: 2, int1Parameter: 4 }),
			rt(null),
		),
		1,
	);
	assert.equal(
		handlers.frame(
			sender,
			trig({ objectParameter: { objectNameVar: "anim1" }, int0Parameter: 4, int1Parameter: 5 }),
			rt(null),
		),
		0,
	);
	assert.equal(
		handlers.frame(sender, trig({ objectParameter: null }), rt(null)),
		0,
		"null object avoids the upstream crash",
	);
	assert.equal(
		handlers.frame(sender, trig({ objectParameter: { objectNameVar: "missing" } }), rt(null)),
		0,
	);
	assert.equal(
		handlers.frame(
			{ getCurrentArea: () => null },
			trig({ objectParameter: { objectNameVar: "anim1" } }),
			rt(null),
		),
		0,
	);
});

// --- OnScreen (Triggers.cpp:3717–3725) ---

test("onscreen: launch point inside the GameControl viewport", () => {
	const sender = { Pos: new Point(10, 20) };
	const vp = { pointInside: (p) => p.x >= 0 && p.x < 640 && p.y >= 0 && p.y < 480 };
	assert.equal(
		handlers.onscreen(sender, trig(), rt(null, {}, { gameControl: { getViewport: () => vp } })),
		1,
	);
	assert.equal(
		handlers.onscreen(
			{ Pos: new Point(700, 20) },
			trig(),
			rt(null, {}, { gameControl: { getViewport: () => vp } }),
		),
		0,
	);
	assert.equal(handlers.onscreen(sender, trig(), rt(null)), 0, "no GameControl -> false");
});

// --- CalendarDay/GT/LT (Triggers.cpp:4237–4265) + CalanderDay typo trio ---

const calendarRt = (gameTime) =>
	rt(null, { gameTime, time: { day_size: 86400 } }, { calendar: { getCalendarDay: (d) => d } });

test("calendarday/gt/lt: integer GameTime/day_size day compare (GS calendar)", () => {
	const day2 = calendarRt(2 * 86400 + 1);
	assert.equal(handlers.calendarday(null, trig({ int0Parameter: 2 }), day2), 1);
	assert.equal(handlers.calendarday(null, trig({ int0Parameter: 3 }), day2), 0);
	assert.equal(handlers.calendardaygt(null, trig({ int0Parameter: 1 }), day2), 1);
	assert.equal(handlers.calendardaygt(null, trig({ int0Parameter: 2 }), day2), 0);
	assert.equal(handlers.calendardaylt(null, trig({ int0Parameter: 3 }), day2), 1);
	assert.equal(handlers.calendardaylt(null, trig({ int0Parameter: 2 }), day2), 0);
});

test("calanderday trio — the shipped-scripts spelling dispatches the same law", () => {
	const day2 = calendarRt(2 * 86400);
	assert.equal(handlers.calanderday(null, trig({ int0Parameter: 2 }), day2), 1);
	assert.equal(handlers.calanderdaygt(null, trig({ int0Parameter: 1 }), day2), 1);
	assert.equal(handlers.calanderdaylt(null, trig({ int0Parameter: 3 }), day2), 1);
});

// --- Summoned (Triggers.cpp:4888–4894) / Reset (Triggers.cpp:4898–4905) ---

test("summoned: MatchTrigger(trigger_summoned, summon global ID)", () => {
	const summon = { getGlobalID: () => 7 };
	const sender = { matchTrigger: (id, param) => id === TRIGGER.summoned && param === 7 };
	assert.equal(handlers.summoned(sender, trig(), rt(summon)), 1);
	assert.equal(handlers.summoned(sender, trig(), rt(null)), 0);
	const other = { matchTrigger: (id, param) => id === TRIGGER.summoned && param !== 7 };
	assert.equal(handlers.summoned(other, trig(), rt(summon)), 0);
});

test("reset: trap must be Highlightable (Scriptable::As<Highlightable>)", () => {
	const trap = new Highlightable(ScriptableType.ST_DOOR);
	const gid = trap.getGlobalID();
	const sender = { matchTrigger: (id, param) => id === TRIGGER.reset && param === gid };
	assert.equal(handlers.reset(sender, trig(), rt(trap)), 1);
	// A plain Scriptable is not a Highlightable → upstream returns 0.
	assert.equal(
		handlers.reset(sender, trig(), rt({ Type: ScriptableType.ST_ACTOR, getGlobalID: () => gid })),
		0,
	);
	assert.equal(handlers.reset(sender, trig(), rt(null)), 0);
});

// --- InMyGroup (Triggers.cpp:4088–4104) ---

test("inmygroup: IE_SPECIFIC equality between sender actor and target", () => {
	const sender = actorFake({ getStat: (k) => (k === IE.IE_SPECIFIC ? 3 : 0) });
	const same = actorFake({ getStat: (k) => (k === IE.IE_SPECIFIC ? 3 : 0) });
	const other = actorFake({ getStat: (k) => (k === IE.IE_SPECIFIC ? 4 : 0) });
	assert.equal(handlers.inmygroup(sender, trig(), rt(same)), 1);
	assert.equal(handlers.inmygroup(sender, trig(), rt(other)), 0);
	assert.equal(handlers.inmygroup({ Type: ScriptableType.ST_AREA }, trig(), rt(same)), 0);
});

// --- Vacant (Triggers.cpp:3606–3622) ---

test("vacant: area is vacated once no extended-party member stays", () => {
	const stay = { getInternalFlag: () => 0, isInExtendedParty: () => true };
	const gone = { getInternalFlag: () => IF.USEEXIT, isInExtendedParty: () => true };
	const npc = { getInternalFlag: () => 0, isInExtendedParty: () => false };
	const area = (actors) => ({
		Type: ScriptableType.ST_AREA,
		getActorCount: () => actors.length,
		getActor: (i) => actors[i],
	});
	assert.equal(handlers.vacant(area([stay]), trig(), rt(null)), 0);
	assert.equal(
		handlers.vacant(area([gone, npc]), trig(), rt(null)),
		1,
		"USEEXIT actor does not block",
	);
	assert.equal(handlers.vacant(area([]), trig(), rt(null)), 1);
	assert.equal(handlers.vacant({ Type: ScriptableType.ST_ACTOR }, trig(), rt(null)), 0);
});

// --- IsRotation (Triggers.cpp:3348–3359) / IsFacingObject (Triggers.cpp:3378–3393) ---

test("isrotation: orientation equals int0", () => {
	const target = actorFake({ getOrientation: () => 8 });
	assert.equal(handlers.isrotation(null, trig({ int0Parameter: 8 }), rt(target)), 1);
	assert.equal(handlers.isrotation(null, trig({ int0Parameter: 1 }), rt(target)), 0);
	assert.equal(handlers.isrotation(null, trig(), rt(null)), 0);
});

test("isfacingobject: sender orientation equals GetOrient(sender, target)", () => {
	const targetPos = new Point(0, -10);
	const sender = actorFake({
		Pos: new Point(0, 0),
		getOrientation: () => getOrient(new Point(0, 0), targetPos),
	});
	assert.equal(handlers.isfacingobject(sender, trig(), rt({ Pos: targetPos })), 1);
	assert.equal(handlers.isfacingobject(sender, trig(), rt({ Pos: new Point(0, 10) })), 0);
	assert.equal(
		handlers.isfacingobject({ Type: ScriptableType.ST_AREA }, trig(), rt({ Pos: targetPos })),
		0,
	);
	assert.equal(handlers.isfacingobject(sender, trig(), rt(null)), 0);
});

// --- IsExtendedNight (Triggers.cpp:2943–2953) ---

test("isextendednight: AreaType EXTENDED_NIGHT bit; no map returns 1", () => {
	assert.equal(
		handlers.isextendednight(
			{ getCurrentArea: () => ({ AreaType: AREA_TYPE.EXTENDED_NIGHT }) },
			trig(),
			rt(null),
		),
		1,
	);
	assert.equal(
		handlers.isextendednight({ getCurrentArea: () => ({ AreaType: 0 }) }, trig(), rt(null)),
		0,
	);
	assert.equal(handlers.isextendednight({ getCurrentArea: () => null }, trig(), rt(null)), 1);
});

// --- IsWeather (Triggers.cpp:3945–3953, gemrb extension) ---

test("isweather: (WeatherBits & int0) == int1", () => {
	const game = { weatherBits: 0x0a };
	assert.equal(
		handlers.isweather(null, trig({ int0Parameter: 0x02, int1Parameter: 0x02 }), rt(null, game)),
		1,
	);
	assert.equal(
		handlers.isweather(null, trig({ int0Parameter: 0x02, int1Parameter: 0x08 }), rt(null, game)),
		0,
	);
	assert.equal(
		handlers.isweather(null, trig({ int0Parameter: 0x08, int1Parameter: 0x08 }), rt(null, game)),
		1,
	);
	assert.equal(
		handlers.isweather(null, trig({ int0Parameter: 0x08, int1Parameter: 0x02 }), rt(null, game)),
		0,
	);
});

// --- IsCreatureHiddenInShadows (Triggers.cpp:3931–3942) ---

test("iscreaturehiddeninshadows: Modal.State Stealth", () => {
	assert.equal(
		handlers.iscreaturehiddeninshadows(
			actorFake({ Modal: { State: Modal.Stealth } }),
			trig(),
			rt(null),
		),
		1,
	);
	assert.equal(
		handlers.iscreaturehiddeninshadows(
			actorFake({ Modal: { State: Modal.Normal } }),
			trig(),
			rt(null),
		),
		0,
	);
	assert.equal(
		handlers.iscreaturehiddeninshadows({ Type: ScriptableType.ST_AREA }, trig(), rt(null)),
		0,
	);
});

// --- IsPathCriticalObject (Triggers.cpp:3780–3791, MC_PLOT_CRITICAL=0x2000) ---

test("ispathcriticalobject: IE_MC_FLAGS MC_PLOT_CRITICAL bit", () => {
	const plot = actorFake({ getStat: (k) => (k === IE.IE_MC_FLAGS ? 0x2000 : 0) });
	assert.equal(handlers.ispathcriticalobject(null, trig(), rt(plot)), 1);
	assert.equal(
		handlers.ispathcriticalobject(
			null,
			trig(),
			rt(actorFake({ getStat: (k) => (k === IE.IE_MC_FLAGS ? 0x1000 : 0) })),
		),
		0,
	);
	assert.equal(handlers.ispathcriticalobject(null, trig(), rt(null)), 0);
});

// --- InCutSceneMode (Triggers.cpp:3066–3069) ---

test("incutscenemode mirrors core->InCutSceneMode()", () => {
	assert.equal(
		handlers.incutscenemode(null, trig(), rt(null, {}, { inCutSceneMode: () => true })),
		1,
	);
	assert.equal(
		handlers.incutscenemode(null, trig(), rt(null, {}, { inCutSceneMode: () => false })),
		0,
	);
	assert.equal(handlers.incutscenemode(null, trig(), rt(null)), 0);
});

// --- CheckAreaDiffLevel (Triggers.cpp:3572–3577) ---

test("checkareadifflevel: AreaDifficulty == 1 << (int0-1)", () => {
	const game = { getCurrentArea: () => ({ AreaDifficulty: 4 }) };
	assert.equal(handlers.checkareadifflevel(null, trig({ int0Parameter: 3 }), rt(null, game)), 1);
	assert.equal(handlers.checkareadifflevel(null, trig({ int0Parameter: 2 }), rt(null, game)), 0);
	assert.equal(handlers.checkareadifflevel(null, trig({ int0Parameter: 3 }), rt(null, {})), 0);
});

// --- NightmareModeOn (Triggers.cpp:3545–3560) + IsHeartOfFuryModeOn alias ---

test("nightmaremodeon: IWD dictionary, IWD2 HOFMode, other games false", () => {
	const dict = { get: (key, def) => (key === "Nightmare Mode" ? 1 : def) };
	assert.equal(
		handlers.nightmaremodeon(
			null,
			trig(),
			rt(null, { version: GAMVersion.IWD }, { dictionary: dict }),
		),
		1,
	);
	assert.equal(
		handlers.isheartoffurymodeon(
			null,
			trig(),
			rt(null, { version: GAMVersion.IWD }, { dictionary: dict }),
		),
		1,
	);
	assert.equal(
		handlers.nightmaremodeon(
			null,
			trig(),
			rt(null, { version: GAMVersion.BG2 }, { dictionary: dict }),
		),
		0,
	);
	assert.equal(
		handlers.nightmaremodeon(null, trig(), rt(null, { version: GAMVersion.IWD2, hofMode: 1 })),
		1,
	);
	assert.equal(
		handlers.nightmaremodeon(null, trig(), rt(null, { version: GAMVersion.IWD2, hofMode: 0 })),
		0,
	);
});

// --- Delay (Triggers.cpp:3955–3963) ---

test("delay: ScriptTicks modulo; delay <= 1 always true", () => {
	const sender = { ScriptTicks: 12, IdleTicks: 3 };
	assert.equal(handlers.delay(sender, trig({ int0Parameter: 0 }), rt(null)), 1);
	assert.equal(handlers.delay(sender, trig({ int0Parameter: 1 }), rt(null)), 1);
	assert.equal(handlers.delay(sender, trig({ int0Parameter: 4 }), rt(null)), 1, "12%4=0 <= 3");
	assert.equal(handlers.delay(sender, trig({ int0Parameter: 5 }), rt(null)), 1, "12%5=2 <= 3");
	assert.equal(handlers.delay(sender, trig({ int0Parameter: 7 }), rt(null)), 0, "12%7=5 > 3");
});

// --- RandomStatCheck (Triggers.cpp:3987–4015, delta.ids modes) ---

test("randomstatcheck: packed roll vs stat with DM_LOWER/DM_RAISE/DM_SET; unknown mode logs", () => {
	const logs = [];
	const packed = (2 << 12) | (6 << 8) | 3; // dice 2, size 6, bonus 3 → 3+4+4 = 11
	const statOf = (v) => actorFake({ getStat: () => v });
	assert.equal(
		handlers.randomstatcheck(
			null,
			trig({ int0Parameter: IE.IE_STR, int1Parameter: 3, int2Parameter: packed }),
			rt(statOf(11), {}, { rand: () => 4 }),
		),
		1,
		"DM_SET equality",
	);
	assert.equal(
		handlers.randomstatcheck(
			null,
			trig({ int0Parameter: IE.IE_STR, int1Parameter: 1, int2Parameter: packed }),
			rt(statOf(10), {}, { rand: () => 4 }),
		),
		1,
		"DM_LOWER",
	);
	assert.equal(
		handlers.randomstatcheck(
			null,
			trig({ int0Parameter: IE.IE_STR, int1Parameter: 2, int2Parameter: packed }),
			rt(statOf(12), {}, { rand: () => 4 }),
		),
		1,
		"DM_RAISE",
	);
	assert.equal(
		handlers.randomstatcheck(
			null,
			trig({ int0Parameter: IE.IE_STR, int1Parameter: 9, int2Parameter: packed }),
			rt(statOf(11), {}, { rand: () => 4, log: (level, msg) => logs.push(msg) }),
		),
		0,
	);
	assert.match(logs[0] ?? "", /unknown int parameter 1 passed: 9/);
	assert.equal(
		handlers.randomstatcheck(
			null,
			trig({ int0Parameter: IE.IE_STR, int1Parameter: 3, int2Parameter: 3 }),
			rt(statOf(3), {}, { rand: () => 4 }),
		),
		1,
		"dice<1 → bonus only",
	);
});

// --- Unusable (Triggers.cpp:4120–4139) ---

test("unusable: HCStrings::count means usable; item core freed either way", () => {
	const freed = [];
	const gameData = {
		getItem: (ref) => ({ ref }),
		freeItem: (item, ref, freeCore) => freed.push([ref, freeCore]),
	};
	const runtime = rt(null, { services: { gameData } });
	const sender = actorFake({ unusable: () => HCStrings.count });
	assert.equal(handlers.unusable(sender, trig({ resref0Parameter: "sw01" }), runtime), 0);
	assert.deepEqual(freed, [["sw01", true]], "FreeItem(resref, true)");
	freed.length = 0;
	const blocked = actorFake({ unusable: () => HCStrings.count + 1 });
	assert.equal(handlers.unusable(blocked, trig({ resref0Parameter: "sw01" }), runtime), 1);
	assert.deepEqual(freed, [["sw01", true]]);
	assert.equal(handlers.unusable({ Type: ScriptableType.ST_AREA }, trig(), runtime), 0);
	assert.equal(
		handlers.unusable(
			sender,
			trig({ resref0Parameter: "none" }),
			rt(null, { services: { gameData: { getItem: () => null, freeItem: () => {} } } }),
		),
		0,
	);
});

// --- SystemVariable_Trigger (Triggers.cpp:4191–4214, SYSV_*) ---

test("systemvariable snapshots screen/control/reputation/gold into a variable", () => {
	const store = {};
	const variables = { setVariable: (sender, name, value) => (store[name] = value) };
	const game = {
		controlStatus: 9,
		reputation: 20,
		partyGold: 100,
		getCurrentArea: () => ({ services: { gameControl: { getScreenFlags: () => 7 } } }),
	};
	const runtime = rt(null, game, { variables });
	assert.equal(
		handlers.systemvariable(null, trig({ int0Parameter: 0, string0Parameter: "sf" }), runtime),
		1,
	);
	assert.equal(store.sf, 7);
	assert.equal(
		handlers.systemvariable(null, trig({ int0Parameter: 1, string0Parameter: "cs" }), runtime),
		1,
	);
	assert.equal(store.cs, 9);
	assert.equal(
		handlers.systemvariable(null, trig({ int0Parameter: 2, string0Parameter: "rp" }), runtime),
		1,
	);
	assert.equal(store.rp, 20);
	assert.equal(
		handlers.systemvariable(null, trig({ int0Parameter: 3, string0Parameter: "pg" }), runtime),
		1,
	);
	assert.equal(store.pg, 100);
	assert.equal(
		handlers.systemvariable(null, trig({ int0Parameter: 4, string0Parameter: "x" }), runtime),
		0,
	);
	assert.equal(store.x, undefined);
});

// --- UsedExit (Triggers.cpp:4276–4310) ---

test("usedexit: portal table matches the recorded area and exit as typed names", () => {
	const tiles = new TileMap();
	const source = new AreaMap("ar060001", tiles);
	const portal = tiles.addInfoPoint(
		{ name: "ExitA", type: 2, bbox: { x: 0, y: 0, w: 32, h: 32 } },
		source,
	);
	const actor = new Actor({ getHighestProjectileNumber: () => 0 });
	source.addActor(actor, true);
	const table = new Table("2DA V1.0\n0\nAREA REGION\n1 AR060001suffix exitA");
	const otherTable = new Table("2DA V1.0\n0\nAREA REGION\n1 AR060001 exitB");
	const gameData = {
		loadTable(name) {
			assert.equal(name, "sigil");
			return table;
		},
	};
	const runtime = rt(actor, { services: { gameData } });
	const trigger = trig({ resref0Parameter: "sigil" });
	actor.useExit(portal.getGlobalID());
	assert.equal(
		handlers.usedexit(null, trigger, runtime),
		0,
		"pending travel is not a recorded exit",
	);
	actor.useExit(0);
	assert.equal(actor.UsedExit, "ExitA");
	assert.equal(
		handlers.usedexit(null, trigger, runtime),
		1,
		"the area compares at ResRef width and the portal name ignores case",
	);
	assert.equal(
		handlers.usedexit(
			null,
			trigger,
			rt(actor, { services: { gameData: { loadTable: () => otherTable } } }),
		),
		0,
		"a different portal name does not match",
	);
	assert.equal(
		handlers.usedexit(
			null,
			trigger,
			rt(actor, { services: { gameData: { loadTable: () => null } } }),
		),
		0,
	);
	actor.useExit(0);
	assert.equal(actor.UsedExit, "", "clearing an unarmed exit discards the previous portal");
	assert.equal(handlers.usedexit(null, trigger, runtime), 0);
});

test("usedexit: the exit name comparison stops at the ieVariable width", () => {
	const name = "X".repeat(32);
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		InternalFlags: 0,
		LastArea: "ar0600",
		UsedExit: name,
	};
	const table = new Table(`2DA V1.0\n0\nAREA REGION\n1 AR0600 ${name.toLowerCase()}suffix`);
	const runtime = rt(actor, { services: { gameData: { loadTable: () => table } } });
	const trigger = trig({ resref0Parameter: "sigil" });
	assert.equal(handlers.usedexit(null, trigger, runtime), 1);
	actor.LastArea = "";
	assert.equal(handlers.usedexit(null, trigger, runtime), 0);
});

// --- EE TODO stubs (Triggers.cpp:4740–4763) ---

test("WeaponEffectiveVs/WeaponCanDamage: require both actors, log and fail like upstream", () => {
	const logs = [];
	const runtime = rt(null, {}, { log: (level, msg) => logs.push(msg) });
	assert.equal(
		handlers.weaponeffectivevs(
			actorFake(),
			trig(),
			rt(actorFake(), {}, { log: (level, msg) => logs.push(msg) }),
		),
		0,
	);
	assert.match(logs[0] ?? "", /WeaponEffectiveVs has not been implemented yet!/);
	assert.equal(
		handlers.weaponcandamage(
			actorFake(),
			trig(),
			rt(actorFake(), {}, { log: (level, msg) => logs.push(msg) }),
		),
		0,
	);
	assert.match(logs[1] ?? "", /WeaponCanDamage has not been implemented yet!/);
	assert.equal(
		handlers.weaponeffectivevs({ Type: ScriptableType.ST_AREA }, trig(), rt(actorFake())),
		0,
		"non-actor sender fails silently before the TODO log",
	);
});

// --- INI (Triggers.cpp:4765–4778; function-local static stream cache) ---

test("ini scans the cached lua stream for the SetPrivateProfileString probe", () => {
	const lines = [
		"short line",
		"SetPrivateProfileString('Script','cutscene','1') padding padding padding",
	];
	let i = 0;
	const stream = { rewind: () => (i = 0), readLine: () => (i < lines.length ? lines[i++] : null) };
	const gameData = { getResourceStream: (name) => (name === "baldur" ? stream : null) };
	assert.equal(
		handlers.ini(
			null,
			trig({ string0Parameter: "cutscene", int0Parameter: 1 }),
			rt(null, { services: { gameData } }),
		),
		1,
	);
	assert.equal(
		handlers.ini(
			null,
			trig({ string0Parameter: "other", int0Parameter: 1 }),
			rt(null, { services: { gameData } }),
		),
		0,
	);
	// The resolved stream is a process-wide static (Triggers.cpp:4769): a later call
	// without gameData still consults the cached stream.
	assert.equal(
		handlers.ini(null, trig({ string0Parameter: "cutscene", int0Parameter: 1 }), rt(null)),
		1,
	);
});

// --- IsForcedRandomEncounterActive (Triggers.cpp:4834–4838) ---

test("isforcedrandomencounteractive: world map area presence", () => {
	const game = {
		services: { getWorldMap: () => ({ getArea: (ref) => (ref === "AR1000" ? {} : null) }) },
	};
	assert.equal(
		handlers.isforcedrandomencounteractive(
			null,
			trig({ resref0Parameter: "AR1000" }),
			rt(null, game),
		),
		1,
	);
	assert.equal(
		handlers.isforcedrandomencounteractive(
			null,
			trig({ resref0Parameter: "AR2000" }),
			rt(null, game),
		),
		0,
	);
	assert.equal(
		handlers.isforcedrandomencounteractive(
			null,
			trig({ resref0Parameter: "AR1000" }),
			rt(null, {}),
		),
		0,
	);
});

// --- StuffGlobalRandom (Triggers.cpp:3753–3764) ---

test("stuffglobalrandom stamps RandomNumValue % (int0+1) and always returns true", () => {
	const store = [];
	const variables = {
		setVariable: (sender, name, value, resref) => store.push([name, value, resref]),
	};
	assert.equal(
		handlers.stuffglobalrandom(
			null,
			trig({ int0Parameter: 4, string0Parameter: "v", resref1Parameter: "table" }),
			rt(null, {}, { randomNumValue: 7, variables }),
		),
		1,
	);
	assert.deepEqual(store[0], ["v", 2, "table"], "7 % 5 = 2, resref1 forwarded");
	assert.equal(
		handlers.stuffglobalrandom(
			null,
			trig({ int0Parameter: 0xffffffff, string0Parameter: "w" }),
			rt(null, {}, { randomNumValue: 7, variables }),
		),
		1,
	);
	assert.equal(store[1][1], 7, "wraparound max keeps the raw value");
});

// --- reserved/reserved1–3 (GameScript.cpp:413–416) ---

test("reserved link entries are bound to null, as upstream's nullptr (wave-16 W16-S6-05)", () => {
	// ScriptRuntime.evaluateTrigger warns "Unhandled trigger code" once and swaps in False
	// (GameScript.cpp:2078–2083); the old always-false stand-ins hid that line.
	for (const name of ["reserved", "reserved1", "reserved2", "reserved3"]) {
		assert.ok(name in handlers, `${name} is still a link entry`);
		assert.equal(handlers[name], null);
	}
});

// --- OnIsland (Triggers.cpp:423–434; GetPolygon2DA GSUtils.cpp:2157–2188) ---

test("onisland: polygon containment from ISLANDxx.2da, cached per index", () => {
	const rows = [
		[0, 0],
		[100, 0],
		[100, 100],
		[0, 100],
	];
	const gameData = {
		loadTable: (ref) =>
			ref === "ISLAND03" || ref === "ISLAND04"
				? { getRowCount: () => rows.length, queryFieldSigned: (i, c) => rows[i][c] }
				: null,
	};
	const runtime = (pos) => rt({ Pos: pos }, { services: { gameData } });
	assert.equal(handlers.onisland(null, trig({ int0Parameter: 3 }), runtime(new Point(50, 50))), 1);
	assert.equal(
		handlers.onisland(null, trig({ int0Parameter: 4 }), runtime(new Point(200, 200))),
		0,
	);
	assert.equal(
		handlers.onisland(null, trig({ int0Parameter: 5 }), runtime(new Point(50, 50))),
		0,
		"missing table",
	);
	assert.equal(
		handlers.onisland(null, trig({ int0Parameter: 11 }), runtime(new Point(50, 50))),
		0,
		"index >= MAX_ISLAND_POLYGONS",
	);
	assert.equal(
		handlers.onisland(null, trig({ int0Parameter: 3 }), rt(null, { services: { gameData } })),
		0,
		"no target",
	);
});

// --- IsSpellTargetValid (Triggers.cpp:2307–2338; MSO flags GameScript.h:44–49) ---

test("isspelltargetvalid: MSO flags gate null/invalid/have/range limbs", () => {
	const target = actorFake({ Pos: new Point(10, 0), invalidSpellTarget: () => false });
	const sender = actorFake({
		Pos: new Point(0, 0),
		spellbook: { haveSpellById: (id) => id === 42 },
	});
	const runtime = rt(target);
	assert.equal(
		handlers.isspelltargetvalid(sender, trig({ int0Parameter: 42, int1Parameter: 0 }), runtime),
		1,
	);
	assert.equal(
		handlers.isspelltargetvalid(sender, trig({ int0Parameter: 43, int1Parameter: 0 }), runtime),
		0,
		"MSO_IGNORE_HAVE off: missing spell",
	);
	assert.equal(
		handlers.isspelltargetvalid(sender, trig({ int0Parameter: 43, int1Parameter: 8 }), rt(target)),
		1,
		"MSO_IGNORE_HAVE (8) skips the spell check",
	);
	assert.equal(
		handlers.isspelltargetvalid(
			sender,
			trig({ int0Parameter: 42, int1Parameter: 0 }),
			rt({ Type: ScriptableType.ST_DOOR, Pos: new Point(10, 0) }),
		),
		0,
		"non-actor target without MSO_IGNORE_NULL",
	);
	assert.equal(
		handlers.isspelltargetvalid(
			sender,
			trig({ int0Parameter: 42, int1Parameter: 32 }),
			rt({ Type: ScriptableType.ST_DOOR, Pos: new Point(10, 0) }),
		),
		1,
		"MSO_IGNORE_NULL (32) accepts a null target",
	);
	assert.equal(
		handlers.isspelltargetvalid(
			sender,
			trig({ int0Parameter: 42, int1Parameter: 0 }),
			rt(actorFake({ Pos: new Point(10, 0), invalidSpellTarget: () => true })),
		),
		0,
		"MSO_IGNORE_INVALID off: InvalidSpellTarget()",
	);
	assert.equal(handlers.isspelltargetvalid({ Type: ScriptableType.ST_AREA }, trig(), runtime), 0);
});

// --- PCInStore (Triggers.cpp:3706–3712) ---

test("pcinstore mirrors core->GetCurrentStore()", () => {
	assert.equal(handlers.pcinstore(null, trig(), rt(null, {}, { getCurrentStore: () => ({}) })), 1);
	assert.equal(handlers.pcinstore(null, trig(), rt(null, {}, { getCurrentStore: () => null })), 0);
	assert.equal(handlers.pcinstore(null, trig(), rt(null)), 0);
});

// --- HasDLC (Triggers.cpp:4319–4322) ---

test("hasdlc is unconditionally true, with or without a runtime", () => {
	assert.equal(handlers.hasdlc(null, trig(), rt(null)), 1);
	assert.equal(handlers.hasdlc(null, trig(), undefined), 1);
});
