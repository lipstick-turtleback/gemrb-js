// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the action batch (ActionLinks.js): DisplayString family, orientation,
// variable arithmetic, SetVisualRange, PlaySound. Unit tests drive the handlers
// with a controlled runtime (spying the presentation seams); one integration test
// runs an action through initializeIEScript + ScriptRuntime.executeAction.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import {
	Actor,
	DSF,
	defaultTimeStruct,
	GFFlags,
	HCStrings,
	IE,
	initializeIEScript,
	Point,
	ScriptableType,
	Table,
} from "../src/index.js";

const { ST_AREA } = ScriptableType;
const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.released = 0;
	const orig = a.releaseCurrentAction.bind(a);
	a.releaseCurrentAction = () => {
		a.released++;
		return orig();
	};
	return a;
}

function mockVars() {
	const store = new Map();
	return {
		checkVariable: (_s, name) => (store.has(name) ? store.get(name) : 0),
		setVariable: (_s, name, val) => store.set(name, val >>> 0),
		_store: store,
	};
}

function rt({ target = null, game = {}, features = [], time = 0, vars } = {}) {
	const displayed = [];
	const sounds = [];
	return {
		matching: { getScriptableFromObject: () => target, game: { gameTime: time, ...game } },
		variables: vars ?? mockVars(),
		hasFeature: (f) => features.includes(f),
		timeStruct: defaultTimeStruct(),
		displayString: (t, s, f) => displayed.push([t, s, f]),
		// core->GetAudioPlayback() / GetAudioSettings() (Actions.cpp:1933–1955)
		audioSettings: {
			configPresetByChannel: (channel, p) => ({ channel, position: p }),
		},
		audioPlayback: {
			playSpeech: (ref, config) => sounds.push(["speech", ref, config]),
			playAt: (ref, preset, channel, p) => sounds.push(["at", ref, preset, channel, p]),
			playPreset: (ref, preset, channel) => sounds.push(["preset", ref, preset, channel]),
		},
		_displayed: displayed,
		_sounds: sounds,
	};
}

const act = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	pointParameter: new Point(0, 0),
	flags: 0,
	objects: [null, null, null],
	...o,
});

function pickpocketFeedback(thiefSkill, victimSkill, roll, third = false) {
	const thief = mkActor({ [IE.IE_PICKPOCKET]: thiefSkill });
	const victim = mkActor({ [IE.IE_EA]: IE.EA_NEUTRAL, [IE.IE_PICKPOCKET]: victimSkill });
	thief.area = {};
	thief.luckyRoll = () => roll;
	thief.getSkill = () => thiefSkill;
	thief.setModal = () => {};
	thief.cureInvisibility = () => {};
	victim.getXPLevel = () => 0xfffffffe;
	victim.getAbilityBonus = () => 0;
	const feedback = [];
	const runtime = rt({ features: third ? [GFFlags.RULES_3ED] : [] });
	runtime.matching.getStoredActorFromObject = () => victim;
	runtime.randomNumValue = 0;
	runtime.roll = () => roll;
	runtime.hasFeedback = () => true;
	runtime.displaymsg = {
		displayMsgAtLocation: (id) => feedback.push(id),
		displayRollStringName: () => {},
	};
	handlers.pickpockets(thief, act(), runtime);
	assert.equal(thief.released, 1);
	return feedback[0];
}

test("THS-3: classic PickPockets uses signed skills on both sides (Actions.cpp:4729–4754)", () => {
	assert.equal(pickpocketFeedback(0xfffffffd, 0, 50), HCStrings.PickpocketFail);
	assert.equal(pickpocketFeedback(0, 0xfffffffd, 48), HCStrings.PickpocketNone);
});

test("THS-3: 3ed PickPockets uses the signed target level (Actions.cpp:4732–4741)", () => {
	assert.equal(pickpocketFeedback(5, 0, 15, true), HCStrings.PickpocketFail);
});

// --- DisplayString family ---

test("displaystring: console on an actor, +area on a non-actor, target fallback", () => {
	const sender = mkActor();
	const target = mkActor();
	const r = rt({ target });
	handlers.displaystring(sender, act({ int0Parameter: 42 }), r);
	assert.deepEqual(r._displayed, [[target, 42, DSF.CONSOLE]], "actor sender -> console only");
	// non-actor sender adds DS_AREA
	const area = { Type: ST_AREA };
	const r2 = rt({ target });
	handlers.displaystring(area, act({ int0Parameter: 7 }), r2);
	assert.deepEqual(r2._displayed, [[target, 7, DSF.CONSOLE | DSF.AREA]]);
	// no target resolves -> falls back to sender
	const r3 = rt({ target: null });
	handlers.displaystring(sender, act({ int0Parameter: 9 }), r3);
	assert.deepEqual(r3._displayed, [[sender, 9, DSF.CONSOLE]]);
});

test("displaystringhead: head+speech, ONSCREEN_TEXT append hack", () => {
	const sender = mkActor();
	const r = rt();
	handlers.displaystringhead(sender, act({ int0Parameter: 100 }), r);
	assert.deepEqual(r._displayed, [[sender, 100, DSF.HEAD | DSF.SPEECH]]);
	// ONSCREEN_TEXT + strref > 1000000 -> append flag, strref reduced
	const r2 = rt({ features: [GFFlags.ONSCREEN_TEXT] });
	handlers.displaystringhead(sender, act({ int0Parameter: 1000050 }), r2);
	assert.deepEqual(r2._displayed, [[sender, 50, DSF.HEAD | DSF.SPEECH | DSF.APPEND]]);
});

test("displaystringnoname / nonamehead / displaymessage flags", () => {
	const sender = mkActor();
	const r = rt();
	handlers.displaystringnoname(sender, act({ int0Parameter: 5 }), r);
	assert.deepEqual(r._displayed[0], [sender, 5, DSF.CONSOLE | DSF.NONAME]);
	handlers.displaystringnonamehead(sender, act({ int0Parameter: 6 }), r);
	assert.deepEqual(r._displayed[1], [sender, 6, DSF.HEAD | DSF.CONSOLE | DSF.NONAME]);
	handlers.displaymessage(sender, act({ int0Parameter: 8 }), r);
	assert.deepEqual(r._displayed[2], [sender, 8, DSF.CONSOLE | DSF.NONAME]);
	// non-actor noname adds area
	const r2 = rt();
	handlers.displaystringnoname({ Type: ST_AREA }, act({ int0Parameter: 1 }), r2);
	assert.deepEqual(r2._displayed[0][2], DSF.AREA | DSF.CONSOLE | DSF.NONAME);
});

test("displaystringwait: blocks, hijacks int2, releases after the deadline", () => {
	const sender = mkActor();
	const r = rt({ time: 1000 });
	const a = act({ int0Parameter: 77 });
	// first call: displays, sets state, computes deadline = gt + round_size (90)
	handlers.displaystringwait(sender, a, r);
	assert.deepEqual(r._displayed, [[sender, 77, DSF.CONSOLE | DSF.WAIT | DSF.SPEECH | DSF.HEAD]]);
	assert.equal(sender.CurrentActionState, 1);
	assert.equal(a.int2Parameter, 1000 + r.timeStruct.round_size);
	assert.equal(sender.released, 0);
	// second call before the deadline: no release, no re-display
	r.matching.game.gameTime = 1050;
	handlers.displaystringwait(sender, a, r);
	assert.equal(sender.released, 0);
	assert.equal(r._displayed.length, 1);
	// at/after the deadline: releases
	r.matching.game.gameTime = a.int2Parameter;
	handlers.displaystringwait(sender, a, r);
	assert.equal(sender.released, 1);
	// a positive GetWait overrides round_size
	const sender2 = mkActor();
	sender2.setWait(200);
	const r2 = rt({ time: 0 });
	const a2 = act({ int0Parameter: 1 });
	handlers.displaystringwait(sender2, a2, r2);
	assert.equal(a2.int2Parameter, 200, "uses GetWait when positive");
});

test("displaystringwait reads int2Parameter alone, never the sender's GetWait (Actions.cpp:1770–1781)", () => {
	// The first call computes the deadline from the *target*'s wait and stores it in int2.
	const sender = mkActor();
	const r = rt({ time: 500 });
	const a = act({ int0Parameter: 9, int1Parameter: 0, int2Parameter: 0 });
	handlers.displaystringwait(sender, a, r);
	assert.equal(a.int2Parameter, 500 + r.timeStruct.round_size);
	assert.equal(a.int1Parameter, 0, "int1Parameter is not this action's storage");
	// A sender whose own wait is much longer than the deadline must not stretch it: upstream
	// reads only int2Parameter on the second tick.
	sender.setWait(9999);
	r.matching.game.gameTime = a.int2Parameter;
	handlers.displaystringwait(sender, a, r);
	assert.equal(sender.released, 1, "the stored deadline releases the action");
});

// --- orientation ---

test("face: sets orientation, waits 1, releases; -1 is random", () => {
	const sender = mkActor();
	handlers.face(sender, act({ int0Parameter: 5 }), rt());
	assert.equal(sender.getOrientation(), 5);
	assert.equal(sender.getWait(), 1);
	assert.equal(sender.released, 1);
	// -1 -> random orientation in [0, MAX_ORIENT)
	const s2 = mkActor();
	handlers.face(s2, act({ int0Parameter: -1 }), rt());
	assert.ok(s2.getOrientation() >= 0 && s2.getOrientation() < 16);
	// non-actor sender just releases
	const area = {
		Type: ST_AREA,
		releaseCurrentAction() {
			this.released = (this.released ?? 0) + 1;
		},
	};
	handlers.face(area, act(), rt());
	assert.equal(area.released, 1);
});

test("faceobject: orients toward the target; releases on missing actor/target", () => {
	const sender = mkActor();
	sender.setPos(new Point(0, 0));
	const target = mkActor();
	target.setPos(new Point(10, 0));
	handlers.faceobject(sender, act(), rt({ target }));
	assert.equal(sender.getWait(), 1);
	assert.equal(sender.released, 1);
	assert.ok(Number.isInteger(sender.getOrientation()));
	// missing target -> release, no orientation change
	const s2 = mkActor();
	handlers.faceobject(s2, act(), rt({ target: null }));
	assert.equal(s2.released, 1);
});

test("forcefacing: orients the target, releases only on failure", () => {
	const sender = mkActor();
	const target = mkActor();
	handlers.forcefacing(sender, act({ int0Parameter: 9 }), rt({ target }));
	assert.equal(target.getOrientation(), 9);
	assert.equal(sender.released, 0, "no release on success");
	// missing target -> release
	const s2 = mkActor();
	handlers.forcefacing(s2, act(), rt({ target: null }));
	assert.equal(s2.released, 1);
});

// --- variable arithmetic ---

test("incrementglobal adds int0 to the variable", () => {
	const vars = mockVars();
	vars._store.set("Counter", 10);
	const sender = mkActor();
	handlers.incrementglobal(
		sender,
		act({ string0Parameter: "Counter", int0Parameter: 5 }),
		rt({ vars }),
	);
	assert.equal(vars._store.get("Counter"), 15);
	// unset variable reads 0
	handlers.incrementglobal(
		sender,
		act({ string0Parameter: "Fresh", int0Parameter: 3 }),
		rt({ vars }),
	);
	assert.equal(vars._store.get("Fresh"), 3);
});

test("globalsubglobal subtracts string1 from string0 (unsigned wrap)", () => {
	const vars = mockVars();
	vars._store.set("A", 10);
	vars._store.set("B", 3);
	const sender = mkActor();
	handlers.globalsubglobal(
		sender,
		act({ string0Parameter: "A", string1Parameter: "B" }),
		rt({ vars }),
	);
	assert.equal(vars._store.get("A"), 7);
	// negative result wraps to unsigned (SetVariable stores ieDword)
	vars._store.set("A", 2);
	vars._store.set("B", 5);
	handlers.globalsubglobal(
		sender,
		act({ string0Parameter: "A", string1Parameter: "B" }),
		rt({ vars }),
	);
	assert.equal(vars._store.get("A"), (2 - 5) >>> 0);
});

// --- SetVisualRange / PlaySound ---

test("setvisualrange: sets the stat, 0 resets to voodoo, explore for non-evil", () => {
	const sender = mkActor({ [IE.IE_EA]: 2 });
	handlers.setvisualrange(sender, act({ int0Parameter: 20 }), rt());
	assert.equal(sender.getBase(IE.IE_VISUALRANGE), 20);
	assert.equal(sender.getBase(IE.IE_EXPLORE), 1, "non-evil explores");
	// 0 -> voodoo default 28
	handlers.setvisualrange(sender, act({ int0Parameter: 0 }), rt());
	assert.equal(sender.getBase(IE.IE_VISUALRANGE), 28);
	// evil actors do not get explore set
	const evil = mkActor({ [IE.IE_EA]: 255, [IE.IE_EXPLORE]: 0 });
	handlers.setvisualrange(evil, act({ int0Parameter: 15 }), rt());
	assert.equal(evil.getBase(IE.IE_VISUALRANGE), 15);
	assert.equal(evil.getBase(IE.IE_EXPLORE), 0, "evil keeps explore");
	// non-actor sender is a no-op
	handlers.setvisualrange({ Type: ST_AREA }, act({ int0Parameter: 5 }), rt());
});

test("playsound takes the speech limb for int0, else a spatial Char0 sound (Actions.cpp:1933–1943)", () => {
	const sender = mkActor();
	const r = rt();
	// int0 → PlaySpeech with ConfigPresetByChannel(SFXChannel::Char0, Sender->Pos)
	handlers.playsound(sender, act({ string0Parameter: "HELLO", int0Parameter: 1 }), r);
	assert.equal(r._sounds.length, 1);
	assert.equal(r._sounds[0][0], "speech");
	assert.equal(r._sounds[0][1], "HELLO");
	assert.equal(r._sounds[0][2].channel, 7, "SFXChannel::Char0 (:1938)");
	// int0 == 0 → Play(ref, AudioPreset::Spatial, SFXChannel::Char0, Sender->Pos) (:1941)
	handlers.playsound(sender, act({ string0Parameter: "AMB", int0Parameter: 0 }), r);
	assert.deepEqual(r._sounds[1].slice(0, 4), ["at", "AMB", 3, 7]);
	assert.equal(r._sounds[1][4], sender.Pos, "the sender's position, not the point overload");
});

// --- integration through the runtime dispatch ---

test("integration: a registered action executes through ScriptRuntime", () => {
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
		trigger: "IDS\n0x23 True()",
		action: "IDS\n100 DisplayString(O:Object*,I:StrRef*)\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	});
	const calls = [];
	runtime.displayString = (t, s, f) => calls.push([t, s, f]);
	const sender = mkActor();
	runtime.matching.getScriptableFromObject = () => sender;
	runtime.executeAction(sender, {
		actionID: 100,
		objects: [null, null, null],
		int0Parameter: 55,
		flags: 0,
	});
	assert.deepEqual(calls, [[sender, 55, DSF.CONSOLE]], "DisplayString dispatched to the handler");
});

// ── stat-change action batch (round 571) ────────────────────────────────────

test("ChangeEnemyAlly/General/Race/Class/Specifics/Gender/Alignment/Faction/Team (Actions.cpp:211–540)", () => {
	const a = mkActor({});
	const r = rt({});
	const cases = [
		["changeenemyally", IE.IE_EA, 128],
		["changeallegiance", IE.IE_EA, 200],
		["changegeneral", IE.IE_GENERAL, 3],
		["changerace", IE.IE_RACE, 5],
		["changeclass", IE.IE_CLASS, 2],
		["changespecifics", IE.IE_SPECIFIC, 7],
		["changegender", IE.IE_SEX, 2],
		["changealignment", IE.IE_ALIGNMENT, 0x11],
		["setfaction", IE.IE_FACTION, 9],
		["changefaction", IE.IE_FACTION, 10],
		["setteam", IE.IE_TEAM, 4],
		["changeteam", IE.IE_TEAM, 5],
		["sethp", IE.IE_HITPOINTS, 30],
	];
	for (const [name, stat, value] of cases) {
		handlers[name](a, act({ int0Parameter: value }), r);
		assert.equal(a.getStat(stat), value, name);
	}
	// object target via objects[1]
	const target = mkActor({});
	const ro = rt({ target });
	handlers.changeenemyally(a, act({ int0Parameter: 99, objects: [null, {}, null] }), ro);
	assert.equal(target.getStat(IE.IE_EA), 99, "resolves object");
	assert.equal(a.getStat(IE.IE_EA), 200, "sender unchanged");
});

test("SetTeamBit (Actions.cpp:517) / ChangeStat (Actions.cpp:371) / ChangeStatGlobal (Actions.cpp:393)", () => {
	const a = mkActor({ [IE.IE_TEAM]: 0b0010 });
	const r = rt({});
	// set bit 0b0100
	handlers.setteambit(a, act({ int0Parameter: 0b0100, int1Parameter: 1 }), r);
	assert.equal(a.getStat(IE.IE_TEAM), 0b0110);
	// clear bit 0b0010
	handlers.setteambit(a, act({ int0Parameter: 0b0010, int1Parameter: 0 }), r);
	assert.equal(a.getStat(IE.IE_TEAM), 0b0100);
	// ChangeStat absolute
	handlers.changestat(a, act({ int0Parameter: IE.IE_STR, int1Parameter: 18, int2Parameter: 0 }), r);
	assert.equal(a.getBase(IE.IE_STR), 18);
	// ChangeStat additive (int2=1)
	handlers.changestat(a, act({ int0Parameter: IE.IE_STR, int1Parameter: 2, int2Parameter: 1 }), r);
	assert.equal(a.getBase(IE.IE_STR), 20);
	// ChangeStatGlobal from a variable
	const vars = mockVars();
	vars.setVariable(null, "STRVAR", 15);
	const rv = rt({ vars });
	handlers.changestatglobal(
		a,
		act({ int0Parameter: IE.IE_STR, string0Parameter: "STRVAR", int1Parameter: 0 }),
		rv,
	);
	assert.equal(a.getBase(IE.IE_STR), 15);
});

test("SetHPPercent (Actions.cpp:466) / AddHP (Actions.cpp:485)", () => {
	const a = mkActor({ [IE.IE_MAXHITPOINTS]: 40 });
	a.setBase(IE.IE_HITPOINTS, 10);
	const r = rt({});
	// SetHPPercent int1=0 → absolute maxhp*int0/100 = 40*50/100 = 20
	handlers.sethppercent(a, act({ int0Parameter: 50, int1Parameter: 0 }), r);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 20);
	// AddHP additive +5
	handlers.addhp(a, act({ int0Parameter: 5 }), r);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 25);
});
