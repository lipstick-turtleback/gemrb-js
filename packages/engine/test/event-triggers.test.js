// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the event-trigger batch + Scriptable.matchTriggerWithObject. These are
// the MatchTrigger / MatchTriggerWithObject predicates authored scripts use to
// react to game events (death, clicks, enters, attacks, ...).

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import {
	Actor,
	AreaMap,
	DOOR_OPEN,
	DOOR_SECRET,
	Door,
	GFFlags,
	IE,
	initializeIEScript,
	Matching,
	Table,
	TileMap,
	TRIGGER,
} from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}) {
	const a = new Actor({});
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

// A sender wired to a real Matching, with an area that resolves the target by ID.
function scene(target) {
	const sender = mkActor();
	sender.area = { getActorByGlobalID: (id) => (id === target?.getGlobalID() ? target : null) };
	sender.services.scriptRuntime = { matching: new Matching({ game: {} }) };
	return sender;
}
const trig = (o = {}) => ({ int0Parameter: 0, objectParameter: null, flags: 0, ...o });
const addTrig = (sender, id, param1 = 0, param2 = 0) =>
	sender.triggers.push({ triggerID: id, param1, param2, flags: 0 });

// --- matchTriggerWithObject ---

test("matchTriggerWithObject matches by triggerID + actor existence", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.entered, target.getGlobalID());
	assert.equal(sender.matchTriggerWithObject(TRIGGER.entered, null), true);
	assert.equal(sender.matchTriggerWithObject(TRIGGER.clicked, null), false, "wrong id");
	// param1 pointing at a missing actor -> no match
	const s2 = scene(target);
	addTrig(s2, TRIGGER.entered, 999999);
	assert.equal(s2.matchTriggerWithObject(TRIGGER.entered, null), false);
});

test("matchTriggerWithObject filters on param2 when param given", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.hitby, target.getGlobalID(), 5);
	assert.equal(sender.matchTriggerWithObject(TRIGGER.hitby, null, 5), true);
	assert.equal(sender.matchTriggerWithObject(TRIGGER.hitby, null, 6), false, "param2 mismatch");
	assert.equal(sender.matchTriggerWithObject(TRIGGER.hitby, null, 0), true, "param 0 wildcard");
});

// --- plain event triggers ---

test("die/wasindialog/tookdamage use MatchTrigger", () => {
	const sender = scene(mkActor());
	addTrig(sender, TRIGGER.die);
	assert.equal(handlers.die(sender, trig()), 1);
	assert.equal(handlers.wasindialog(sender, trig()), 0);
	addTrig(sender, TRIGGER.wasindialog);
	assert.equal(handlers.wasindialog(sender, trig()), 1);
	addTrig(sender, TRIGGER.tookdamage);
	assert.equal(handlers.tookdamage(sender, trig()), 1);
});

// --- object event triggers ---

test("entered/clicked/died/killed use MatchTriggerWithObject", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.entered, target.getGlobalID());
	addTrig(sender, TRIGGER.died, target.getGlobalID());
	assert.equal(handlers.entered(sender, trig()), 1);
	assert.equal(handlers.died(sender, trig()), 1);
	assert.equal(handlers.clicked(sender, trig()), 0);
	assert.equal(handlers.killed(sender, trig()), 0);
	addTrig(sender, TRIGGER.killed, target.getGlobalID());
	assert.equal(handlers.killed(sender, trig()), 1);
});

test("opened also fires on disarmfailed", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.disarmfailed, target.getGlobalID());
	assert.equal(handlers.opened(sender, trig()), 1, "disarmfailed counts as opened");
	const s2 = scene(target);
	addTrig(s2, TRIGGER.opened, target.getGlobalID());
	assert.equal(handlers.opened(s2, trig()), 1);
	assert.equal(handlers.closed(s2, trig()), 0);
});

test("hitby/heard/detected pass int0 as the param2 filter", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.hitby, target.getGlobalID(), 7);
	assert.equal(handlers.hitby(sender, trig({ int0Parameter: 7 })), 1);
	assert.equal(handlers.hitby(sender, trig({ int0Parameter: 8 })), 0);
	addTrig(sender, TRIGGER.heard, target.getGlobalID(), 0);
	assert.equal(handlers.heard(sender, trig({ int0Parameter: 0 })), 1);
});

test("attackedby marks the attacker as LastMarked", () => {
	const attacker = mkActor();
	const sender = scene(attacker);
	addTrig(sender, TRIGGER.attackedby, attacker.getGlobalID());
	const runtime = { matching: { getScriptableFromObject: () => attacker } };
	assert.equal(handlers.attackedby(sender, trig(), runtime), 1);
	assert.equal(sender.objects.LastMarked, attacker.getGlobalID());
	// no match -> no mark
	const s2 = scene(attacker);
	const r2 = { matching: { getScriptableFromObject: () => attacker } };
	assert.equal(handlers.attackedby(s2, trig(), r2), 0);
	assert.equal(s2.objects.LastMarked, 0);
});

test("joins/leaves/receivedorder object events", () => {
	const target = mkActor();
	const sender = scene(target);
	addTrig(sender, TRIGGER.joins, target.getGlobalID());
	addTrig(sender, TRIGGER.leaves, target.getGlobalID());
	assert.equal(handlers.joins(sender, trig()), 1);
	assert.equal(handlers.leaves(sender, trig()), 1);
	assert.equal(handlers.receivedorder(sender, trig()), 0);
});

// --- integration ---

function initEventRuntime(triggers) {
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
		trigger: `IDS\n${triggers}`,
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	return initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	}).runtime;
}

test("integration: Died evaluates through ScriptRuntime", () => {
	const runtime = initEventRuntime("0x4A Died(O:Object*)\n0x23 True()");
	const target = mkActor();
	const sender = mkActor();
	sender.area = { getActorByGlobalID: (id) => (id === target.getGlobalID() ? target : null) };
	sender.services.scriptRuntime = runtime;
	addTrig(sender, TRIGGER.died, target.getGlobalID());
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x4a, objectParameter: null, flags: 0 }, sender),
		1,
	);
});

test("AssaltedBy shares the attack event filter and marks the attacker", () => {
	const runtime = initEventRuntime("0x2 AssaltedBy(O:Object*,I:Style*)");
	const attacker = mkActor();
	attacker.setScriptName("attacker");
	const sender = mkActor();
	const area = new AreaMap("attack-test");
	area.addActor(attacker, true);
	area.addActor(sender, true);
	sender.services.scriptRuntime = runtime;
	addTrig(sender, TRIGGER.attackedby, attacker.getGlobalID(), 5);
	assert.equal(runtime.evaluateString(sender, 'AssaltedBy("attacker",4)'), 0);
	assert.equal(sender.objects.LastMarked, 0);
	assert.equal(runtime.evaluateString(sender, 'AssaltedBy("attacker",5)'), 1);
	assert.equal(sender.objects.LastMarked, attacker.getGlobalID());
});

test("Help and HelpEX mark the resolved target after a real help shout", () => {
	const runtime = initEventRuntime("0x3 Help(O:Object*)\n0x4 HelpEX(O:Object*,I:HelpType*)");
	const area = new AreaMap("help-test");
	const requester = mkActor({ [IE.IE_RACE]: 2, [IE.IE_CLASS]: 1 });
	requester.setScriptName("requester");
	const listener = mkActor({ [IE.IE_RACE]: 2, [IE.IE_CLASS]: 2 });
	listener.setScriptName("listener");
	const sender = mkActor();
	sender.services.scriptRuntime = runtime;
	for (const actor of [requester, listener, sender]) area.addActor(actor, true);
	const evaluate = (text) => runtime.evaluateString(sender, text);
	assert.equal(evaluate('HelpEX("listener",3)'), 0);
	area.shout(requester, 0, true);
	assert.equal(evaluate('Help("requester")'), 1);
	assert.equal(sender.objects.LastMarked, requester.getGlobalID());
	assert.equal(evaluate('HelpEX("listener",0)'), 0);
	assert.equal(evaluate('HelpEX("listener",4)'), 0);
	assert.equal(sender.objects.LastMarked, requester.getGlobalID());
	assert.equal(evaluate('HelpEX("listener",3)'), 1);
	assert.equal(sender.objects.LastMarked, listener.getGlobalID());
	listener.Modified[IE.IE_CLASS] = requester.Modified[IE.IE_CLASS];
	assert.equal(evaluate('HelpEX("listener",4)'), 1, "the active classes now match");
});

test("TargetUnreachable checks only the sender's event ID", () => {
	const runtime = initEventRuntime("0x26 TargetUnreachable()");
	const sender = mkActor();
	addTrig(sender, TRIGGER.unusable, 10);
	const trigger = { triggerID: 0x26, int0Parameter: 7 };
	assert.equal(runtime.evaluateTrigger(trigger, sender), 0);
	addTrig(sender, TRIGGER.targetunreachable, 10);
	assert.equal(runtime.evaluateTrigger(trigger, sender), 1);
});

test("TriggerClick aliases Clicked and FailedToOpen aliases OpenFailed", () => {
	const runtime = initEventRuntime(`0x70 Clicked(O:Object*)
0x79 TriggerClick(O:Object*)
0xAF OpenFailed(O:Object*)
0xAF FailedToOpen(O:Object*)
0xB0 FailedToOpen(O:Object*)`);
	const actor = mkActor();
	actor.setScriptName("visitor");
	const sender = scene(actor);
	sender.services.scriptRuntime = runtime;
	const evaluate = (triggerID, objectName = "visitor") =>
		runtime.evaluateTrigger(trig({ triggerID, objectParameter: { objectName } }), sender);

	addTrig(sender, TRIGGER.triggerclick, actor.getGlobalID());
	assert.equal(evaluate(0x79), 0, "the PST opcode reads the Clicked event");
	addTrig(sender, TRIGGER.clicked, actor.getGlobalID());
	assert.equal(evaluate(0x70), 1);
	assert.equal(evaluate(0x79), 1);
	assert.equal(evaluate(0x79, "other"), 0);
	assert.equal(evaluate(0xaf), 0);
	addTrig(sender, TRIGGER.failedtoopen, actor.getGlobalID());
	assert.equal(evaluate(0xaf), 1);
	assert.equal(evaluate(0xb0), 1);
	assert.equal(evaluate(0xb0, "other"), 0);
	assert.equal(runtime.triggers[0xaf], runtime.triggers[0xb0]);
});

test("TrapTriggered matches the actor recorded by the trap producer", () => {
	const runtime = initEventRuntime("0x87 TrapTriggered(O:Object*)");
	const actor = mkActor();
	actor.setScriptName("visitor");
	const area = new AreaMap("trap-test");
	area.addActor(actor, true);
	const door = new Door({ scriptRuntime: runtime });
	door.setMap(area);
	door.Trapped = 1;
	door.EnterWav = "trap";
	const evaluate = (objectName) =>
		runtime.evaluateTrigger(trig({ triggerID: 0x87, objectParameter: { objectName } }), door);
	assert.equal(evaluate("visitor"), 0);
	assert.equal(door.triggerTrap(0, actor.getGlobalID()), true);
	assert.equal(evaluate("visitor"), 1);
	assert.equal(evaluate("other"), 0);
});

test("TurnedBy matches the cleric recorded by Actor.turn", () => {
	const runtime = initEventRuntime("0x8 TurnedBy(O:Object*)");
	const cleric = mkActor();
	cleric.setScriptName("priest");
	const undead = new Actor({ scriptRuntime: runtime });
	undead.Modified[IE.IE_GENERAL] = IE.GEN_UNDEAD;
	undead.Modified[IE.IE_LEVEL] = 12;
	// Turn needs CanSee (Actor.cpp:5399): same area, in range, and line of sight
	const area = new AreaMap("turn-test", null, { isVisibleLOS: () => true });
	area.addActor(cleric, true);
	area.addActor(undead, true);
	const evaluate = (sender, objectName) =>
		runtime.evaluateTrigger(trig({ triggerID: 8, objectParameter: { objectName } }), sender);
	assert.equal(evaluate(undead, "priest"), 0);
	undead.turn(cleric, 1);
	assert.equal(evaluate(undead, "priest"), 1);
	assert.equal(evaluate(undead, "other"), 0);

	// an evil cleric (GameScript::ID_Alignment(cleric, AL_EVIL), Actor.cpp:5404)
	cleric.BaseStats[IE.IE_ALIGNMENT] = IE.AL_LAWFUL_EVIL;
	cleric.Modified[IE.IE_ALIGNMENT] = IE.AL_LAWFUL_EVIL;
	const paladin = new Actor({ scriptRuntime: runtime, getPaladinLevel: () => 12 });
	area.addActor(paladin, true);
	paladin.turn(cleric, 1);
	assert.equal(evaluate(paladin, "priest"), 1, "evil turning also records the event on a paladin");
});

test("spell event triggers filter on their own event IDs, caster and numeric spell ID", () => {
	const runtime = initEventRuntime(`0x91 SpellCast(O:Object*,I:Spell*)
0xA6 SpellCastPriest(O:Object*,I:Spell*)
0xA7 SpellCastInnate(O:Object*,I:Spell*)
0xA1 SpellCastOnMe(O:Object*,I:Spell*)`);
	const caster = mkActor();
	caster.setScriptName("caster");
	const sender = scene(caster);
	sender.services.scriptRuntime = runtime;
	const ids = [
		TRIGGER.spellcast,
		TRIGGER.spellcastpriest,
		TRIGGER.spellcastinnate,
		TRIGGER.spellcastonme,
	];
	const evaluate = (triggerID, int0Parameter, objectName = "caster") =>
		runtime.evaluateTrigger(
			trig({ triggerID, int0Parameter, objectParameter: { objectName } }),
			sender,
		);

	for (const id of ids) {
		sender.clearTriggers();
		addTrig(sender, id, caster.getGlobalID(), 2112);
		for (const other of ids) assert.equal(evaluate(other, 2112), Number(id === other));
		assert.equal(evaluate(id, 0), 1, "zero is a wildcard");
		assert.equal(evaluate(id, 2113), 0);
		assert.equal(evaluate(id, 2112, "other"), 0);
	}
	addTrig(sender, TRIGGER.spellcastonme, caster.getGlobalID(), 0xffffffff);
	assert.equal(
		evaluate(TRIGGER.spellcastonme, -1),
		1,
		"BCS signed -1 matches the unsigned sentinel",
	);
});

test("secret door detection queues the variant event and tests the resolved door's open state", () => {
	const runtime = initEventRuntime(
		"0x100 SecretDoorDetected(O:Object*,I:Open*)\n0x54 Detected(O:Object*,I:Type*)",
	);
	const actor = mkActor();
	actor.setScriptName("spotter");
	const tileMap = new TileMap();
	const area = new AreaMap("secret-test", tileMap);
	area.addActor(actor, true);
	const makeDoor = (name, enhanced) => {
		const door = new Door({
			scriptRuntime: runtime,
			hasFeature: (flag) => enhanced && flag === GFFlags.HAS_EE_EFFECTS,
		});
		tileMap.addDoor(door);
		door.setMap(area);
		door.setScriptName(name);
		door.Flags = DOOR_SECRET;
		return door;
	};
	const secret = makeDoor("secret", true);
	makeDoor("other", true);
	const evaluate = (int0Parameter, objectName = "secret") =>
		runtime.evaluateTrigger(
			trig({ triggerID: 0x100, int0Parameter, objectParameter: { objectName } }),
			secret,
		);
	assert.equal(evaluate(0), 0);
	secret.tryDetectSecret(1, actor.getGlobalID());
	assert.equal(evaluate(0), 1);
	assert.equal(evaluate(1), 0);
	assert.equal(evaluate(0, "other"), 0, "the event belongs to a different door");
	assert.equal(evaluate(0, "spotter"), 0, "the resolved object must be a door");
	secret.Flags |= DOOR_OPEN;
	assert.equal(evaluate(0), 0);
	assert.equal(evaluate(1), 1);
	assert.equal(evaluate(2), 0, "comparison uses the exact integer state");

	const classic = makeDoor("classic", false);
	classic.tryDetectSecret(1, actor.getGlobalID());
	assert.equal(
		runtime.evaluateTrigger(
			trig({ triggerID: 0x54, objectParameter: { objectName: "spotter" } }),
			classic,
		),
		1,
	);
	assert.equal(classic.matchTrigger(TRIGGER.secreddoordetected), false);
});

test("Turn needs the cleric to see the undead (CanSee, Actor.cpp:5398–5401)", () => {
	const runtime = initEventRuntime("0x8 TurnedBy(O:Object*)");
	const cleric = mkActor();
	cleric.setScriptName("priest");
	const undead = new Actor({ scriptRuntime: runtime });
	undead.Modified[IE.IE_GENERAL] = IE.GEN_UNDEAD;
	const area = new AreaMap("turn-blind", null, { isVisibleLOS: () => false });
	area.addActor(cleric, true);
	area.addActor(undead, true);
	undead.turn(cleric, 20);
	const evaluate = (objectName) =>
		runtime.evaluateTrigger(trig({ triggerID: 8, objectParameter: { objectName } }), undead);
	assert.equal(evaluate("priest"), 0, "no line of sight → no turning, no TurnedBy");
});
