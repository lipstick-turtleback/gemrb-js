// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the stat/state/IDS/time/count trigger batch (StatTriggerLinks.js) and
// the idAllegiance / overrideStatsIDS helpers. Unit tests drive the handlers with
// a controlled runtime; one integration test runs a trigger end-to-end through
// initializeIEScript + ScriptRuntime.evaluateTrigger.

import assert from "node:assert/strict";
import test from "node:test";
import { overrideStatsIDS } from "../src/core/GameScript/GSUtils.js";
import { idsLinks, triggerLinks } from "../src/core/GameScript/ScriptLinks.js";
import {
	idAlignment,
	idAllegiance,
	idClass,
	statTriggerLinks,
} from "../src/core/GameScript/StatTriggerLinks.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import {
	ACT,
	Actor,
	AreaMap,
	bg2TimeStruct,
	CONT_DISABLED,
	Container,
	CREItem,
	CREKnownSpell,
	CREMemorizedSpell,
	CRESpellMemorization,
	CREVersion,
	DOOR_LOCKED,
	Door,
	Game,
	GameData,
	GFFlags,
	IE,
	IE_INV_ITEM,
	IE_ITEM,
	IE_SPELL_TYPE_WIZARD,
	IF,
	IMM,
	INFO_DOOR,
	Inventory,
	ITEM_AT,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	initializeIEScript,
	Orient,
	Point,
	SLOT,
	SLOT_EFFECT,
	Spellbook,
	setDeathVarFormatFromFeature,
	Table,
	TileMap,
	TRIGGER,
} from "../src/index.js";
import { parseIds } from "../src/plugins/IDSImporter/IDSImporter.js";

// Registration order (ScriptTables.js: `triggerLinks` then `statTriggerLinks`), so a
// name registered in both resolves to the canonical first row — the shadowed duplicates
// were deleted in w10 GS-11 and the merged table is what the runtime sees.
const handlers = Object.fromEntries(
	[...triggerLinks, ...statTriggerLinks].map(([name, fn]) => [name, fn]),
);

// An actor with both stat arrays populated (triggers read getStat AND getBase).
function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	a.inventory.setSlotCount(38 + 1); // ReadInventory's BG2 CRE V1.0 size (CREImporter.cpp:898)
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

// A sender that records SetLastTrigger calls instead of relying on saved-trigger
// metadata, so the side effect is observable in isolation.
function mkSender(stats = {}) {
	const a = mkActor(stats);
	a.lastTriggers = [];
	const orig = a.setLastTrigger.bind(a);
	a.setLastTrigger = (id, gid) => {
		a.lastTriggers.push([id, gid]);
		return orig(id, gid);
	};
	return a;
}

// A controlled runtime: matching resolves the trigger's object to `target`.
function rt({ target = null, game = {}, count = 0, vars = {}, features = [], time = 0 } = {}) {
	return {
		matching: {
			getScriptableFromObject: () => target,
			getObjectCount: () => count,
			game: { gameTime: time, inParty: (a) => game.inParty?.(a) ?? -1, ...game },
		},
		variables: { checkVariable: (_s, name, ctx) => vars[`${ctx}:${name}`] ?? null },
		hasFeature: (f) => features.includes(f),
		timeStruct: bg2TimeStruct(),
	};
}

const trig = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	resref0Parameter: "",
	resref1Parameter: "",
	flags: 0,
	objectParameter: null,
	...o,
});

// --- helpers ---

test("idAllegiance: the EA cutoff bands (Objects.cpp:1218)", () => {
	const ea = (v) => mkActor({ [IE.IE_EA]: v });
	assert.equal(idAllegiance(ea(10), IE.EA_GOODCUTOFF), true, "10 <= 30");
	assert.equal(idAllegiance(ea(100), IE.EA_GOODCUTOFF), false);
	assert.equal(idAllegiance(ea(31), IE.EA_NOTGOOD), true, "31 >= 31");
	assert.equal(idAllegiance(ea(10), IE.EA_NOTGOOD), false);
	assert.equal(idAllegiance(ea(255), IE.EA_NOTNEUTRAL), true, "evil");
	assert.equal(idAllegiance(ea(10), IE.EA_NOTNEUTRAL), true, "good");
	assert.equal(idAllegiance(ea(100), IE.EA_NOTNEUTRAL), false, "neutral excluded");
	assert.equal(idAllegiance(ea(199), IE.EA_NOTEVIL), true, "199 <= 199");
	assert.equal(idAllegiance(ea(200), IE.EA_NOTEVIL), false);
	assert.equal(idAllegiance(ea(200), IE.EA_EVILCUTOFF), true, "200 >= 200");
	assert.equal(idAllegiance(ea(199), IE.EA_EVILCUTOFF), false);
	assert.equal(idAllegiance(ea(123), IE.EA_ANYTHING), true, "anything");
	assert.equal(idAllegiance(ea(123), 0), true, "0 matches all");
	assert.equal(idAllegiance(ea(123), 123), true, "exact value");
	assert.equal(idAllegiance(ea(123), 124), false);
});

test("overrideStatsIDS: inert on BG2, remaps on 3ed (GSUtils.cpp:2711)", () => {
	const no = () => false;
	const yes = (f) => f === GFFlags.RULES_3ED;
	assert.equal(overrideStatsIDS(12, no), 12, "BG2 passthrough");
	assert.equal(overrideStatsIDS(12, yes), 25, "3ed 12 -> 25");
	assert.equal(overrideStatsIDS(89, yes), 152, "3ed 89 -> 152 (kit)");
	assert.equal(overrideStatsIDS(50, yes), 50, "unmapped passthrough");
});

// --- allegiance / exists / inparty ---

test("allegiance trigger sets LastTrigger on match", () => {
	const target = mkActor({ [IE.IE_EA]: 255 });
	const sender = mkSender();
	assert.equal(
		handlers.allegiance(sender, trig({ int0Parameter: IE.EA_EVILCUTOFF }), rt({ target })),
		1,
	);
	assert.deepEqual(sender.lastTriggers, [[TRIGGER.allegiance, target.getGlobalID()]]);
	assert.equal(
		handlers.allegiance(sender, trig({ int0Parameter: IE.EA_GOODCUTOFF }), rt({ target })),
		0,
	);
	assert.equal(handlers.allegiance(sender, trig(), rt({ target: null })), 0, "no actor -> 0");
});

test("exists trigger: any resolved scriptable counts", () => {
	const sender = mkSender();
	const target = mkActor();
	assert.equal(handlers.exists(sender, trig(), rt({ target })), 1);
	assert.deepEqual(sender.lastTriggers, [[TRIGGER.exists, target.getGlobalID()]]);
	assert.equal(handlers.exists(sender, trig(), rt({ target: null })), 0);
});

test("inparty: party membership, dead/hidden veto, allowdead variant", () => {
	const member = mkActor({ [IE.IE_EA]: 2 });
	const sender = mkSender();
	const inPartyGame = { inParty: (a) => (a === member ? 0 : -1) };
	// objectParameter present -> resolve target
	const t = trig({ objectParameter: { objectName: "x" } });
	assert.equal(handlers.inparty(sender, t, rt({ target: member, game: inPartyGame })), 1);
	// dead member is vetoed unless allowdead
	member.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(
		handlers.inparty(sender, t, rt({ target: member, game: inPartyGame })),
		0,
		"dead vetoed",
	);
	assert.equal(
		handlers.inpartyallowdead(sender, t, rt({ target: member, game: inPartyGame })),
		1,
		"allowdead passes",
	);
	// avatar-removed (maze) vetoed even when alive
	member.Modified[IE.IE_STATE_ID] = 0;
	member.Modified[IE.IE_AVATARREMOVAL] = 1;
	assert.equal(
		handlers.inparty(sender, t, rt({ target: member, game: inPartyGame })),
		0,
		"maze vetoed",
	);
	// no objectParameter -> checks the sender itself
	const solo = mkSender({ [IE.IE_EA]: 2 });
	assert.equal(
		handlers.inparty(solo, trig(), rt({ game: { inParty: (a) => (a === solo ? 1 : -1) } })),
		1,
	);
});

// --- dead ---

test("dead: object path (missing actor = dead) and death-global path", () => {
	const sender = mkSender();
	const alive = mkActor({ [IE.IE_STATE_ID]: 0 });
	const dead = mkActor({ [IE.IE_STATE_ID]: IE.STATE_DEAD });
	assert.equal(handlers.dead(sender, trig(), rt({ target: alive })), 0);
	assert.equal(handlers.dead(sender, trig(), rt({ target: dead })), 1);
	assert.equal(handlers.dead(sender, trig(), rt({ target: null })), 1, "missing actor counts dead");
	// death-global path: SPRITE_IS_DEAD<name> in GLOBAL
	const vars = { "GLOBAL:SPRITE_IS_DEADIMOEN": 1 };
	assert.equal(handlers.dead(sender, trig({ string0Parameter: "IMOEN" }), rt({ vars })), 1);
	assert.equal(
		handlers.dead(sender, trig({ string0Parameter: "MINSC" }), rt({ vars })),
		0,
		"unset -> 0",
	);
	// KAPUTZ path uses <name>_DEAD in KAPUTZ
	const kvars = { "KAPUTZ:IMOEN_DEAD": 2 };
	assert.equal(
		handlers.dead(
			sender,
			trig({ string0Parameter: "IMOEN" }),
			rt({ vars: kvars, features: [GFFlags.HAS_KAPUTZ] }),
		),
		1,
	);
});

// --- HP family ---

test("hp/hpgt/hplt compare signed base HP, all set hpgt", () => {
	const target = mkActor({ [IE.IE_HITPOINTS]: 10 });
	const sender = mkSender();
	const r = rt({ target });
	assert.equal(handlers.hp(sender, trig({ int0Parameter: 10 }), r), 1);
	assert.equal(handlers.hp(sender, trig({ int0Parameter: 9 }), r), 0);
	assert.equal(handlers.hpgt(sender, trig({ int0Parameter: 9 }), r), 1);
	assert.equal(handlers.hpgt(sender, trig({ int0Parameter: 10 }), r), 0);
	assert.equal(handlers.hplt(sender, trig({ int0Parameter: 11 }), r), 1);
	assert.equal(handlers.hplt(sender, trig({ int0Parameter: 10 }), r), 0);
	assert.ok(
		sender.lastTriggers.every(([id]) => id === TRIGGER.hpgt),
		"all use trigger_hpgt",
	);
	// base (not modified) HP is what's compared
	target.Modified[IE.IE_HITPOINTS] = 99;
	assert.equal(handlers.hp(sender, trig({ int0Parameter: 10 }), r), 1, "reads GetBase");
});

// --- state checks ---

test("statecheck / extendedstatecheck test the state bitmasks", () => {
	const target = mkActor({
		[IE.IE_STATE_ID]: IE.STATE_DEAD | IE.STATE_STUNNED,
		[IE.IE_EXTSTATE_ID]: 0x40,
	});
	const sender = mkSender();
	const r = rt({ target });
	assert.equal(handlers.statecheck(sender, trig({ int0Parameter: IE.STATE_DEAD }), r), 1);
	assert.equal(handlers.statecheck(sender, trig({ int0Parameter: IE.STATE_CHARMED }), r), 0);
	assert.equal(handlers.extendedstatecheck(sender, trig({ int0Parameter: 0x40 }), r), 1);
	assert.equal(handlers.extendedstatecheck(sender, trig({ int0Parameter: 0x80 }), r), 0);
});

// --- IDS stat triggers ---

test("race/gender/general/specifics/kit match their stats", () => {
	const target = mkActor({
		[IE.IE_RACE]: 3,
		[IE.IE_SEX]: 2,
		[IE.IE_GENERAL]: 1,
		[IE.IE_SPECIFIC]: 7,
		[IE.IE_KIT]: 0x4000,
	});
	const sender = mkSender();
	const r = rt({ target });
	assert.equal(handlers.race(sender, trig({ int0Parameter: 3 }), r), 1);
	assert.equal(handlers.race(sender, trig({ int0Parameter: 4 }), r), 0);
	assert.equal(handlers.gender(sender, trig({ int0Parameter: 2 }), r), 1);
	assert.equal(handlers.general(sender, trig({ int0Parameter: 1 }), r), 1);
	assert.equal(handlers.specifics(sender, trig({ int0Parameter: 7 }), r), 1);
	assert.equal(handlers.kit(sender, trig({ int0Parameter: 0x4000 }), r), 1);
	assert.equal(handlers.kit(sender, trig({ int0Parameter: 0x8000 }), r), 0);
	// general/specifics fall back to the sender when no target resolves
	const solo = mkSender({ [IE.IE_GENERAL]: 5 });
	assert.equal(
		handlers.general(solo, trig({ int0Parameter: 5 }), rt({ target: null })),
		1,
		"sender fallback",
	);
	assert.equal(
		handlers.race(sender, trig({ int0Parameter: 3 }), rt({ target: null })),
		0,
		"race has no fallback",
	);
});

// --- CheckStat family ---

test("checkstat/gt/lt compare the stat, veto ENCUMBRANCE, honor 3ed remap", () => {
	const target = mkActor({ [IE.IE_STR]: 18 });
	const sender = mkSender();
	const r = rt({ target });
	const s = (stat, val) => trig({ int1Parameter: stat, int0Parameter: val });
	assert.equal(handlers.checkstat(sender, s(IE.IE_STR, 18), r), 1);
	assert.equal(handlers.checkstatgt(sender, s(IE.IE_STR, 17), r), 1);
	assert.equal(handlers.checkstatlt(sender, s(IE.IE_STR, 19), r), 1);
	assert.equal(handlers.checkstat(sender, s(IE.IE_STR, 17), r), 0);
	// ENCUMBRANCE is always vetoed
	assert.equal(handlers.checkstat(sender, s(IE.IE_ENCUMBRANCE, 0), r), 0);
	assert.equal(handlers.checkstatgt(sender, s(IE.IE_ENCUMBRANCE, -1), r), 0);
	// 3ed remap: precompiled stat 89 -> 152 (IE_KIT)
	const kitted = mkActor({ [IE.IE_KIT]: 0x4000 });
	const r3 = rt({ target: kitted, features: [GFFlags.RULES_3ED] });
	const pre = trig({ int1Parameter: 89, int0Parameter: 0x4000, flags: 16 /* TF_PRECOMPILED */ });
	assert.equal(handlers.checkstat(sender, pre, r3), 1, "89 remapped to kit 152");
});

// --- Time family ---

// bg2TimeStruct: hour_sec=300, defaultTicksPerSec=15 -> hour_size=4500 ticks.
// schedule() reads getHour(time - hour_size/2), so a gameTime of h*4500 lands in
// schedule bit h-1 (the half-hour offset centers bit h-1 on hour h).
const ticksAtHour = (h) => h * 4500;

test("time/timegt/timelt use the hour schedule masks", () => {
	const sender = mkSender();
	// At hour 10, Time(10) matches; Time(9) does not.
	const r10 = rt({ time: ticksAtHour(10) });
	assert.equal(handlers.time(sender, trig({ int0Parameter: 10 }), r10), 1);
	assert.equal(handlers.time(sender, trig({ int0Parameter: 9 }), r10), 0);
	// hour 0 maps to 24 -> schedule bit 23, live in the 23:30–24:00 window.
	// (A literal 24 is rejected by the >23 guard before the 0->24 conversion.)
	assert.equal(
		handlers.time(sender, trig({ int0Parameter: 0 }), rt({ time: 106500 })),
		1,
		"0 -> 24",
	);
	assert.equal(handlers.time(sender, trig({ int0Parameter: 24 }), r10), 0, "literal 24 rejected");
	assert.equal(handlers.time(sender, trig({ int0Parameter: 25 }), r10), 0, "out of range");
	// TimeGT(9) at hour 10 -> true; TimeLT(11) at hour 10 -> true
	assert.equal(handlers.timegt(sender, trig({ int0Parameter: 9 }), r10), 1);
	assert.equal(handlers.timelt(sender, trig({ int0Parameter: 11 }), r10), 1);
	assert.equal(
		handlers.timegt(sender, trig({ int0Parameter: 10 }), r10),
		0,
		"not strictly greater",
	);
});

test("timeofday: day/dusk/night/morning bands", () => {
	const sender = mkSender();
	const at = (h, p) =>
		handlers.timeofday(sender, trig({ int0Parameter: p }), rt({ time: ticksAtHour(h) }));
	assert.equal(at(12, 0), 1, "noon is day");
	assert.equal(at(6, 0), 0, "6 is not day");
	assert.equal(at(21, 1), 1, "21 is dusk");
	assert.equal(at(23, 2), 1, "23 is night");
	assert.equal(at(3, 2), 1, "3 is night");
	assert.equal(at(6, 3), 1, "6 is morning");
	assert.equal(at(7, 3), 0, "7 is not morning");
});

// --- NumCreatures ---

test("numcreature/lt/gt compare the object count (GameScript.cpp:314–316)", () => {
	const sender = mkSender();
	assert.equal(handlers.numcreature(sender, trig({ int0Parameter: 3 }), rt({ count: 3 })), 1);
	assert.equal(handlers.numcreature(sender, trig({ int0Parameter: 2 }), rt({ count: 3 })), 0);
	assert.equal(handlers.numcreaturelt(sender, trig({ int0Parameter: 4 }), rt({ count: 3 })), 1);
	assert.equal(handlers.numcreaturegt(sender, trig({ int0Parameter: 2 }), rt({ count: 3 })), 1);
	assert.equal(handlers.numcreaturegt(sender, trig({ int0Parameter: 3 }), rt({ count: 3 })), 0);
});

// --- integration through the runtime dispatch ---

function initTriggers(trigger, { runtimeOptions, game = new Game() } = {}) {
	const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
ADDITIONAL_RECT 1
EXTRA_PARAMETERS_COUNT 1
TRIGGER_POINT 1
DIALOG_IDS_COUNT 2 gender race
DIALOG_IDS_ORDER 0 2 1`;
	const source = {
		trigger: `IDS\n${trigger}`,
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	return initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
		runtimeOptions,
		game,
	}).runtime;
}

test("creature-count variants compare counts, summed modified levels and living party size", () => {
	const game = new Game();
	const runtime = initTriggers(
		`0x4001 NumCreature(O:Object*,I:Count*)
0x4002 NumCreatureGT(O:Object*,I:Count*)
0x4003 NumCreatureLT(O:Object*,I:Count*)
0x4004 NumCreaturesAtMyLevel(O:Object*,I:Mode*)
0x4005 NumCreaturesGTMyLevel(O:Object*,I:Mode*)
0x4006 NumCreaturesLTMyLevel(O:Object*,I:Mode*)
0x4007 NumCreatureVsParty(O:Object*,I:Count*)
0x4008 NumCreatureVsPartyGT(O:Object*,I:Count*)
0x4009 NumCreatureVsPartyLT(O:Object*,I:Count*)
0x400A PartyLevelVs(O:Object*,I:Count*)
0x400B PartyLevelVsGT(O:Object*,I:Count*)
0x400C PartyLevelVsLT(O:Object*,I:Count*)`,
		{ game },
	);
	const sender = mkActor({ [IE.IE_LEVEL]: 2 });
	const target = mkActor({ [IE.IE_LEVEL]: 8 });
	target.Modified[IE.IE_LEVEL] = 2;
	target.setScriptName("enemy");
	const area = new AreaMap("count-test");
	area.addActor(sender, true);
	area.addActor(target, true);
	game.pcs.push(sender, mkActor(), mkActor({ [IE.IE_STATE_ID]: IE.STATE_DEAD }));
	const evaluate = (name, value, object = "enemy") =>
		runtime.evaluateString(sender, `${name}("${object}",${value})`);

	assert.equal(evaluate("NumCreature", 1), 1);
	assert.equal(evaluate("NumCreatureGT", 0), 1);
	assert.equal(evaluate("NumCreatureLT", 2), 1);
	assert.equal(evaluate("NumCreature", 1, "missing"), 0);
	assert.equal(evaluate("NumCreaturesAtMyLevel", 0), 0);
	assert.equal(evaluate("NumCreaturesAtMyLevel", 1), 1);
	assert.equal(evaluate("NumCreaturesLTMyLevel", 0), 1);
	assert.equal(evaluate("NumCreaturesLTMyLevel", 1), 0);
	target.Modified[IE.IE_LEVEL] = 3;
	assert.equal(evaluate("NumCreaturesGTMyLevel", -1), 1);
	assert.equal(evaluate("NumCreaturesGTMyLevel", 0), 0);

	for (const name of ["NumCreatureVsParty", "PartyLevelVs"]) {
		assert.equal(evaluate(name, -1), 1, "one matching creature minus two living PCs");
		assert.equal(evaluate(`${name}GT`, -2), 1);
		assert.equal(evaluate(`${name}GT`, -1), 0);
		assert.equal(evaluate(`${name}LT`, 0), 1);
		assert.equal(evaluate(`${name}LT`, -1), 0);
	}
});

test("CalledByName, IsScriptName and Name compare the resolved actor's scripting name", () => {
	const runtime = initTriggers(`0x4001 CalledByName(O:Object*,S:Name*)
0x4002 IsScriptName(O:Object*,S:Name*)
0x4003 Name(O:Object*,S:Name*)`);
	const area = new AreaMap("name-test");
	const sender = mkActor();
	const target = mkActor();
	const scriptName = "AnActorWithThirtyTwoCharsInNameX";
	assert.equal(scriptName.length, 32);
	target.setScriptName(scriptName);
	area.addActor(sender, true);
	area.addActor(target, true);
	const evaluate = (text) => runtime.evaluateString(sender, text);
	for (const name of ["CalledByName", "IsScriptName", "Name"]) {
		assert.equal(evaluate(`${name}("${scriptName}","${scriptName.toUpperCase()}ignored")`), 1);
		assert.equal(evaluate(`${name}("${scriptName}","someone-else")`), 0);
		assert.equal(evaluate(`${name}("unknown","${scriptName}")`), 0);
	}
});

test("IsCreatureAreaFlag and CheckDoorFlags match any requested bit on the matching entity type", () => {
	const runtime = initTriggers(`0x4001 IsCreatureAreaFlag(O:Object*,I:Flags*)
0x4002 CheckDoorFlags(O:Object*,I:Flags*)`);
	const tileMap = new TileMap();
	const area = new AreaMap("flags-test", tileMap);
	const actor = mkActor({ [IE.IE_MC_FLAGS]: IE.MC_WAS_MAGE });
	actor.setScriptName("scout");
	actor.Modified[IE.IE_MC_FLAGS] = IE.MC_PLOT_CRITICAL;
	area.addActor(actor, true);
	const door = new Door();
	door.setScriptName("gate");
	door.setMap(area);
	door.Flags = DOOR_LOCKED;
	tileMap.addDoor(door);
	const evaluate = (text) => runtime.evaluateString(actor, text);
	assert.equal(evaluate(`IsCreatureAreaFlag("scout",${IE.MC_PLOT_CRITICAL | 1})`), 1);
	assert.equal(evaluate(`IsCreatureAreaFlag("scout",${IE.MC_WAS_MAGE})`), 0);
	assert.equal(evaluate(`IsCreatureAreaFlag("gate",${DOOR_LOCKED})`), 0);
	assert.equal(evaluate(`CheckDoorFlags("gate",${DOOR_LOCKED | 1})`), 1);
	assert.equal(evaluate('CheckDoorFlags("gate",0)'), 0);
	assert.equal(evaluate('CheckDoorFlags("gate",1)'), 0);
	assert.equal(evaluate(`CheckDoorFlags("scout",${IE.MC_PLOT_CRITICAL})`), 0);
});

test("ModalState uses the sender without an operand and ModalStateObject can select another actor", () => {
	const runtime = initTriggers(`0x4001 ModalState(I:State*)
0x4002 ModalStateObject(O:Object*,I:State*)`);
	const area = new AreaMap("modal-test");
	const sender = mkActor();
	const target = mkActor();
	target.setScriptName("scout");
	sender.Modal.State = Modal.DetectTraps;
	target.Modal.State = Modal.Stealth;
	area.addActor(sender, true);
	area.addActor(target, true);
	const evaluate = (text) => runtime.evaluateString(sender, text);
	assert.equal(evaluate(`ModalState(${Modal.DetectTraps})`), 1);
	assert.equal(evaluate(`ModalState(${Modal.Stealth})`), 0);
	assert.equal(evaluate(`ModalStateObject("scout",${0x10000 + Modal.Stealth})`), 1);
	assert.equal(evaluate(`ModalStateObject("scout",${Modal.DetectTraps})`), 0);
	assert.equal(evaluate(`ModalStateObject("unknown",${Modal.Stealth})`), 0);
});

test("MovementRate, GT and LT compare the base rate, using zero when the actor is immobile", () => {
	const runtime = initTriggers(`0x4001 MovementRate(O:Object*,I:Rate*)
0x4002 MovementRateGT(O:Object*,I:Rate*)
0x4003 MovementRateLT(O:Object*,I:Rate*)`);
	const area = new AreaMap("rate-test");
	const sender = mkActor();
	const target = mkActor({ [IE.IE_MOVEMENTRATE]: 8 });
	target.setScriptName("scout");
	target.Modified[IE.IE_MOVEMENTRATE] = 16;
	area.addActor(sender, true);
	area.addActor(target, true);
	const evaluate = (text) => runtime.evaluateString(sender, text);
	assert.equal(evaluate('MovementRate("scout",8)'), 1);
	assert.equal(evaluate('MovementRateGT("scout",7)'), 1);
	assert.equal(evaluate('MovementRateGT("scout",8)'), 0);
	assert.equal(evaluate('MovementRateLT("scout",9)'), 1);
	assert.equal(evaluate('MovementRateLT("scout",8)'), 0);
	for (const suffix of ["", "GT", "LT"]) {
		assert.equal(evaluate(`MovementRate${suffix}("unknown",8)`), 0);
	}
	target.Modified[IE.IE_HELD] = 1;
	assert.equal(evaluate('MovementRate("scout",0)'), 1);
	assert.equal(evaluate('MovementRateGT("scout",-1)'), 1);
	assert.equal(evaluate('MovementRateLT("scout",1)'), 1);
});

test("Internal, GT and LT compare signed modified stats at indices 0 through 15", () => {
	const runtime = initTriggers(`0x4001 Internal(O:Object*,I:Index*,I:Value*)
0x4002 InternalGT(O:Object*,I:Index*,I:Value*)
0x4003 InternalLT(O:Object*,I:Index*,I:Value*)`);
	const sender = mkActor();
	const target = mkActor({ [IE.IE_INTERNAL_0 + 15]: 5 });
	target.Modified[IE.IE_INTERNAL_0 + 15] = 0xfffffffe;
	target.setScriptName("scout");
	const area = new AreaMap("internal-test");
	area.addActor(sender, true);
	area.addActor(target, true);
	const evaluate = (text) => runtime.evaluateString(sender, text);
	assert.equal(evaluate('Internal("scout",0,0)'), 1);
	assert.equal(evaluate('Internal("scout",15,-2)'), 1);
	assert.equal(evaluate('Internal("scout",15,5)'), 0);
	assert.equal(evaluate('InternalGT("scout",15,-3)'), 1);
	assert.equal(evaluate('InternalLT("scout",15,-1)'), 1);
	for (const name of ["Internal", "InternalGT", "InternalLT"]) {
		assert.equal(evaluate(`${name}("scout",16,-2)`), 0);
		assert.equal(evaluate(`${name}("scout",-1,-2)`), 0);
	}
	assert.equal(evaluate('Internal("missing",0,0)'), 0);
});

test("ClassLevel and LevelInClass variants keep their distinct operand orders and unsigned level", () => {
	const runtime = initTriggers(`0x4001 ClassLevel(O:Object*,I:Class*,I:Level*)
0x4002 ClassLevelGT(O:Object*,I:Class*,I:Level*)
0x4003 ClassLevelLT(O:Object*,I:Class*,I:Level*)
0x4004 LevelInClass(O:Object*,I:Level*,I:Class*)
0x4005 LevelInClassGT(O:Object*,I:Level*,I:Class*)
0x4006 LevelInClassLT(O:Object*,I:Level*,I:Class*)`);
	const area = new AreaMap("class-test");
	const bg = mkActor(
		{ [IE.IE_CLASS]: 2, [IE.IE_LEVEL]: 7 },
		{
			gameData: { getClassLevelInfo: () => ({ playerClass: true }) },
			levelStats: [null, [IE.IE_LEVEL]],
		},
	);
	bg.setScriptName("fighter");
	area.addActor(bg, true);
	const iwd = mkActor(
		{ [IE.IE_LEVELCLERIC]: 9 },
		{
			classesiwd2: [0, 0, 0, 0, 0, 3],
		},
	);
	iwd.creVersion = CREVersion.V2_2;
	iwd.setScriptName("cleric");
	area.addActor(iwd, true);
	const evaluate = (text) => runtime.evaluateString(bg, text);
	assert.equal(evaluate('ClassLevel("fighter",2,7)'), 1);
	assert.equal(evaluate('ClassLevelGT("fighter",2,6)'), 1);
	assert.equal(evaluate('ClassLevelGT("fighter",2,7)'), 0);
	assert.equal(evaluate('ClassLevelLT("fighter",2,8)'), 1);
	assert.equal(evaluate('ClassLevelGT("fighter",2,-1)'), 0);
	assert.equal(
		evaluate('ClassLevel("fighter",-1,7)'),
		1,
		"invalid BG class ID falls back to fighter",
	);
	assert.equal(evaluate('ClassLevel("missing",2,0)'), 0);
	assert.equal(evaluate('LevelInClass("cleric",9,3)'), 1);
	assert.equal(evaluate('LevelInClass("cleric",3,9)'), 0);
	assert.equal(evaluate('LevelInClassGT("cleric",8,3)'), 1);
	assert.equal(evaluate('LevelInClassGT("cleric",9,3)'), 0);
	assert.equal(evaluate('LevelInClassLT("cleric",-1,3)'), 1);
	assert.equal(evaluate('LevelInClass("cleric",0,99)'), 1, "unknown IWD2 class ID has zero levels");
});

test("UnselectableVariable variants compare the resolved scriptable's unsigned timer", () => {
	const runtime = initTriggers(`0x4001 UnselectableVariable(O:Object*,I:Time*)
0x4002 UnselectableVariableGT(O:Object*,I:Time*)
0x4003 UnselectableVariableLT(O:Object*,I:Time*)`);
	const tileMap = new TileMap();
	const area = new AreaMap("timer-test", tileMap);
	const actor = mkActor();
	area.addActor(actor, true);
	const door = new Door();
	door.setMap(area);
	door.setScriptName("gate");
	tileMap.addDoor(door);
	const evaluate = (text) => runtime.evaluateString(actor, text);
	door.UnselectableTimer = 6;
	assert.equal(evaluate('UnselectableVariable("gate",6)'), 1);
	assert.equal(evaluate('UnselectableVariableGT("gate",5)'), 1);
	assert.equal(evaluate('UnselectableVariableLT("gate",7)'), 1);
	assert.equal(evaluate('UnselectableVariableGT("gate",6)'), 0);
	assert.equal(evaluate('UnselectableVariableLT("gate",6)'), 0);
	assert.equal(evaluate('UnselectableVariableLT("gate",-1)'), 1);
	assert.equal(evaluate('UnselectableVariable("missing",0)'), 0);
	door.UnselectableTimer = 0xffffffff;
	assert.equal(evaluate('UnselectableVariable("gate",-1)'), 1);
});

test("CombatCounter variants compare unsigned ticks and use strict inequalities", () => {
	const game = new Game();
	game.combatCounter = 15;
	const runtime = initTriggers(
		`0x4001 CombatCounter(I:Ticks*)
0x4002 CombatCounterGT(I:Ticks*)
0x4003 CombatCounterLT(I:Ticks*)`,
		{ game },
	);
	const evaluate = (text) => runtime.evaluateString(null, text);
	assert.equal(evaluate("CombatCounter(15)"), 1);
	assert.equal(evaluate("CombatCounterGT(14)"), 1);
	assert.equal(evaluate("CombatCounterLT(16)"), 1);
	assert.equal(evaluate("CombatCounterGT(15)"), 0);
	assert.equal(evaluate("CombatCounterLT(15)"), 0);
	assert.equal(evaluate("CombatCounterLT(-1)"), 1);
});

test("AnyPCSeesEnemy searches all loaded maps and requires a visible scheduled hostile", () => {
	const game = new Game();
	game.gameTime = 7 * game.time.hour_size;
	const runtime = initTriggers("0x4001 AnyPCSeesEnemy()", { game });
	const current = new AreaMap("AR0100");
	game.setMap(current);
	game.addMap(current);
	const remote = new AreaMap("AR0200", new TileMap({ XCellCount: 2, YCellCount: 2 }));
	game.addMap(remote);
	const enemy = mkActor({ [IE.IE_EA]: IE.EA_EVILCUTOFF });
	enemy.appearance = 1 << 6;
	enemy.setPos(new Point(0, 0));
	remote.addActor(enemy, true);
	const evaluate = () => runtime.evaluateString(null, "AnyPCSeesEnemy()");
	assert.equal(evaluate(), 0);
	remote.visibleBitmap.set(0, true);
	assert.equal(evaluate(), 1, "the hostile is in a different loaded area");
	game.gameTime += game.time.hour_size;
	assert.equal(evaluate(), 0, "a visible unscheduled actor is skipped");
});

test("CanTurn uses signed level difference for undead and lets evil clerics target paladins", () => {
	const runtime = initTriggers("0x4001 CanTurn(O:Object*,I:Difference*)");
	const area = new AreaMap("canturn-test");
	const cleric = mkActor({ [IE.IE_TURNUNDEADLEVEL]: 6, [IE.IE_ALIGNMENT]: IE.AL_LAWFUL_GOOD });
	const target = mkActor({ [IE.IE_GENERAL]: IE.GEN_UNDEAD, [IE.IE_LEVEL]: 8 });
	target.setScriptName("target");
	area.addActor(cleric, true);
	area.addActor(target, true);
	const paladin = mkActor({ [IE.IE_LEVELPALADIN]: 3, [IE.IE_CLASSLEVELSUM]: 3 });
	paladin.creVersion = CREVersion.V2_2;
	paladin.setScriptName("paladin");
	area.addActor(paladin, true);
	const evaluate = (text) => runtime.evaluateString(cleric, text);
	assert.equal(evaluate('CanTurn("target",-2)'), 1);
	assert.equal(evaluate('CanTurn("target",-1)'), 0);
	assert.equal(evaluate('CanTurn("paladin",3)'), 0);
	cleric.Modified[IE.IE_ALIGNMENT] = IE.AL_LAWFUL_EVIL;
	assert.equal(evaluate('CanTurn("paladin",3)'), 1);
	assert.equal(evaluate('CanTurn("paladin",4)'), 0);
	assert.equal(evaluate('CanTurn("missing",-10)'), 0);
});

test("IsAnimationID compares the low word on both operands", () => {
	const runtime = initTriggers("0x4001 IsAnimationID(O:Object*,I:Animation*)");
	const actor = mkActor({ [IE.IE_ANIMATION_ID]: 1 });
	actor.Modified[IE.IE_ANIMATION_ID] = 0x16200;
	actor.setScriptName("scout");
	new AreaMap("anim-test").addActor(actor, true);
	assert.equal(runtime.evaluateString(actor, 'IsAnimationID("scout",0x26200)'), 1);
	assert.equal(runtime.evaluateString(actor, 'IsAnimationID("scout",0x16201)'), 0);
	assert.equal(runtime.evaluateString(actor, 'IsAnimationID("missing",0x6200)'), 0);
});

test("ButtonDisabled returns the actual disabled bit, with bard song and screen exceptions", () => {
	const runtime = initTriggers("0x4001 ButtonDisabled(I:Button*)");
	const actor = mkActor({
		[IE.IE_DISABLEDBUTTON]: (1 << ACT.BARDSONG) | (1 << 14) | (1 << 3),
	});
	const evaluate = (button, sender = actor) =>
		runtime.evaluateString(sender, `ButtonDisabled(${button})`);
	assert.equal(evaluate(10), 1 << ACT.BARDSONG);
	assert.equal(evaluate(3), 1 << 3);
	assert.equal(evaluate(14), 0);
	assert.equal(evaluate(4), 0);
	assert.equal(evaluate(35), 0);
	assert.equal(evaluate(10, new Door()), 0);
});

test("OwnsFloaterMessage tracks the resolved non-actor's display state", () => {
	const runtime = initTriggers("0x4001 OwnsFloaterMessage(O:Object*)");
	const actor = mkActor();
	const tileMap = new TileMap();
	const area = new AreaMap("floater-test", tileMap);
	const door = new Door();
	door.setScriptName("gate");
	door.setMap(area);
	tileMap.addDoor(door);
	area.addActor(actor, true);
	const evaluate = () => runtime.evaluateString(actor, 'OwnsFloaterMessage("gate")');
	assert.equal(evaluate(), 0);
	door.overHead.setText("Held fast");
	assert.equal(evaluate(), 1);
	door.overHead.setText("");
	assert.equal(evaluate(), 0);
	assert.equal(runtime.evaluateString(actor, 'OwnsFloaterMessage("missing")'), 0);
});

test("integration: a registered stat trigger evaluates through ScriptRuntime", () => {
	const runtime = initTriggers("0x37 StateCheck(O:Object*,I:State*)\n0x23 True()");
	// A sender with a resolved target whose STATE_ID has the DEAD bit.
	const target = mkActor({ [IE.IE_STATE_ID]: IE.STATE_DEAD });
	const sender = mkSender();
	runtime.matching.getScriptableFromObject = () => target;
	const trigger = {
		triggerID: 0x37,
		int0Parameter: IE.STATE_DEAD,
		flags: 0,
		objectParameter: null,
	};
	assert.equal(runtime.evaluateTrigger(trigger, sender), 1, "StateCheck dispatches to the handler");
	assert.equal(runtime.evaluateTrigger({ ...trigger, int0Parameter: IE.STATE_CHARMED }, sender), 0);
});

test("IsFacingSavedRotation compares the current facing with the resolved actor's saved stat", () => {
	const runtime = initTriggers("0x4001 IsFacingSavedRotation(O:Object*)");
	const actor = mkActor({ [IE.IE_SAVEDFACE]: Orient.E });
	const map = new AreaMap();
	map.addActor(actor, true);
	const evaluate = (sender) =>
		runtime.evaluateTrigger({ triggerID: 1, objectParameter: null }, sender);
	actor.setOrientation(Orient.E, false);
	assert.equal(evaluate(actor), 1);
	actor.setOrientation(Orient.W, false);
	assert.equal(evaluate(actor), 0);
	const door = new Door();
	door.setMap(map);
	assert.equal(evaluate(door), 0, "resolved non-actor");
});

test("OriginalClass looks up the BG class slot and matches the base former-class flags", () => {
	const runtime = initTriggers("0x4001 OriginalClass(O:Object*,I:Class*)");
	const actor = mkActor({ [IE.IE_MC_FLAGS]: IE.MC_WAS_FIGHTER | IE.MC_PLOT_CRITICAL });
	const map = new AreaMap();
	map.addActor(actor, true);
	actor.Modified[IE.IE_MC_FLAGS] = IE.MC_WAS_MAGE;
	const evaluate = (classID) =>
		runtime.evaluateTrigger({ triggerID: 1, int0Parameter: classID, objectParameter: null }, actor);
	assert.equal(evaluate(2), 1, "fighter");
	assert.equal(evaluate(1), 0, "mage");
	assert.equal(evaluate(18), 1, "unused BG class slot maps to fighter");
	assert.equal(evaluate(22), 0, "class 13 has no former-class flag");
	assert.equal(evaluate(23), 0, "out of range");
	assert.equal(evaluate(-1), 0, "unsigned class ID");
	actor.BaseStats[IE.IE_MC_FLAGS] = IE.MC_PLOT_CRITICAL;
	assert.equal(evaluate(2), 0, "no former-class bits");
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 1, int0Parameter: 2, objectParameter: null }, new Door()),
		0,
	);
});

test("HasDLC always evaluates true", () => {
	const runtime = initTriggers("0x4001 HasDLC(S:DLC*)");
	assert.equal(runtime.evaluateTrigger({ triggerID: 1, string0Parameter: "unknown" }, null), 1);
});

test("StoryModeOn reads the injected dictionary with a zero default", () => {
	const settings = new Map();
	const runtime = initTriggers("0x4001 StoryModeOn()", {
		runtimeOptions: { dictionary: settings }, // core->GetDictionary()
	});
	const evaluate = () => runtime.evaluateTrigger({ triggerID: 1 }, null);
	assert.equal(evaluate(), 0);
	settings.set("Story Mode", 2);
	assert.equal(evaluate(), 1);
	settings.set("Story Mode", 0);
	assert.equal(evaluate(), 0);
	assert.equal(initTriggers("0x4001 StoryModeOn()").evaluateTrigger({ triggerID: 1 }, null), 0);
});

test("IsInGuardianMantle only tests the guardian immunity bit", () => {
	const runtime = initTriggers("0x4001 IsInGuardianMantle(O:Object*)");
	const actor = mkActor({ [IE.IE_IMMUNITY]: IMM.GUARDIAN | IMM.OPCODE });
	const map = new AreaMap();
	map.addActor(actor, true);
	const evaluate = (sender) =>
		runtime.evaluateTrigger({ triggerID: 1, objectParameter: null }, sender);
	assert.equal(evaluate(actor), 1);
	actor.Modified[IE.IE_IMMUNITY] = IMM.OPCODE;
	assert.equal(evaluate(actor), 0);
	assert.equal(evaluate(new Door()), 0);
});

test("AreaRestDisabled is true without a map or with area flag bit 2", () => {
	const runtime = initTriggers("0x4001 AreaRestDisabled()");
	const actor = mkActor();
	const evaluate = () => runtime.evaluateTrigger({ triggerID: 1 }, actor);
	assert.equal(evaluate(), 1);
	const map = new AreaMap("rest-test", null, { AreaFlags: 1 | 32 });
	map.addActor(actor, true);
	assert.equal(evaluate(), 0, "neither bit 1 nor the EE bit 32 satisfies the trigger");
	map.AreaFlags |= 2;
	assert.equal(evaluate(), 1);
});

test("FallenPaladin and FallenRanger read separate modified flags on the sender", () => {
	const runtime = initTriggers("0x4001 FallenPaladin()\n0x4002 FallenRanger()");
	const actor = mkActor({ [IE.IE_MC_FLAGS]: IE.MC_FALLEN_RANGER });
	actor.Modified[IE.IE_MC_FLAGS] = IE.MC_FALLEN_PALADIN;
	const evaluate = (id, sender = actor) => runtime.evaluateTrigger({ triggerID: id }, sender);
	assert.equal(evaluate(1), 1);
	assert.equal(evaluate(2), 0);
	actor.Modified[IE.IE_MC_FLAGS] = IE.MC_FALLEN_RANGER;
	assert.equal(evaluate(1), 0);
	assert.equal(evaluate(2), 1);
	const door = new Door();
	assert.equal(evaluate(1, door), 0);
	assert.equal(evaluate(2, door), 0);
});

test("IsPlayerNumber compares the target's party position with a one-based roster slot", () => {
	const deadPC = mkActor({ [IE.IE_STATE_ID]: IE.STATE_DEAD });
	deadPC.InParty = 2;
	const actor = mkActor();
	actor.InParty = 2;
	const map = new AreaMap();
	map.addActor(actor, true);
	const game = new Game();
	game.pcs.push(deadPC);
	const runtime = initTriggers("0x4001 IsPlayerNumber(O:Object*,I:Number*)", { game });
	const evaluate = (slot) =>
		runtime.evaluateTrigger({ triggerID: 1, int0Parameter: slot, objectParameter: null }, actor);
	assert.equal(evaluate(1), 1, "the roster includes dead PCs and compares InParty");
	assert.equal(evaluate(0), 0);
	assert.equal(evaluate(2), 0);
	actor.InParty = 1;
	assert.equal(evaluate(1), 0);
});

// ── IDS targeting functions (round 555) ─────────────────────────────────────

test("idAlignment: both nibbles must match (Objects.cpp:1204–1216)", () => {
	const a = mkActor({ [IE.IE_ALIGNMENT]: 0x11 }); // lawful good
	assert.equal(idAlignment(a, 0x11), 1, "exact");
	assert.equal(idAlignment(a, 0x01), 1, "good nibble only");
	assert.equal(idAlignment(a, 0x10), 1, "lawful nibble only");
	assert.equal(idAlignment(a, 0x02), 0, "neutral-good mismatch");
	assert.equal(idAlignment(a, 0x20), 0, "neutral-lawful mismatch");
	assert.equal(idAlignment(a, 0), 1, "zero parameter matches anything");
});

test("idClass: specific class + *_ALL groups (Objects.cpp:1251–1319)", () => {
	// specific class compares against the actor's active class (GetActiveClass),
	// not a service seam (r1485).
	const a = mkActor({ [IE.IE_CLASS]: 2 });
	assert.equal(idClass(a, 2), true);
	assert.equal(idClass(a, 3), false);
	// a service object claiming another class is not consulted any more
	const lie = mkActor({ [IE.IE_CLASS]: 2 }, { getActiveClass: () => 9 });
	assert.equal(idClass(lie, 2), true, "actor's own active class wins");
	assert.equal(idClass(lie, 9), false, "phantom services.getActiveClass ignored");
	// BG2 MAGE_ALL = 202 → mage + sorcerer
	const mage = mkActor({}, { getMageLevel: () => 3, getSorcererLevel: () => 0 });
	assert.equal(idClass(mage, 202), true);
	const sorc = mkActor({}, { getMageLevel: () => 0, getSorcererLevel: () => 1 });
	assert.equal(idClass(sorc, 202), true);
	// BG2 FIGHTER_ALL = 203 → fighter + monk (NOT paladin/ranger)
	const fighter = mkActor({}, { getFighterLevel: () => 1 });
	assert.equal(idClass(fighter, 203), true);
	const monk = mkActor({}, { getMonkLevel: () => 1 });
	assert.equal(idClass(monk, 203), true);
	const paladin = mkActor({}, { getPaladinLevel: () => 5 });
	assert.equal(idClass(paladin, 203), false, "BG2 fighter_all excludes paladin");
	// BG2 CLERIC_ALL = 204 → cleric only (druid separate)
	const cleric = mkActor({}, { getClericLevel: () => 1 });
	assert.equal(idClass(cleric, 204), true);
	const druid = mkActor({}, { getDruidLevel: () => 1 });
	assert.equal(idClass(druid, 204), false, "BG2 cleric_all excludes druid");
	assert.equal(idClass(druid, 208), true, "DRUID_ALL = 208");
	// no levels → false
	assert.equal(idClass(mkActor({}), 202), false);
});

test("idClass: IWD2 *_ALL groups differ (Objects.cpp:1244–1310)", () => {
	const iwd2 = (services) => {
		const a = mkActor({}, services);
		a.third = true;
		return a;
	};
	// IWD2 FIGHTER_ALL = 205 → fighter + paladin + ranger (not monk)
	assert.equal(idClass(iwd2({ getPaladinLevel: () => 1 }), 205), true);
	assert.equal(idClass(iwd2({ getRangerLevel: () => 1 }), 205), true);
	assert.equal(
		idClass(iwd2({ getMonkLevel: () => 1 }), 205),
		false,
		"iwd2 fighter_all excludes monk",
	);
	// IWD2 CLERIC_ALL = 203 → cleric + druid
	assert.equal(idClass(iwd2({ getDruidLevel: () => 1 }), 203), true);
	// IWD2 MAGE_ALL = 209
	assert.equal(idClass(iwd2({ getSorcererLevel: () => 1 }), 209), true);
});

test("idsLinks wiring: align aliases, class, ea (GameScript.cpp:1266–1281)", () => {
	const ids = Object.fromEntries(idsLinks);
	assert.ok(ids.align && ids.alignmen && ids.alignmnt, "three alignment aliases");
	assert.equal(ids.align, ids.alignmen, "same handler");
	assert.ok(ids.class && ids.ea && ids.avclass);
	const a = mkActor({ [IE.IE_ALIGNMENT]: 0x11, [IE.IE_EA]: IE.EA_PC });
	assert.equal(ids.align(a, 0x11), 1);
	assert.equal(ids.ea(a, IE.EA_GOODCUTOFF), true, "ea wires idAllegiance");
	assert.equal(ids.avclass(a, 0), true, "avclass always succeeds");
	assert.equal(ids.race(a, 99), false, "stat comparators still wired");
});

// ── reaction/happiness/IDS trigger batch (round 560) ────────────────────────

test("Reaction family: GetReaction compare + mark (Triggers.cpp:40–89)", () => {
	const target = mkActor({ [IE.IE_EA]: IE.EA_ENEMY, [IE.IE_CHR]: 10, [IE.IE_REPUTATION]: 100 });
	const sender = mkSender();
	const gameData = { loadTable: () => null }; // no tables → base reaction 10
	const runtime = rt({ target, game: { reputation: 100, services: { gameData } } });
	assert.equal(handlers.reaction(sender, trig({ int0Parameter: 10 }), runtime), 1);
	assert.deepEqual(sender.lastTriggers.at(-1), [TRIGGER.reaction, target.getGlobalID()]);
	assert.equal(handlers.reactiongt(sender, trig({ int0Parameter: 5 }), runtime), 1);
	assert.equal(handlers.reactionlt(sender, trig({ int0Parameter: 15 }), runtime), 1);
	assert.equal(handlers.reaction(sender, trig({ int0Parameter: 99 }), runtime), 0);
	// non-actor target → 0
	const runtime2 = rt({ target: null, game: { services: { gameData } } });
	assert.equal(handlers.reaction(sender, trig({ int0Parameter: 10 }), runtime2), 0);
});

test("Happiness family: GetHappiness at party reputation (Triggers.cpp:91–109)", () => {
	const sender = mkSender({ [IE.IE_ALIGNMENT]: 1 }); // good
	const happy = new Table("2DA V1.0\n0\nGOOD NEUTRAL EVIL\nR0 5 0 -5");
	const gameData = { loadTable: (n) => (n === "happy" ? happy : null) };
	const runtime = rt({ game: { reputation: 10, services: { gameData } } });
	assert.equal(handlers.happiness(sender, trig({ int0Parameter: 5 }), runtime), 1);
	assert.equal(handlers.happinessgt(sender, trig({ int0Parameter: 0 }), runtime), 1);
	assert.equal(handlers.happinesslt(sender, trig({ int0Parameter: 10 }), runtime), 1);
	assert.equal(handlers.happiness(sender, trig({ int0Parameter: 0 }), runtime), 0);
	assert.equal(sender.lastTriggers.length, 0, "happiness never marks");
	// no table → 0
	const runtime2 = rt({
		game: { reputation: 10, services: { gameData: { loadTable: () => null } } },
	});
	assert.equal(handlers.happiness(sender, trig({ int0Parameter: 0 }), runtime2), 1);
});

test("Alignment/Class/ClassEx triggers (Triggers.cpp:141–196)", () => {
	const target = mkActor({ [IE.IE_ALIGNMENT]: 0x11, [IE.IE_CLASS]: 2 });
	const sender = mkSender();
	const runtime = rt({ target });
	assert.equal(handlers.alignment(sender, trig({ int0Parameter: 0x11 }), runtime), 1);
	assert.deepEqual(sender.lastTriggers.at(-1), [TRIGGER.alignment, target.getGlobalID()]);
	assert.equal(handlers.alignment(sender, trig({ int0Parameter: 0x02 }), runtime), 0);
	assert.equal(handlers.class(sender, trig({ int0Parameter: 2 }), runtime), 1);
	assert.deepEqual(sender.lastTriggers.at(-1), [TRIGGER.class, target.getGlobalID()]);
	const before = sender.lastTriggers.length;
	assert.equal(handlers.classex(sender, trig({ int0Parameter: 2 }), runtime), 1);
	assert.equal(sender.lastTriggers.length, before, "classex does not mark");
	assert.equal(handlers.class(sender, trig({ int0Parameter: 3 }), runtime), 0);
});

test("Faction/Team/SubRace triggers (Triggers.cpp:198–238)", () => {
	const target = mkActor({
		[IE.IE_FACTION]: 7,
		[IE.IE_TEAM]: 3,
		[IE.IE_SUBRACE]: 5,
		[IE.IE_RACE]: 1,
	});
	const sender = mkSender();
	const runtime = rt({ target });
	assert.equal(handlers.faction(sender, trig({ int0Parameter: 7 }), runtime), 1);
	assert.equal(handlers.faction(sender, trig({ int0Parameter: 8 }), runtime), 0);
	assert.equal(handlers.team(sender, trig({ int0Parameter: 3 }), runtime), 1);
	assert.equal(sender.lastTriggers.length, 0, "faction/team never mark");
	// subrace packs race into the high word
	assert.equal(handlers.subrace(sender, trig({ int0Parameter: 5 | (1 << 16) }), runtime), 1);
	assert.equal(handlers.subrace(sender, trig({ int0Parameter: 5 }), runtime), 0);
	// zero subrace → plain 0 (no race packing)
	const target2 = mkActor({ [IE.IE_SUBRACE]: 0, [IE.IE_RACE]: 1 });
	assert.equal(handlers.subrace(sender, trig({ int0Parameter: 0 }), rt({ target: target2 })), 1);
});

// ── item-trigger batch (round 561) ──────────────────────────────────────────

function invActor(items = [], services = {}) {
	const a = mkActor({}, services);
	const inv = new Inventory(services);
	inv.setSlotCount(20);
	for (const [slot, o] of items) inv.Slots[slot] = Object.assign(new CREItem(), o);
	a.inventory = inv;
	return a;
}
const item = (resref, flags = 0) => ({
	ItemResRef: resref,
	Flags: flags,
	Usages: [1, 0, 0],
	MaxStackAmount: 0,
});

test("NumItems/NumItemsParty + TotalItemCnt families (Triggers.cpp:890–1018)", () => {
	const target = invActor([
		[0, item("SW1H01")],
		[1, item("SW1H01")],
		[2, item("POTN01")],
	]);
	const runtime = rt({ target });
	assert.equal(
		handlers.numitems(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 2 }), runtime),
		1,
	);
	assert.equal(
		handlers.numitemsgt(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 1 }), runtime),
		1,
	);
	assert.equal(
		handlers.numitemslt(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 3 }), runtime),
		1,
	);
	assert.equal(
		handlers.numitems(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 3 }), runtime),
		0,
	);
	// TotalItemCnt counts all (3); Exclude removes SW1H01 (2)
	assert.equal(handlers.totalitemcnt(target, trig({ int0Parameter: 3 }), runtime), 1);
	assert.equal(
		handlers.totalitemcntexclude(
			target,
			trig({ resref0Parameter: "SW1H01", int0Parameter: 1 }),
			runtime,
		),
		1,
	);
	assert.equal(handlers.totalitemcntgt(target, trig({ int0Parameter: 2 }), runtime), 1);
	assert.equal(
		handlers.totalitemcntexcludelt(
			target,
			trig({ resref0Parameter: "SW1H01", int0Parameter: 2 }),
			runtime,
		),
		1,
	);
	// NumItemsParty sums the living party
	const pc2 = invActor([[0, item("SW1H01")]]);
	const game = { getPartySize: () => 2, getPC: (i) => [target, pc2][i] };
	const rp = rt({ target, game });
	assert.equal(
		handlers.numitemsparty(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 3 }), rp),
		1,
	);
	assert.equal(
		handlers.numitemspartygt(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 2 }), rp),
		1,
	);
	assert.equal(
		handlers.numitemspartylt(target, trig({ resref0Parameter: "SW1H01", int0Parameter: 4 }), rp),
		1,
	);
});

test("Contains/StoreHasItem/HasItem/ItemIsIdentified (Triggers.cpp:1020–1104)", () => {
	const cont = new Container();
	cont.inventory.setSlotCount(10);
	cont.inventory.Slots[0] = Object.assign(new CREItem(), item("MISC01"));
	const rc = rt({ target: cont });
	assert.equal(handlers.contains(cont, trig({ resref0Parameter: "MISC01" }), rc), 1);
	assert.equal(handlers.contains(cont, trig({ resref0Parameter: "NOPE" }), rc), 0);
	// HasItem on an actor
	const actor = invActor([[0, item("SW1H01")]]);
	const ra = rt({ target: actor });
	assert.equal(handlers.hasitem(actor, trig({ resref0Parameter: "SW1H01" }), ra), 1);
	assert.equal(handlers.hasitem(actor, trig({ resref0Parameter: "NOPE" }), ra), 0);
	// ItemIsIdentified
	const idActor = invActor([[0, item("SW1H01", IE_INV_ITEM.IDENTIFIED)]]);
	const ri = rt({ target: idActor });
	assert.equal(handlers.itemisidentified(idActor, trig({ resref0Parameter: "SW1H01" }), ri), 1);
	const unid = invActor([[0, item("SW1H01")]]);
	assert.equal(
		handlers.itemisidentified(unid, trig({ resref0Parameter: "SW1H01" }), rt({ target: unid })),
		0,
	);
	// StoreHasItem via gameData store seam
	const gd = { getStore: () => ({ findItem: (n) => (n === "MISC01" ? 0 : -1) }) };
	const rs = rt({ game: { services: { gameData: gd } } });
	assert.equal(
		handlers.storehasitem(
			actor,
			trig({ resref0Parameter: "STORE1", resref1Parameter: "MISC01" }),
			rs,
		),
		1,
	);
});

test("HasItemSlot/HasItemTypeSlot/HasItemEquipped/Real (Triggers.cpp:1106–1215)", () => {
	Inventory.init();
	Inventory.setWeaponSlot(3);
	Inventory.setMagicSlot(9);
	Inventory.setInventorySlot(4);
	Inventory.setInventorySlot(5);
	const actor = invActor([
		[0, item("HELM01")],
		[3, item("SW1H01", IE_INV_ITEM.EQUIPPED)],
		[4, item("SW1H02")],
	]);
	const r = rt({ target: actor });
	assert.equal(
		handlers.hasitemslot(actor, trig({ resref0Parameter: "HELM01", int0Parameter: 0 }), r),
		1,
	);
	assert.equal(
		handlers.hasitemslot(actor, trig({ resref0Parameter: "HELM01", int0Parameter: 1 }), r),
		0,
	);
	// HasItemTypeSlot via gameData.getItem
	const gd = { getItem: (n) => (n === "HELM01" ? { ItemType: 12 } : null) };
	const rg = rt({ target: actor, game: { services: { gameData: gd } } });
	assert.equal(
		handlers.hasitemtypeslot(actor, trig({ int0Parameter: 0, int1Parameter: 12 }), rg),
		1,
	);
	assert.equal(
		handlers.hasitemtypeslot(actor, trig({ int0Parameter: 0, int1Parameter: 99 }), rg),
		0,
	);
	// HasItemEquipped: helm slot 0 (not backpack/magic) → equipped; SW1H02 in backpack → not
	assert.equal(handlers.hasitemequipped(actor, trig({ resref0Parameter: "HELM01" }), r), 1);
	assert.equal(handlers.hasitemequipped(actor, trig({ resref0Parameter: "SW1H02" }), r), 0);
	// HasItemEquippedReal: weapon slot 3 needs EQUIPPED flag
	assert.equal(handlers.hasitemequippedreal(actor, trig({ resref0Parameter: "SW1H01" }), r), 1);
	const noEquip = invActor([[3, item("SW1H01")]]);
	assert.equal(
		handlers.hasitemequippedreal(
			noEquip,
			trig({ resref0Parameter: "SW1H01" }),
			rt({ target: noEquip }),
		),
		0,
	);
});

test("inventory aliases dispatch with compiled text operands and preserve their distinct checks", () => {
	const runtime = initTriggers(`0x4001 HasItemInSlot(O:Object*,S:Item*,I:Slot*)
0x4002 CheckItemSlot(O:Object*,I:Slot*)
0x4003 HasItemEquiped(S:Item*,O:Object*)
0x4004 HasItemEquipedReal(S:Item*,O:Object*)
0x4005 HasItemType(O:Object*,I:Flags*,I:Destructible*)
0x4006 HasItem(S:Item*,O:Object*)`);
	Inventory.init();
	Inventory.setWeaponSlot(3);
	const sword = new Item();
	sword.Flags = IE_ITEM.MAGICAL;
	const actor = invActor([[3, item("SW1H01")]], { getItem: () => sword });
	const area = new AreaMap("item-alias-test");
	actor.setScriptName("scout");
	area.addActor(actor, true);
	const evaluate = (text) => runtime.evaluateString(actor, text);
	assert.equal(evaluate('HasItem("sw1h01","scout")'), 1);
	assert.equal(evaluate('HasItemInSlot("scout","sw1h01",3)'), 1);
	assert.equal(evaluate('HasItemInSlot("scout","other",3)'), 0);
	assert.equal(evaluate('CheckItemSlot("scout",3)'), 1);
	assert.equal(evaluate('CheckItemSlot("scout",4)'), 0);
	assert.equal(evaluate('CheckItemSlot("scout",-1)'), 0);
	assert.equal(evaluate('HasItemEquiped("sw1h01","scout")'), 1);
	assert.equal(evaluate('HasItemEquipedReal("sw1h01","scout")'), 0);
	actor.inventory.getSlotItem(3).Flags |= IE_INV_ITEM.EQUIPPED;
	assert.equal(evaluate('HasItemEquipedReal("sw1h01","scout")'), 1);
	const type = (flags, excludeDestructible) =>
		evaluate(`HasItemType("scout",${flags},${excludeDestructible})`);
	assert.equal(type(IE_ITEM.MAGICAL, 0), 0, "zero invert-mask excludes all direct matches");
	assert.equal(type(IE_ITEM.MAGICAL, 1), 1);
	assert.equal(type(IE_ITEM.TWOHANDED, 1), 0);
	actor.inventory.getSlotItem(3).Flags |= IE_INV_ITEM.DESTRUCTIBLE;
	assert.equal(type(IE_ITEM.MAGICAL, 1), 0);
});

test("HasItemCategory gates on equipped-type bits and compares the raw EQUIPPED mask", () => {
	const category = 20;
	const matching = new Item();
	matching.ItemType = category;
	const unrelated = new Item();
	unrelated.ItemType = category + 1;
	const resources = new Map([
		["ARROW01", matching],
		["UNRELATED", unrelated],
	]);
	const access = [];
	const gameData = {
		getItem(name) {
			access.push(`get ${name}`);
			return resources.get(name);
		},
		freeItem(_item, name) {
			access.push(`free ${name}`);
		},
	};
	const runtime = initTriggers("0x4001 HasItemCategory(O:Object*,I:Category*,I:Equipped*)");
	const actor = invActor(
		[
			[1, item("ARROW01", IE_INV_ITEM.EQUIPPED)],
			[2, item("ARROW01")],
			[3, item("UNRELATED")],
		],
		{ gameData, getItem: (name) => resources.get(name) },
	);
	actor.setScriptName("scout");
	new AreaMap("category-test").addActor(actor, true);
	const evaluate = (type, equipped) =>
		runtime.evaluateString(actor, `HasItemCategory("scout",${type},${equipped})`);
	assert.equal(evaluate(category, IE_INV_ITEM.EQUIPPED), 0);
	assert.deepEqual(access, []);
	actor.inventory.addSlotEffects(1); // inventory's equipped-type bitset
	assert.equal(evaluate(category, 1), 0);
	assert.equal(evaluate(category, IE_INV_ITEM.EQUIPPED), 1);
	assert.equal(evaluate(category + 1, 0), 0);
	assert.equal(evaluate(category, 0), 1);
	assert.deepEqual(access, [
		"get ARROW01",
		"free ARROW01",
		"get UNRELATED",
		"free UNRELATED",
		"get ARROW01",
		"free ARROW01",
	]);
});

test("CanEquipRanged delegates the ranged slot and curse checks to the sender's inventory", () => {
	const runtime = initTriggers("0x4001 CanEquipRanged()");
	Inventory.init();
	Inventory.setWeaponSlot(2);
	Inventory.setWeaponSlot(4);
	const weapon = new Item();
	const header = new ITMExtHeader();
	header.Location = ITEM_LOC.WEAPON;
	header.AttackType = ITEM_AT.PROJECTILE;
	header.DiceThrown = 1;
	header.DiceSides = 4;
	weapon.extHeaders = [header];
	const actor = invActor([[5, item("DAGG01")]], { getItem: () => weapon });
	const evaluate = (sender = actor) => runtime.evaluateString(sender, "CanEquipRanged()");
	assert.equal(evaluate(), 0, "a backpack item is outside the weapon range");
	actor.inventory.Slots[3] = actor.inventory.Slots[5];
	assert.equal(evaluate(), 1);
	actor.inventory.Slots[3].Flags |= IE_INV_ITEM.CURSED;
	assert.equal(evaluate(), 0);
	assert.equal(evaluate(new Door()), 0);
});

// The GemRB slot statics are process-wide; their layout assertions live in
// inventory-slot-layout.test.js (fresh process).

test("CurrentAmmo checks the game slot table for the requested actor and reverse-maps the missile slot", () => {
	const game = new Game({
		gameData: new GameData({
			loadTable: (name) =>
				name === "slottype"
					? `2DA V1.0
*
   TYPE ID RESREF TIP EFFECT FLAGS
4   256 10 WEP 100 4 1
3   512 11 QUIVER 101 5 1
0   0   -1 FIST 0 2 0
1   0   -1 NONE 0 0 0
2   0   -1 NONE 0 0 0`
					: null,
		}),
	});
	const runtime = initTriggers("0x4001 CurrentAmmo(O:Object*,S:Ammo*)", { game });
	const actor = invActor([
		[1, item("AROW01")],
		[3, item("AROW02")],
		[4, item("BOW01")],
	]);
	actor.setScriptName("archer");
	const area = new AreaMap("ammo-test");
	const sender = mkActor();
	area.addActor(sender, true);
	area.addActor(actor, true);
	const evaluate = (ref) => runtime.evaluateString(sender, `CurrentAmmo("archer","${ref}")`);
	actor.inventory.Equipped = -1;
	assert.equal(actor.inventory.getEquippedSlot(), 3);
	assert.equal(evaluate("arow01"), 1, "file row 1 aliases slot 3");
	assert.equal(evaluate("arow02"), 0, "raw slot 3 is not the queried inventory cell");
	assert.equal(evaluate(""), 1);
	actor.inventory.Slots[1] = null;
	assert.equal(evaluate(""), 0);
	actor.inventory.Equipped = 0;
	assert.equal(evaluate("bow01"), 0, "the equipped slot must have exact missile effects");
	assert.equal(runtime.evaluateString(sender, 'CurrentAmmo("missing","arow01")'), 0);
});

test("Acquired/PartyHasItem/PartyHasItemIdentified/InventoryFull (Triggers.cpp:1217–1276)", () => {
	const actor = invActor([[0, item("SW1H01", IE_INV_ITEM.ACQUIRED)]]);
	assert.equal(handlers.acquired(actor, trig({ resref0Parameter: "SW1H01" })), 1);
	assert.equal(handlers.acquired(actor, trig({ resref0Parameter: "NOPE" })), 0);
	// PartyHasItem
	const game = { getPartySize: () => 1, getPC: () => actor };
	const r = rt({ game });
	assert.equal(handlers.partyhasitem(actor, trig({ resref0Parameter: "SW1H01" }), r), 1);
	assert.equal(handlers.partyhasitem(actor, trig({ resref0Parameter: "NOPE" }), r), 0);
	// PartyHasItemIdentified
	const idActor = invActor([[0, item("SW1H01", IE_INV_ITEM.IDENTIFIED)]]);
	const ri = rt({ game: { getPartySize: () => 1, getPC: () => idActor } });
	assert.equal(handlers.partyhasitemidentified(actor, trig({ resref0Parameter: "SW1H01" }), ri), 1);
	// InventoryFull: findCandidateSlot(SLOT_INVENTORY, 0) — needs the slotmatrix
	// seam marking slots as INVENTORY type (the default ANY lacks that bit).
	const slotSvc = { querySlotType: () => SLOT.INVENTORY };
	const full = mkActor({}, slotSvc);
	full.inventory = new Inventory(slotSvc);
	full.inventory.setSlotCount(2);
	full.inventory.Slots[0] = Object.assign(new CREItem(), item("A"));
	full.inventory.Slots[1] = Object.assign(new CREItem(), item("B"));
	assert.equal(handlers.inventoryfull(full, trig({}), rt({ target: full })), 1);
	const empty = invActor([], slotSvc);
	assert.equal(handlers.inventoryfull(empty, trig({}), rt({ target: empty })), 0);
});

// ── spell/death/surge/damage trigger batch (round 562) ──────────────────────

test("BreakingPoint (Triggers.cpp:34) / NumDead (Triggers.cpp:624) / SummoningLimit (Triggers.cpp:859)", () => {
	// BreakingPoint: happiness < -300
	const sad = new Table("2DA V1.0\n0\nGOOD NEUTRAL EVIL\nR0 -301 -301 -301");
	const sender = mkSender({ [IE.IE_ALIGNMENT]: 1 });
	const gd = { loadTable: (n) => (n === "happy" ? sad : null) };
	const r = rt({ game: { reputation: 10, services: { gameData: gd } } });
	assert.equal(handlers.breakingpoint(sender, trig({}), r), 1);
	const ok = rt({ game: { reputation: 10, services: { gameData: { loadTable: () => null } } } });
	assert.equal(handlers.breakingpoint(sender, trig({}), ok), 0, "0 happiness not < -300");
	// NumDead: KAPUTZ variable
	const rk = rt({ vars: { "KAPUTZ:ogre": 5 }, features: [GFFlags.HAS_KAPUTZ] });
	assert.equal(
		handlers.numdead(sender, trig({ string0Parameter: "ogre", int0Parameter: 5 }), rk),
		1,
	);
	assert.equal(
		handlers.numdeadgt(sender, trig({ string0Parameter: "ogre", int0Parameter: 4 }), rk),
		1,
	);
	assert.equal(
		handlers.numdeadlt(sender, trig({ string0Parameter: "ogre", int0Parameter: 6 }), rk),
		1,
	);
	// NumDead: BG2 death var format
	const rb = rt({ vars: { "GLOBAL:SPRITE_IS_DEADogre": 3 } });
	assert.equal(
		handlers.numdead(sender, trig({ string0Parameter: "ogre", int0Parameter: 3 }), rb),
		1,
	);
	// NumDead: IWD2 death var format — the format is the canonical Interface store
	// (Interface.cpp:168–169,584–586), armed by LoadGame, not per-runtime.
	setDeathVarFormatFromFeature((f) => f === GFFlags.IWD2_DEATHVARFORMAT);
	const ri = rt({ vars: { "GLOBAL:_DEADogre": 2 }, features: [GFFlags.IWD2_DEATHVARFORMAT] });
	assert.equal(
		handlers.numdead(sender, trig({ string0Parameter: "ogre", int0Parameter: 2 }), ri),
		1,
	);
	setDeathVarFormatFromFeature(() => false);
	// SummoningLimit: map.countSummons
	// SetMap's guard: a real map points to itself (Scriptable.cpp:110, Map.cpp:197).
	const map = {
		countSummons: (flags, sex) => (sex === IE.SEX_SUMMON ? 4 : 0),
		getCurrentArea() {
			return this;
		},
	};
	sender.setMap(map);
	assert.equal(handlers.summoninglimit(sender, trig({ int0Parameter: 4 })), 1);
	assert.equal(handlers.summoninglimitgt(sender, trig({ int0Parameter: 3 })), 1);
	assert.equal(handlers.summoninglimitlt(sender, trig({ int0Parameter: 5 })), 1);
	sender.setMap(null);
	assert.equal(handlers.summoninglimit(sender, trig({ int0Parameter: 4 })), 0, "no map → 0");
});

test("Spell triggers: HasInnateAbility/HaveSpell/HaveAnySpells/HaveSpellParty/KnowSpell (Triggers.cpp:1260–1340)", () => {
	const book = {
		haveSpell: (ref) => ref === "SPWI112" || ref === "SPIN101",
		haveSpellById: (id) => id === 2112 || id === 3101,
		knowSpell: (ref) => ref === "SPWI112",
		knowSpellById: (id) => id === 2112,
	};
	const actor = mkActor({}, { spellbook: book });
	// upstream quirk: int0==0 && LastMarkedSpell==0 → false even with a resref
	assert.equal(handlers.havespell(actor, trig({ resref0Parameter: "SPWI112" })), 0);
	actor.objects.LastMarkedSpell = 2112; // open the guard
	// HaveSpell by resref
	assert.equal(handlers.havespell(actor, trig({ resref0Parameter: "SPWI112" })), 1);
	assert.equal(handlers.havespell(actor, trig({ resref0Parameter: "SPWI999" })), 0);
	// HaveSpell by number (2112 → SPWI112)
	assert.equal(handlers.havespell(actor, trig({ int0Parameter: 2112 })), 1);
	// LastMarkedSpell fallback (3101 → SPIN101)
	actor.objects.LastMarkedSpell = 3101;
	assert.equal(handlers.havespell(actor, trig({ int0Parameter: 0 })), 1);
	// HaveAnySpells calls HaveSpell("") — upstream quirk: the ResRef overload
	// matches only empty-resref spells, so this is 0 for a normal spellbook.
	assert.equal(handlers.haveanyspells(actor, trig({})), 0);
	const anyBook = { haveSpell: (ref) => ref === "" };
	const anyActor = mkActor({}, { spellbook: anyBook });
	assert.equal(handlers.haveanyspells(anyActor, trig({})), 1, "path works when book reports any");
	// HasInnateAbility is GameScript::HaveSpell (GameScript.cpp:187: "these must be the same"),
	// so it reads the SENDER's spellbook — NOT the trigger's object parameter —
	// and honours LastMarkedSpell. Triggers.cpp:1260's HasInnateAbility is never registered.
	const target = mkActor({}, { spellbook: { haveSpell: () => true, haveSpellById: () => true } });
	const r = rt({ target });
	actor.objects.LastMarkedSpell = 3101; // the shared guard is open
	assert.equal(handlers.hasinnateability(actor, trig({ resref0Parameter: "SPIN101" }), r), 1);
	assert.equal(handlers.hasinnateability(actor, trig({ int0Parameter: 3101 }), r), 1);
	assert.equal(handlers.hasinnateability(actor, trig({ resref0Parameter: "SPWI999" }), r), 0);
	// the object parameter is ignored: an actor without any spell still answers 0
	const bare = mkActor({}, { spellbook: { haveSpell: () => false, haveSpellById: () => false } });
	bare.objects.LastMarkedSpell = 1;
	assert.equal(handlers.hasinnateability(bare, trig({ resref0Parameter: "SPIN101" }), r), 0);
	// …even when the trigger NAMES a different actor that does know the spell: HaveSpell reads the
	// Sender (Triggers.cpp:1274–1291), not GetScriptableFromObject (:1262 is HasInnateAbility, which
	// GameScript.cpp:187 never binds). Both directions, so a future "resolve the object" refactor
	// fails instead of silently switching the trigger's meaning.
	const knows = mkActor({}, { spellbook: { haveSpell: () => true, haveSpellById: () => true } });
	assert.equal(
		handlers.hasinnateability(bare, trig({ resref0Parameter: "SPIN101" }), rt({ target: knows })),
		0,
		"the sender's empty book decides, not the named object",
	);
	const senderKnows = mkActor(
		{},
		{ spellbook: { haveSpell: () => true, haveSpellById: () => true } },
	);
	senderKnows.objects.LastMarkedSpell = 1; // open the shared guard (:1281–1283)
	const targetBare = mkActor(
		{},
		{ spellbook: { haveSpell: () => false, haveSpellById: () => false } },
	);
	assert.equal(
		handlers.hasinnateability(
			senderKnows,
			trig({ resref0Parameter: "SPIN101" }),
			rt({ target: targetBare }),
		),
		1,
		"and a sender that knows the spell answers 1 whatever the object is",
	);
	// and the shared LastMarkedSpell gate applies to it too (:1281–1283)
	const gated = mkActor({}, { spellbook: book });
	assert.equal(handlers.hasinnateability(gated, trig({ resref0Parameter: "SPIN101" }), r), 0);
	// KnowSpell
	assert.equal(handlers.knowspell(actor, trig({ resref0Parameter: "SPWI112" })), 1);
	assert.equal(handlers.knowspell(actor, trig({ int0Parameter: 2112 })), 1);
	assert.equal(handlers.knowspell(actor, trig({ resref0Parameter: "SPWI999" })), 0);
	// HaveSpellParty
	const game = { getPartySize: () => 1, getPC: () => actor };
	const rp = rt({ game });
	assert.equal(handlers.havespellparty(actor, trig({ resref0Parameter: "SPWI112" }), rp), 1);
	assert.equal(handlers.havespellparty(actor, trig({ int0Parameter: 2112 }), rp), 1);
	assert.equal(handlers.havespellparty(actor, trig({ resref0Parameter: "SPWI999" }), rp), 0);
});

test("spell aliases use the spellbook's numeric lookup and keep known and memorized checks distinct", () => {
	const game = new Game();
	const runtime = initTriggers(
		`0x4001 HaveSpell(I:Spell*)
0x4002 HaveSpellRES(S:Spell*)
0x4003 HaveKnownSpell(I:Spell*)
0x4004 HaveKnownSpellRES(S:Spell*)
0x4005 HaveSpellParty(I:Spell*)
0x4006 HasInnateAbility(O:Object*,I:Spell*)`,
		{ game },
	);
	const actor = mkActor();
	actor.setScriptName("mage");
	actor.spellbook = new Spellbook();
	const page = new CRESpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	page.knownSpells.push(new CREKnownSpell("OTHR112", 0, IE_SPELL_TYPE_WIZARD));
	page.memorizedSpells.push(new CREMemorizedSpell("OTHR112", 1));
	assert.equal(actor.spellbook.addSpellMemorization(page), true);
	new AreaMap("spell-test").addActor(actor, true);
	game.pcs.push(actor);
	const evaluate = (text) => runtime.evaluateString(actor, text);
	assert.equal(evaluate("HaveSpell(2112)"), 1);
	assert.equal(evaluate("HaveSpell(1112)"), 0, "same suffix in the wrong book");
	assert.equal(evaluate('HaveSpellRES("othr112")'), 0, "marked-spell guard also gates ResRefs");
	actor.objects.LastMarkedSpell = 2112;
	assert.equal(evaluate('HaveSpellRES("othr112")'), 1);
	assert.equal(evaluate("HaveSpell(0)"), 1);
	assert.equal(evaluate("HaveKnownSpell(2112)"), 1);
	assert.equal(evaluate('HaveKnownSpellRES("othr112")'), 1);
	assert.equal(evaluate("HaveSpellParty(2112)"), 1);
	assert.equal(evaluate('HasInnateAbility("mage",2112)'), 1);

	page.memorizedSpells[0].Flags = 0;
	assert.equal(evaluate('HaveSpellRES("othr112")'), 0);
	assert.equal(evaluate("HaveSpellParty(2112)"), 0);
	assert.equal(evaluate("HaveKnownSpell(2112)"), 1);
	assert.equal(evaluate('HaveKnownSpellRES("othr112")'), 1);
});

test("DamageTaken/HPLost families (Triggers.cpp:1975–2061)", () => {
	const actor = mkActor({ [IE.IE_MAXHITPOINTS]: 30 });
	actor.setBase(IE.IE_HITPOINTS, 10); // lost 20
	actor.LastDamage = 15;
	assert.equal(handlers.damagetaken(actor, trig({ int0Parameter: 15 })), 1);
	assert.equal(handlers.damagetakengt(actor, trig({ int0Parameter: 10 })), 1);
	assert.equal(handlers.damagetakenlt(actor, trig({ int0Parameter: 20 })), 1);
	assert.equal(handlers.damagetaken(actor, trig({ int0Parameter: 99 })), 0);
	const r = rt({ target: actor });
	assert.equal(handlers.hplost(actor, trig({ int0Parameter: 20 }), r), 1);
	assert.equal(handlers.hplostgt(actor, trig({ int0Parameter: 15 }), r), 1);
	assert.equal(handlers.hplostlt(actor, trig({ int0Parameter: 25 }), r), 1);
	assert.equal(handlers.hplost(actor, trig({ int0Parameter: 10 }), r), 0);
});

// ── HPPercent/CheckSkill/RandomNum/Level/interaction batch (round 564) ──────

test("HPPercent/CheckSkill/Level families (Triggers.cpp:2062,2143,2680)", () => {
	const target = mkActor({ [IE.IE_MAXHITPOINTS]: 40 });
	target.setBase(IE.IE_HITPOINTS, 20); // 50%
	target.getXPLevel = () => 7;
	target.getSkill = (skill, ids) => (skill === 100 ? 15 : -1);
	const sender = mkSender();
	const r = rt({ target });
	assert.equal(handlers.hppercent(sender, trig({ int0Parameter: 50 }), r), 1);
	assert.deepEqual(sender.lastTriggers.at(-1), [TRIGGER.hpgt, target.getGlobalID()]);
	assert.equal(handlers.hppercentgt(sender, trig({ int0Parameter: 40 }), r), 1);
	assert.equal(handlers.hppercentlt(sender, trig({ int0Parameter: 60 }), r), 1);
	assert.equal(handlers.hppercent(sender, trig({ int0Parameter: 99 }), r), 0);
	// CheckSkill via the getSkill seam
	assert.equal(handlers.checkskill(sender, trig({ int0Parameter: 15, int1Parameter: 100 }), r), 1);
	assert.equal(
		handlers.checkskillgt(sender, trig({ int0Parameter: 10, int1Parameter: 100 }), r),
		1,
	);
	assert.equal(
		handlers.checkskilllt(sender, trig({ int0Parameter: 20, int1Parameter: 100 }), r),
		1,
	);
	assert.equal(
		handlers.checkskill(sender, trig({ int0Parameter: 15, int1Parameter: 999 }), r),
		0,
		"unknown skill → -1 → 0",
	);
	// Level
	assert.equal(handlers.level(sender, trig({ int0Parameter: 7 }), r), 1);
	assert.equal(handlers.levelgt(sender, trig({ int0Parameter: 6 }), r), 1);
	assert.equal(handlers.levellt(sender, trig({ int0Parameter: 8 }), r), 1);
});

test("RandomNum (Triggers.cpp:2611) / OpenState (Triggers.cpp:2635) / IsLocked (Triggers.cpp:2663)", () => {
	// RandomNum: randomNumValue % int0 vs int1-1
	const r = { randomNumValue: 7 };
	assert.equal(
		handlers.randomnum(null, trig({ int0Parameter: 10, int1Parameter: 8 }), r),
		1,
		"7%10=7 == 8-1",
	);
	assert.equal(
		handlers.randomnumgt(null, trig({ int0Parameter: 10, int1Parameter: 5 }), r),
		1,
		"7 > 4",
	);
	assert.equal(
		handlers.randomnumlt(null, trig({ int0Parameter: 10, int1Parameter: 9 }), r),
		1,
		"7 < 8",
	);
	assert.equal(
		handlers.randomnum(null, trig({ int0Parameter: 0, int1Parameter: 1 }), r),
		0,
		"int0<=0",
	);
	assert.equal(
		handlers.randomnum(null, trig({ int0Parameter: 10, int1Parameter: 0 }), r),
		0,
		"int1<=0",
	);
	// OpenState: door open
	const door = new Door();
	const rd = rt({ target: door });
	door.setDoorOpen(true, false, 0, false);
	assert.equal(handlers.openstate(null, trig({ int0Parameter: 1 }), rd), 1, "open == 1");
	assert.equal(handlers.openstate(null, trig({ int0Parameter: 0 }), rd), 0);
	// IsLocked
	assert.equal(handlers.islocked(null, trig({}), rd), 0, "unlocked");
	door.Flags |= DOOR_LOCKED;
	assert.equal(handlers.islocked(null, trig({}), rd), 1, "locked");
	// OpenState on a container: !IsLocked()==!int0 reduces to IsLocked()==int0,
	// so an unlocked container (IsLocked 0) matches int0=0 (upstream formula).
	const cont = new Container();
	const rc = rt({ target: cont });
	assert.equal(handlers.openstate(null, trig({ int0Parameter: 0 }), rc), 1, "unlocked matches 0");
	assert.equal(handlers.openstate(null, trig({ int0Parameter: 1 }), rc), 0);
});

test("NumTimesInteracted family (Triggers.cpp:1391–1442)", () => {
	const actor = mkActor({});
	actor.PCStats = { Interact: new Array(24).fill(0) };
	actor.PCStats.Interact[3] = 5;
	const sender = mkSender();
	const r = rt({ target: actor });
	assert.equal(
		handlers.numtimesinteracted(sender, trig({ int0Parameter: 3, int1Parameter: 5 }), r),
		1,
	);
	assert.equal(
		handlers.numtimesinteractedgt(sender, trig({ int0Parameter: 3, int1Parameter: 4 }), r),
		1,
	);
	assert.equal(
		handlers.numtimesinteractedlt(sender, trig({ int0Parameter: 3, int1Parameter: 6 }), r),
		1,
	);
	assert.equal(
		handlers.numtimesinteracted(sender, trig({ int0Parameter: 24, int1Parameter: 0 }), r),
		0,
		"npcid >= MAX_INTERACT",
	);
	// no PCStats → 0
	const bare = mkActor({});
	assert.equal(
		handlers.numtimesinteracted(
			sender,
			trig({ int0Parameter: 3, int1Parameter: 5 }),
			rt({ target: bare }),
		),
		0,
	);
	// no object → falls back to sender
	sender.PCStats = { Interact: new Array(24).fill(0) };
	sender.PCStats.Interact[2] = 9;
	assert.equal(
		handlers.numtimesinteracted(
			sender,
			trig({ int0Parameter: 2, int1Parameter: 9 }),
			rt({ target: null }),
		),
		1,
	);
});

// ── state/actor-status trigger batch (round 565) ────────────────────────────

test("IsTeamBitOn (Triggers.cpp:242) / InPartySlot (Triggers.cpp:336) / IsAClown (Triggers.cpp:353) / IsGabber (Triggers.cpp:362) / School (Triggers.cpp:436)", () => {
	const actor = mkActor({ [IE.IE_TEAM]: 4, [IE.IE_KIT]: 0x20 << 3 });
	const sender = mkSender();
	const r = rt({ target: actor });
	// objectParameter present → resolves to the target actor
	assert.equal(handlers.isteambiton(sender, trig({ int0Parameter: 4, objectParameter: {} }), r), 1);
	assert.equal(handlers.isteambiton(sender, trig({ int0Parameter: 2, objectParameter: {} }), r), 0);
	// no object → uses sender's own team
	sender.setBase(IE.IE_TEAM, 4);
	assert.equal(handlers.isteambiton(sender, trig({ int0Parameter: 4 }), r), 1);
	// IsAClown: actor yes, door no
	assert.equal(handlers.isaclown(sender, trig({}), r), 1);
	assert.equal(handlers.isaclown(sender, trig({}), rt({ target: new Door() })), 0);
	// School: kit == 0x20 << int0
	assert.equal(handlers.school(sender, trig({ int0Parameter: 3 }), r), 1);
	assert.equal(handlers.school(sender, trig({ int0Parameter: 2 }), r), 0);
	// InPartySlot: game.getPC + matchActor
	const game = { getPC: (i) => (i === 2 ? actor : null) };
	const rp = {
		matching: { ...r.matching, game, matchActor: (s, gid, obj) => gid === actor.getGlobalID() },
	};
	assert.equal(handlers.inpartyslot(sender, trig({ int0Parameter: 2 }), rp), 1);
	assert.equal(handlers.inpartyslot(sender, trig({ int0Parameter: 5 }), rp), 0, "empty slot");
	// IsGabber: dialog speaker
	const dh = { isSpeaker: (e) => e === actor };
	sender.services.gameControl = { dialogHandler: dh };
	assert.equal(handlers.isgabber(sender, trig({}), r), 1);
	assert.equal(handlers.isgabber(sender, trig({}), rt({ target: new Door() })), 0);
});

test("IsActive (Triggers.cpp:377) / InTrap (Triggers.cpp:408) / ActionListEmpty (Triggers.cpp:1507)", () => {
	// IsActive: actor schedule
	const actor = mkActor({});
	actor.schedule = () => true;
	const sender = mkSender();
	assert.equal(handlers.isactive(sender, trig({}), rt({ target: actor })), 1);
	actor.schedule = () => false;
	assert.equal(handlers.isactive(sender, trig({}), rt({ target: actor })), 0);
	// IsActive: container disabled flag
	const cont = new Container();
	assert.equal(handlers.isactive(sender, trig({}), rt({ target: cont })), 1);
	cont.Flags |= CONT_DISABLED;
	assert.equal(handlers.isactive(sender, trig({}), rt({ target: cont })), 0);
	// InTrap
	actor.InternalFlags |= IF.INTRAP;
	assert.equal(handlers.intrap(sender, trig({}), rt({ target: actor })), 1);
	// ActionListEmpty
	assert.equal(handlers.actionlistempty(sender, trig({})), 1, "no actions");
	sender.CurrentAction = { actionID: 1 };
	assert.equal(handlers.actionlistempty(sender, trig({})), 0);
	sender.CurrentAction = null;
	sender.actionQueue.push({ actionID: 2 });
	assert.equal(handlers.objectactionlistempty(sender, trig({}), rt({ target: sender })), 0);
});

test("CheckSpellState/StateCheck/NotStateCheck/ExtendedStateCheck (Triggers.cpp:2547–2610)", () => {
	const actor = mkActor({ [IE.IE_STATE_ID]: 0b1010, [IE.IE_EXTSTATE_ID]: 0b0100 });
	actor.spellStates[0] = 0b100; // bit 2
	const sender = mkSender();
	const r = rt({ target: actor });
	assert.equal(handlers.checkspellstate(sender, trig({ int0Parameter: 2 }), r), 1);
	assert.equal(handlers.checkspellstate(sender, trig({ int0Parameter: 3 }), r), 0);
	assert.equal(handlers.checkspellstate(sender, trig({ int0Parameter: 256 }), r), 0, ">255 veto");
	// StateCheck marks statecheck
	assert.equal(handlers.statecheck(sender, trig({ int0Parameter: 0b1000 }), r), 1);
	assert.deepEqual(sender.lastTriggers.at(-1), [TRIGGER.statecheck, actor.getGlobalID()]);
	assert.equal(handlers.statecheck(sender, trig({ int0Parameter: 0b0100 }), r), 0);
	// NotStateCheck: state & ~int0 (any other bit set)
	assert.equal(
		handlers.notstatecheck(sender, trig({ int0Parameter: 0b1000 }), r),
		1,
		"bit 0b0010 still set",
	);
	assert.equal(
		handlers.notstatecheck(sender, trig({ int0Parameter: 0b1010 }), r),
		0,
		"all bits masked",
	);
	// ExtendedStateCheck
	assert.equal(handlers.extendedstatecheck(sender, trig({ int0Parameter: 0b0100 }), r), 1);
	assert.equal(handlers.extendedstatecheck(sender, trig({ int0Parameter: 0b0001 }), r), 0);
});

// ── location/visibility trigger batch (round 566) ───────────────────────────

test("PersonalSpaceDistance (Triggers.cpp:1522) / AtLocation (Triggers.cpp:1619) / NearLocation (Triggers.cpp:1635)", () => {
	const sender = mkSender();
	sender.setPos(new Point(0, 0));
	const near = mkActor({});
	near.setPos(new Point(10, 0));
	const r = rt({ target: near });
	assert.equal(
		handlers.personalspacedistance(sender, trig({ int0Parameter: 5 }), r),
		1,
		"within 5ft",
	);
	// far actor: personal space exceeds 0ft
	const far = mkActor({});
	far.setPos(new Point(5000, 0));
	assert.equal(
		handlers.personalspacedistance(sender, trig({ int0Parameter: 0 }), rt({ target: far })),
		0,
	);
	// AtLocation: strict equality
	assert.equal(handlers.atlocation(sender, trig({ pointParameter: new Point(10, 0) }), r), 1);
	assert.equal(handlers.atlocation(sender, trig({ pointParameter: new Point(11, 0) }), r), 0);
	// NearLocation: coordinate form (int0>=0 → Point(int0,int1), range int2)
	assert.equal(
		handlers.nearlocation(
			sender,
			trig({
				pointParameter: new Point(0, 0),
				int0Parameter: 10,
				int1Parameter: 0,
				int2Parameter: 5,
			}),
			r,
		),
		1,
	);
	// NearLocation: int0<0 → sender's position
	assert.equal(
		handlers.nearlocation(
			sender,
			trig({ pointParameter: new Point(0, 0), int0Parameter: -1, int2Parameter: 5 }),
			r,
		),
		1,
	);
});

test("Trigger (Triggers.cpp:1694) / CreatureHidden (Triggers.cpp:1848) / BecameVisible (Triggers.cpp:1868)", () => {
	const sender = mkSender();
	// Trigger: matchTrigger(trigger, int0)
	sender.addTrigger({ triggerID: TRIGGER.trigger, param1: 7, param2: 0, flags: 0 });
	assert.equal(handlers.trigger(sender, trig({ int0Parameter: 7 })), 1);
	assert.equal(handlers.trigger(sender, trig({ int0Parameter: 8 })), 0);
	// BecameVisible
	assert.equal(handlers.becamevisible(sender, trig({})), 0);
	sender.addTrigger({ triggerID: TRIGGER.becamevisible, param1: 0, param2: 0, flags: 0 });
	assert.equal(handlers.becamevisible(sender, trig({})), 1);
	// CreatureHidden: avatarremoval → hidden
	const actor = mkActor({ [IE.IE_AVATARREMOVAL]: 1 });
	assert.equal(handlers.creaturehidden(sender, trig({}), rt({ target: actor })), 1);
	// visible flag → not hidden
	const vis = mkActor({});
	vis.InternalFlags |= IF.VISIBLE;
	assert.equal(handlers.creaturehidden(sender, trig({}), rt({ target: vis })), 0);
	// no avatarremoval, no visible flag → hidden
	const hid = mkActor({});
	hid.InternalFlags &= ~IF.VISIBLE;
	assert.equal(handlers.creaturehidden(sender, trig({}), rt({ target: hid })), 1);
});

test("NearSavedLocation (Triggers.cpp:1661) / InLine (Triggers.cpp:1583)", () => {
	const sender = mkSender();
	sender.setPos(new Point(0, 0));
	// NearSavedLocation: saved pos
	const actor = mkActor({ [IE.IE_SAVEDXPOS]: 10, [IE.IE_SAVEDYPOS]: 0 });
	actor.setPos(new Point(0, 0));
	const r = rt({ target: actor });
	assert.equal(
		handlers.nearsavedlocation(actor, trig({ int0Parameter: 5 }), r),
		1,
		"within 5ft of saved (10,0)",
	);
	// no saved pos → HomeLocation (0,0)
	const home = mkActor({});
	home.HomeLocation = new Point(0, 0);
	assert.equal(
		handlers.nearsavedlocation(home, trig({ int0Parameter: 1 }), rt({ target: home })),
		1,
	);
	// InLine: sender at origin, scr1 and scr2 along the same ray
	const scr1 = mkActor({});
	scr1.setPos(new Point(10, 0));
	const scr2 = mkActor({});
	scr2.setPos(new Point(20, 0));
	const map = {
		getActor: () => scr2,
		getTileMap: () => null,
		getCurrentArea() {
			return this;
		},
	};
	sender.setMap(map);
	const ri = { matching: { getScriptableFromObject: () => scr1 } };
	assert.equal(handlers.inline(sender, trig({}), ri), 1, "collinear → angle 0");
	// scr2 off the ray → angle >= 30
	scr2.setPos(new Point(0, 20));
	assert.equal(handlers.inline(sender, trig({}), ri), 0);
});

// ── party count/gold/level trigger batch (round 567) ────────────────────────

test("PartyCount/PartyCountAlive/PartyGold (Triggers.cpp:2982–3055)", () => {
	const game = { getPartySize: (alive) => (alive ? 3 : 5), partyGold: 100 };
	const r = { matching: { game } };
	assert.equal(handlers.partycounteq(null, trig({ int0Parameter: 5 }), r), 1);
	assert.equal(handlers.numinparty(null, trig({ int0Parameter: 5 }), r), 1, "alias");
	assert.equal(handlers.partycountlt(null, trig({ int0Parameter: 6 }), r), 1);
	assert.equal(handlers.partycountgt(null, trig({ int0Parameter: 4 }), r), 1);
	assert.equal(handlers.numinpartyalive(null, trig({ int0Parameter: 3 }), r), 1);
	assert.equal(handlers.numinpartyalivegt(null, trig({ int0Parameter: 2 }), r), 1);
	assert.equal(handlers.numinpartyalivelt(null, trig({ int0Parameter: 4 }), r), 1);
	assert.equal(handlers.partygold(null, trig({ int0Parameter: 100 }), r), 1);
	assert.equal(handlers.partygoldgt(null, trig({ int0Parameter: 99 }), r), 1);
	assert.equal(handlers.partygoldlt(null, trig({ int0Parameter: 101 }), r), 1);
});

test("LevelParty (Triggers.cpp:3012) / CheckPartyLevel (Triggers.cpp:3835) / CheckPartyAverageLevel (Triggers.cpp:3844)", () => {
	const game = {
		getPartySize: (alive) => (alive ? 2 : 4),
		getTotalPartyLevel: (alive) => (alive ? 14 : 20),
	};
	const r = { matching: { game } };
	// average alive = 14/2 = 7
	assert.equal(handlers.levelparty(null, trig({ int0Parameter: 7 }), r), 1);
	assert.equal(handlers.levelpartylt(null, trig({ int0Parameter: 8 }), r), 1);
	assert.equal(handlers.levelpartygt(null, trig({ int0Parameter: 6 }), r), 1);
	// empty party → 0
	const empty = { matching: { game: { getPartySize: () => 0, getTotalPartyLevel: () => 0 } } };
	assert.equal(handlers.levelparty(null, trig({ int0Parameter: 0 }), empty), 0);
	// CheckPartyLevel: total >= int0
	assert.equal(handlers.checkpartylevel(null, trig({ int0Parameter: 20 }), r), 1);
	assert.equal(handlers.checkpartylevel(null, trig({ int0Parameter: 21 }), r), 0);
	// CheckPartyAverageLevel: upstream bug — 1 for modes 1/2/3 regardless, 0 otherwise
	assert.equal(
		handlers.checkpartyaveragelevel(null, trig({ int0Parameter: 999, int1Parameter: 1 }), r),
		1,
	);
	assert.equal(
		handlers.checkpartyaveragelevel(null, trig({ int0Parameter: 999, int1Parameter: 2 }), r),
		1,
	);
	assert.equal(
		handlers.checkpartyaveragelevel(null, trig({ int0Parameter: 999, int1Parameter: 3 }), r),
		1,
	);
	assert.equal(
		handlers.checkpartyaveragelevel(null, trig({ int0Parameter: 5, int1Parameter: 0 }), r),
		0,
		"LESS_OR_EQUALS → 0",
	);
});

test("EntirePartyOnMap (Triggers.cpp:2881) / AnyPCOnMap (Triggers.cpp:2895) / InActiveArea (Triggers.cpp:2909) / PartyRested (Triggers.cpp:4017) / BeenInParty (Triggers.cpp:4324)", () => {
	// SetMap's guard requires self-referencing maps (Scriptable.cpp:110, Map.cpp:197).
	const map = {
		getCurrentArea() {
			return this;
		},
	};
	const other = {
		getCurrentArea() {
			return this;
		},
	};
	const pc1 = mkActor({});
	pc1.setMap(map);
	const pc2 = mkActor({});
	pc2.setMap(map);
	const sender = mkSender();
	sender.setMap(map);
	const game = { getPartySize: () => 2, getPC: (i) => [pc1, pc2][i], getCurrentArea: () => map };
	const r = { matching: { game, getScriptableFromObject: () => pc1 } };
	assert.equal(handlers.entirepartyonmap(sender, trig({}), r), 1);
	assert.equal(handlers.anypconmap(sender, trig({}), r), 1);
	pc2.setMap(other);
	assert.equal(handlers.entirepartyonmap(sender, trig({}), r), 0, "one PC elsewhere");
	assert.equal(handlers.anypconmap(sender, trig({}), r), 1, "pc1 still here");
	// InActiveArea
	assert.equal(handlers.inactivearea(sender, trig({}), r), 1);
	pc1.setMap(other);
	assert.equal(handlers.inactivearea(sender, trig({}), r), 0);
	// PartyRested
	assert.equal(handlers.partyrested(sender, trig({})), 0);
	sender.addTrigger({ triggerID: TRIGGER.partyrested, param1: 0, param2: 0, flags: 0 });
	assert.equal(handlers.partyrested(sender, trig({})), 1);
	// BeenInParty
	const been = mkActor({ [IE.IE_MC_FLAGS]: IE.MC_BEENINPARTY });
	assert.equal(handlers.beeninparty(been, trig({})), 1);
	assert.equal(handlers.beeninparty(mkActor({}), trig({})), 0);
});

// ── spell-effect counter trigger batch (round 568) ──────────────────────────

// A fxqueue mock keyed by "ref:power" → effect (or true for infinite).
const fxActor = (stats, effects = {}) => {
	const a = mkActor(stats);
	a.fxqueue = {
		hasEffectWithPower: (ref, power) => effects[`${ref}:${power}`] ?? null,
	};
	return a;
};

test("HasBounceEffects (Triggers.cpp:4157) / HasImmunityEffects (Triggers.cpp:4169) / NumMirrorImages (Triggers.cpp:4387–4409)", () => {
	const sender = mkSender();
	const bounce = mkActor({ [IE.IE_BOUNCE]: 1 });
	assert.equal(handlers.hasbounceeffects(sender, trig({}), rt({ target: bounce })), 1);
	assert.equal(handlers.hasbounceeffects(sender, trig({}), rt({ target: mkActor({}) })), 0);
	const immune = mkActor({ [IE.IE_IMMUNITY]: 1 });
	assert.equal(handlers.hasimmunityeffects(sender, trig({}), rt({ target: immune })), 1);
	const mirror = mkActor({ [IE.IE_MIRRORIMAGES]: 3 });
	const r = rt({ target: mirror });
	assert.equal(handlers.nummirrorimages(sender, trig({ int0Parameter: 3 }), r), 1);
	assert.equal(handlers.nummirrorimagesgt(sender, trig({ int0Parameter: 2 }), r), 1);
	assert.equal(handlers.nummirrorimageslt(sender, trig({ int0Parameter: 4 }), r), 1);
});

test("BouncingSpellLevel/NumBouncingSpellLevel + immunity (Triggers.cpp:4426–4500)", () => {
	const sender = mkSender();
	// plain bounce → infinite count (0xFFFFFFFF)
	const plain = fxActor({}, { "Bounce:SpellLevel:3": { Parameter1: 0 } });
	const r = rt({ target: plain });
	assert.equal(handlers.bouncingspelllevel(sender, trig({ int0Parameter: 3 }), r), 1);
	assert.equal(
		handlers.numbouncingspelllevel(
			sender,
			trig({ int0Parameter: 3, int1Parameter: 0xffffffff }),
			r,
		),
		1,
	);
	// decrementing bounce → Parameter1 count
	const dec = fxActor({}, { "Bounce:SpellLevelDec:3": { Parameter1: 5 } });
	const rd = rt({ target: dec });
	assert.equal(handlers.bouncingspelllevel(sender, trig({ int0Parameter: 3 }), rd), 1);
	assert.equal(
		handlers.numbouncingspelllevel(sender, trig({ int0Parameter: 3, int1Parameter: 5 }), rd),
		1,
	);
	assert.equal(
		handlers.numbouncingspelllevelgt(sender, trig({ int0Parameter: 3, int1Parameter: 4 }), rd),
		1,
	);
	assert.equal(
		handlers.numbouncingspelllevellt(sender, trig({ int0Parameter: 3, int1Parameter: 6 }), rd),
		1,
	);
	// immunity mirrors the same shape
	const imm = fxActor({}, { "Protection:SpellLevelDec:2": { Parameter1: 7 } });
	const ri = rt({ target: imm });
	assert.equal(handlers.immunetospelllevel(sender, trig({ int0Parameter: 2 }), ri), 1);
	assert.equal(
		handlers.numimmunetospelllevel(sender, trig({ int0Parameter: 2, int1Parameter: 7 }), ri),
		1,
	);
	// no effect → 0
	assert.equal(
		handlers.numbouncingspelllevel(
			sender,
			trig({ int0Parameter: 9, int1Parameter: 0 }),
			rt({ target: fxActor({}) }),
		),
		1,
		"count 0 == 0",
	);
});

test("TimeStopCounter/TimeStopObject/NumTrappingSpellLevel (Triggers.cpp:4502–4580)", () => {
	const sender = mkSender();
	const game = { remainingTimestop: () => 10, timestopper: null };
	const r = { matching: { game, getScriptableFromObject: () => sender } };
	assert.equal(handlers.timestopcounter(sender, trig({ int0Parameter: 10 }), r), 1);
	assert.equal(handlers.timestopcountergt(sender, trig({ int0Parameter: 9 }), r), 1);
	assert.equal(handlers.timestopcounterlt(sender, trig({ int0Parameter: 11 }), r), 1);
	// TimeStopObject
	game.timestopper = sender;
	assert.equal(handlers.timestopobject(sender, trig({}), r), 1);
	game.timestopper = null;
	assert.equal(handlers.timestopobject(sender, trig({}), r), 0);
	// NumTrappingSpellLevel: SpellTrap Parameter1
	const trap = fxActor({}, { "SpellTrap:4": { Parameter1: 2 } });
	const rt2 = rt({ target: trap });
	assert.equal(
		handlers.numtrappingspelllevel(sender, trig({ int0Parameter: 4, int1Parameter: 2 }), rt2),
		1,
	);
	assert.equal(
		handlers.numtrappingspelllevelgt(sender, trig({ int0Parameter: 4, int1Parameter: 1 }), rt2),
		1,
	);
	assert.equal(
		handlers.numtrappingspelllevellt(sender, trig({ int0Parameter: 4, int1Parameter: 3 }), rt2),
		1,
	);
	assert.equal(
		handlers.numtrappingspelllevel(sender, trig({ int0Parameter: 9, int1Parameter: 0 }), rt2),
		1,
		"no trap → 0",
	);
});

// ── marked-spell/object + proficiency + combat batch (round 569) ────────────

test("SetLastMarkedObject/SetSpellTarget/ForceMarkedSpell/IsMarkedSpell/LastMarkedObject (Triggers.cpp:2269–2370,3425)", () => {
	const sender = mkSender();
	const target = mkActor({});
	const r = rt({ target });
	// SetLastMarkedObject
	assert.equal(handlers.setlastmarkedobject(sender, trig({}), r), 1);
	assert.equal(sender.objects.LastMarked, target.getGlobalID());
	// non-actor target → 0
	assert.equal(handlers.setlastmarkedobject(sender, trig({}), rt({ target: new Door() })), 0);
	// SetSpellTarget
	assert.equal(handlers.setspelltarget(sender, trig({}), r), 1);
	assert.equal(sender.objects.LastSpellTarget, target.getGlobalID());
	// Nothing invalidates
	assert.equal(handlers.setspelltarget(sender, trig({}), rt({ target: null })), 1);
	assert.equal(sender.objects.LastSpellTarget, 0);
	assert.ok(sender.objects.LastTargetPos.isInvalid());
	// ForceMarkedSpell / IsMarkedSpell
	assert.equal(handlers.forcemarkedspell(sender, trig({ int0Parameter: 2112 })), 1);
	assert.equal(handlers.ismarkedspell(sender, trig({ int0Parameter: 2112 })), 1);
	assert.equal(handlers.ismarkedspell(sender, trig({ int0Parameter: 999 })), 0);
	// LastMarkedObject via matchActor
	sender.objects.LastMarked = target.getGlobalID();
	const rm = { matching: { matchActor: (s, gid, obj) => gid === target.getGlobalID() } };
	assert.equal(handlers.lastmarkedobject(sender, trig({}), rm), 1);
});

test("Proficiency / ExtraProficiency (Triggers.cpp:3074–3145) / ActuallyInCombat (Triggers.cpp:4081)", () => {
	const sender = mkSender();
	// Proficiency: BG2-style stat at the proficiency index
	const prof = mkActor({ [IE.IE_PROFICIENCYBASTARDSWORD + 5]: 3 });
	const r = rt({ target: prof });
	assert.equal(handlers.proficiency(sender, trig({ int0Parameter: 5, int1Parameter: 3 }), r), 1);
	assert.equal(handlers.proficiencygt(sender, trig({ int0Parameter: 5, int1Parameter: 2 }), r), 1);
	assert.equal(handlers.proficiencylt(sender, trig({ int0Parameter: 5, int1Parameter: 4 }), r), 1);
	// special proftype 254 → 1, 255 → 0
	assert.equal(handlers.proficiency(sender, trig({ int0Parameter: 254, int1Parameter: 1 }), r), 1);
	assert.equal(handlers.proficiency(sender, trig({ int0Parameter: 255, int1Parameter: 0 }), r), 1);
	// ExtraProficiency: IE_FREESLOTS
	const free = mkActor({ [IE.IE_FREESLOTS]: 2 });
	const rf = rt({ target: free });
	assert.equal(handlers.extraproficiency(sender, trig({ int0Parameter: 2 }), rf), 1);
	assert.equal(handlers.extraproficiencygt(sender, trig({ int0Parameter: 1 }), rf), 1);
	assert.equal(handlers.extraproficiencylt(sender, trig({ int0Parameter: 3 }), rf), 1);
	// ActuallyInCombat
	assert.equal(
		handlers.actuallyincombat(sender, trig({}), {
			matching: { game: { anyPCInCombat: () => true } },
		}),
		1,
	);
	assert.equal(
		handlers.actuallyincombat(sender, trig({}), {
			matching: { game: { anyPCInCombat: () => false } },
		}),
		0,
	);
});

// ── weapon/combat trigger batch (round 570) ─────────────────────────────────

test("OutOfAmmo / HasWeaponEquipped (Triggers.cpp:3654–3706) / IsWeaponRanged (Triggers.cpp:4022)", () => {
	Inventory.init();
	Inventory.setFistSlot(8);
	Inventory.setWeaponSlot(3);
	const sender = mkSender();
	// fist equipped (Equipped = IW_NO_EQUIPPED) → out of ammo
	const fist = invActor([]);
	fist.inventory.Equipped = 1000;
	assert.equal(handlers.outofammo(sender, trig({ objectParameter: {} }), rt({ target: fist })), 1);
	assert.equal(
		handlers.haveusableweapon(sender, trig({ objectParameter: {} }), rt({ target: fist })),
		1,
		"synonym",
	);
	assert.equal(handlers.haveusableweaponequipped(fist, trig({})), 0);
	assert.equal(handlers.hasweaponequipped(sender, trig({}), rt({ target: fist })), 0);
	assert.equal(handlers.hasweaponequiped(sender, trig({}), rt({ target: fist })), 0, "typo alias");
	// weapon equipped (Equipped = 0 → melee slot 3)
	const armed = invActor([]);
	armed.inventory.Equipped = 0;
	assert.equal(handlers.outofammo(sender, trig({ objectParameter: {} }), rt({ target: armed })), 0);
	assert.equal(handlers.haveusableweaponequipped(armed, trig({})), 1);
	assert.equal(handlers.hasweaponequipped(sender, trig({}), rt({ target: armed })), 1);
	// IsWeaponRanged: GetEquipped() < 0
	const ranged = invActor([]);
	ranged.inventory.Equipped = -1;
	assert.equal(handlers.isweaponranged(sender, trig({}), rt({ target: ranged })), 1);
	assert.equal(handlers.isweaponranged(sender, trig({}), rt({ target: armed })), 0);
});

test("ChargeCount (Triggers.cpp:3795) / InWeaponRange (Triggers.cpp:3625) / Sequence (Triggers.cpp:4037)", () => {
	const sender = mkSender();
	// ChargeCount: item Usages[0] = 5
	const actor = invActor([
		[0, { ItemResRef: "WAND01", Flags: 0, Usages: [5, 0, 0], MaxStackAmount: 0 }],
	]);
	const r = rt({ target: actor });
	assert.equal(
		handlers.chargecount(
			sender,
			trig({ resref0Parameter: "WAND01", int0Parameter: 0, int1Parameter: 5, int2Parameter: 1 }),
			r,
		),
		1,
		"EQUALS",
	);
	assert.equal(
		handlers.chargecount(
			sender,
			trig({ resref0Parameter: "WAND01", int0Parameter: 0, int1Parameter: 6, int2Parameter: 2 }),
			r,
		),
		1,
		"LESS_THAN",
	);
	assert.equal(
		handlers.chargecount(
			sender,
			trig({ resref0Parameter: "WAND01", int0Parameter: 0, int1Parameter: 4, int2Parameter: 3 }),
			r,
		),
		1,
		"GREATER_THAN",
	);
	assert.equal(
		handlers.chargecount(
			sender,
			trig({ resref0Parameter: "WAND01", int0Parameter: 3, int1Parameter: 5, int2Parameter: 1 }),
			r,
		),
		0,
		"int0>2",
	);
	assert.equal(
		handlers.chargecount(
			sender,
			trig({ resref0Parameter: "NOPE", int0Parameter: 0, int1Parameter: 5, int2Parameter: 1 }),
			r,
		),
		0,
		"no item",
	);
	// InWeaponRange reads the actor's own GetWeapon/GetWeaponRange (r1485): a
	// ranged weapon reaches a target 10 feet off, and a phantom services seam
	// (which the boot never provides) is not consulted.
	const ranged = mkActor({ [IE.IE_VISUALRANGE]: 30 });
	ranged.weaponInfo[0].extHeader = new ITMExtHeader({ AttackType: ITEM_AT.BOW });
	ranged.weaponInfo[0].range = 10;
	ranged.setPos(new Point(0, 0));
	const far = mkActor({});
	far.setPos(new Point(160, 0)); // feet2Pixels(10, 0) === 160
	assert.equal(handlers.inweaponrange(ranged, trig({}), rt({ target: far })), 1);
	// no equipped weapon (fist) → range 0 → the same target is out of reach
	const bare = mkActor({ [IE.IE_VISUALRANGE]: 30 });
	bare.setPos(new Point(0, 0));
	assert.equal(handlers.inweaponrange(bare, trig({}), rt({ target: far })), 0);
	// a services.getWeapon stub used to fake a weapon; it must not be read
	const faked = mkActor(
		{ [IE.IE_VISUALRANGE]: 30 },
		{ getWeapon: () => ({}), getWeaponRange: () => 10 },
	);
	faked.setPos(new Point(0, 0));
	assert.equal(
		handlers.inweaponrange(faked, trig({}), rt({ target: far })),
		0,
		"phantom services.getWeapon/getWeaponRange ignored",
	);
	// Sequence: actor stance
	const st = mkActor({});
	st.StanceID = 7;
	assert.equal(handlers.sequence(sender, trig({ int0Parameter: 7 }), rt({ target: st })), 1);
	assert.equal(handlers.sequence(sender, trig({ int0Parameter: 2 }), rt({ target: st })), 0);
});
