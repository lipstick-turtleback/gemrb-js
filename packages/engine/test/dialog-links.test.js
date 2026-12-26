// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { dialogTriggerLinks } from "../src/core/GameScript/DialogLinks.js";
import { TF_PRECOMPILED } from "../src/core/GameScript/ScriptFlags.js";
import { DF_IN_DIALOG, DF_UNBREAKABLE } from "../src/core/GUI/GameControlDefs.js";
import {
	Actor,
	AreaMap,
	Dialog,
	DialogHandler,
	GFFlags,
	IE,
	IF,
	initializeIEScript,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	setBits,
	Table,
} from "../src/index.js";

// A stub area must point to itself like GemRB's real Map (Map.cpp:201);
// SetMap guards on GetCurrentArea (Scriptable.cpp:102–106).
const stubMap = (o = {}) => {
	o.getCurrentArea = () => o;
	return o;
};

function scene(features = [], map = null) {
	const pc = new Actor({ InParty: 1 });
	const npc = new Actor();
	pc.setScriptName("pc");
	npc.setScriptName("npc");
	npc.setDialog("intro");
	const actors = [pc, npc];
	const area = map ?? {
		getActor: (name) => actors.find((actor) => actor.getScriptName() === name),
		getActorByGlobalID: (id) => actors.find((actor) => actor.globalID === id),
		getScriptableByGlobalID: (id) => actors.find((actor) => actor.globalID === id),
		getCurrentArea: () => area,
	};
	for (const actor of actors) {
		if (map) {
			actor.activate();
			map.addActor(actor, true);
		} else {
			actor.setMap(area);
		}
	}
	const game = {
		getCurrentArea: () => area,
		getPC: () => pc,
		getPartySize: () => 1,
		inParty: (actor) => (actor === pc ? 0 : -1),
		findPC: () => null,
		findNPC: () => null,
		setControlStatus: () => {},
	};
	let flags = 0;
	const control = {
		getDialogueFlags: () => flags,
		setDialogueFlags: (value, op) => {
			flags = setBits(flags, value, op);
		},
		viewport: () => new Region(),
		moveViewportTo: () => {},
		shouldRun: () => true,
	};
	const moves = [];
	const tables = {
		action: parseIds(`IDS
10 Dialogue(O:Target*)
11 StartDialogue(S:Ref*,O:Target*)
12 StartDialogueOverride(S:Ref*,O:Target*)
13 DialogueForceInterrupt(O:Target*)
14 Interact(O:Target*)
15 PlayerDialogue(O:Target*)
16 DialogueInterrupt(I:Enabled*)
17 SetNumTimesTalkedTo(I:Count*)
18 NIDSpecial1()
19 NoAction()
20 NIDSpecial10()
21 NIDSpecial11()
22 NIDSpecial12()`),
		trigger: parseIds(`IDS
0x400a NumTimesTalkedTo(I:Count*,O:Target*)
0x400b NumberOfTimesTalkedTo(I:Count*,O:Target*)
0x400c NearbyDialog(S:Dialog*)
0x400d NearbyDialogue(S:Dialog*)
0x400e IfValidForPartyDialog(O:Target*)
0x400f IfValidForPartyDialogue(O:Target*)
0x4010 IsValidForPartyDialog(O:Target*)
0x4011 IsValidForPartyDialogue(O:Target*)
0x4012 NullDialog(O:Target*)
0x4013 NullDialogue(O:Target*)
0x4014 InteractingWith(O:Target*)
0x4015 LastPersonTalkedTo(O:Target*)
0x4016 CharName(S:Name*,O:Target*)
0x4017 InView(O:Target*,I:Range*)`),
		object: parseIds("IDS"),
		instant: parseIds("IDS"),
	};
	const { runtime, textCompiler } = initializeIEScript({
		game,
		loadSymbol: (name) => tables[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
		hasFeature: (flag) => features.includes(flag),
	});
	const events = [];
	const refs = [];
	const handler = new DialogHandler({
		game,
		gameControl: control,
		runtime,
		loadTable: () => new Table("2DA V1.0\n0\nFILE 25FILE\nNPC banter tobbantr"),
		loadDialog: (ref) => {
			refs.push(ref);
			return ref
				? new Dialog(
						ref,
						0,
						[0],
						[{ StrRef: 4, condition: { triggers: [] }, transitionsCount: 0, transitions: [] }],
					)
				: null;
		},
		emit: (event) => events.push(event),
	});
	runtime.dialogHandler = handler;
	runtime.gameControl = control; // core->GetGameControl(), as boot.js wires it
	// MoveNearerTo (GSUtils.cpp:1606–1682) drives the actor's own WalkTo/UseExit.
	for (const actor of [pc, npc]) {
		actor.walkTo = (point, walkFlags, range) => moves.push([actor, point, walkFlags, range]);
		actor.useExit = (id) => moves.push(id);
	}
	const run = (sender, text) => {
		sender.releaseCurrentAction();
		const action = runtime.generateAction(text);
		assert.ok(action, text);
		sender.addAction(action, runtime);
		sender.processActions(runtime);
	};
	return { pc, npc, area, game, control, handler, runtime, textCompiler, moves, events, refs, run };
}

test("NIDSpecial10/11/12 share the canonical NoAction handler (GameScript.cpp:835–837)", () => {
	const { npc, runtime, run, refs } = scene();
	const noAction = runtime.actions[19];
	assert.equal(typeof noAction, "function");
	assert.equal(runtime.actions[20], noAction);
	assert.equal(runtime.actions[21], noAction);
	assert.equal(runtime.actions[22], noAction);
	for (const id of [19, 20, 21, 22]) assert.equal(runtime.actionFlags[id], 0);
	for (const name of ["NoAction", "NIDSpecial10", "NIDSpecial11", "NIDSpecial12"]) {
		run(npc, `${name}()`);
		assert.equal(npc.getCurrentAction(), null);
	}
	assert.deepEqual(refs, []);
});

test("registered Dialogue swaps the protagonist, faces the participants and increments talk count on initial choice", () => {
	const { pc, npc, handler, runtime, run, events } = scene();
	npc.setPos(new Point(10, 0));
	run(npc, 'Dialogue("pc")');
	assert.equal(handler.getSpeaker(), pc);
	assert.equal(handler.getTarget(), npc);
	assert.equal(handler.dictionary.get("DialogChoose"), -1);
	assert.ok(runtime.inDialog());
	assert.equal(npc.TalkCount, 0);
	assert.equal(events.find((event) => event.type === "verbal").kind, "initialMeet");
	assert.ok(handler.dialogChoose());
	assert.equal(runtime.evaluateString(npc, 'NumTimesTalkedTo(1,"npc")'), 1);
	assert.equal(runtime.evaluateString(pc, 'NumberOfTimesTalkedTo(1,"npc")'), 1);
	run(npc, "SetNumTimesTalkedTo(-1)");
	assert.equal(runtime.evaluateString(npc, 'NumTimesTalkedTo(-1,"npc")'), 1);
});

test("dialog participation and LastTalker triggers follow the active conversation", () => {
	const { pc, npc, area, runtime, handler } = scene([], new AreaMap("dialog-test"));
	const other = new Actor();
	other.setScriptName("other");
	area.addActor(other, true);
	const evaluate = (text) => runtime.evaluateString(npc, text);
	for (const name of ["NullDialog", "NullDialogue"]) {
		assert.equal(evaluate(`${name}("pc")`), 1);
		assert.equal(evaluate(`${name}("missing")`), 0);
	}
	assert.equal(evaluate('InteractingWith("pc")'), 0);
	assert.equal(evaluate('LastPersonTalkedTo("pc")'), 0);
	assert.ok(handler.initDialog(pc, npc, "intro"));
	for (const name of ["NullDialog", "NullDialogue"]) {
		assert.equal(evaluate(`${name}("pc")`), 0);
		assert.equal(evaluate(`${name}("other")`), 1);
	}
	assert.equal(evaluate('InteractingWith("pc")'), 1);
	assert.equal(evaluate('InteractingWith("other")'), 0);
	assert.equal(evaluate('LastPersonTalkedTo("pc")'), 1);
	assert.equal(evaluate('LastPersonTalkedTo("other")'), 0);
	handler.endDialog();
	assert.equal(evaluate('InteractingWith("pc")'), 0);
	assert.equal(evaluate('NullDialog("pc")'), 1);
	assert.equal(evaluate('LastPersonTalkedTo("pc")'), 1);
});

test("party-dialog aliases require a visible party member with a usable dialog", () => {
	let clearLOS = true;
	const map = new AreaMap("eligible-test", null, { isVisibleLOS: () => clearLOS });
	const { pc, npc, runtime, handler } = scene([], map);
	pc.InParty = 1;
	pc.setDialog("pcintro");
	pc.setPos(new Point(3000, 0));
	const names = [
		"IfValidForPartyDialog",
		"IfValidForPartyDialogue",
		"IsValidForPartyDialog",
		"IsValidForPartyDialogue",
	];
	const evaluate = (name, object = "pc", sender = npc) =>
		runtime.evaluateString(sender, `${name}("${object}")`);
	for (const name of names) {
		assert.equal(evaluate(name), 1, "eligibility checks LOS without a range limit");
		assert.equal(evaluate(name, "npc"), 0, "the target must be in the party roster");
		assert.equal(evaluate(name, "missing", pc), 1, "unresolved objects fall back to the sender");
	}
	clearLOS = false;
	assert.equal(evaluate(names[0]), 0);
	clearLOS = true;
	pc.InternalFlags |= IF.NOINT;
	pc.CurrentAction = {};
	assert.equal(evaluate(names[0]), 0);
	pc.CurrentAction = null;
	assert.equal(evaluate(names[0]), 1);
	pc.Dialog = "";
	assert.equal(evaluate(names[0]), 0);
	pc.setDialog("pcintro");
	pc.Modified[IE.IE_EA] = IE.EA_EVILCUTOFF;
	assert.equal(evaluate(names[0]), 0, "GD_CHECK rejects hostile actors");
	pc.Modified[IE.IE_EA] = IE.EA_PC;
	assert.ok(handler.initDialog(pc, npc, "intro"));
	assert.equal(evaluate(names[0]), 0, "an active participant is ineligible");
});

test("NearbyDialog aliases and InView require their respective range and LOS checks", () => {
	let clearLOS = true;
	const map = new AreaMap("nearby-test", null, { isVisibleLOS: () => clearLOS });
	const { pc, npc, runtime } = scene([], map);
	pc.setBase(IE.IE_VISUALRANGE, 28);
	pc.setPos(new Point(0, 0));
	// Range/LOS measure in searchmap tiles (Triggers.cpp:1546–1572): 64 px = 4 tiles
	npc.setPos(new Point(64, 0));
	const evaluate = (text) => runtime.evaluateString(pc, text);
	for (const name of ["NearbyDialog", "NearbyDialogue"]) {
		assert.equal(evaluate(`${name}("INTRO")`), 1);
		assert.equal(evaluate(`${name}("missing")`), 0);
	}
	assert.equal(evaluate('InView("npc",12)'), 1);
	assert.equal(evaluate('InView("npc",2)'), 0);
	clearLOS = false;
	assert.equal(evaluate('InView("npc",12)'), 0);
	assert.equal(evaluate('NearbyDialog("intro")'), 0);
	clearLOS = true;
	npc.setPos(new Point(4000, 0));
	assert.equal(evaluate('NearbyDialogue("intro")'), 0);
	npc.setPos(new Point(64, 0));
	npc.appearance = 0;
	assert.equal(evaluate('NearbyDialog("intro")'), 0);
	npc.appearance = 0xffffff;
	npc.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(evaluate('NearbyDialog("intro")'), 0);
});

test("CharName compares the short display name and decodes original BCS bytes", () => {
	const { pc, npc, runtime } = scene([], new AreaMap("name-test"));
	npc.ShortName = "œil";
	assert.equal(
		runtime.evaluateString(pc, 'CharName("\x9cil","npc")'),
		1,
		"DLG script text retains bytes",
	);
	assert.equal(runtime.evaluateString(pc, 'CharName("npc","npc")'), 0);
	const record = runtime.generateTrigger('CharName("x","npc")');
	record.string0Parameter = "\x9cil";
	record.flags |= TF_PRECOMPILED;
	assert.equal(runtime.evaluateTrigger(record, pc), 1);
	npc.ShortName = "Œil";
	assert.equal(runtime.evaluateTrigger(record, pc), 0, "the display-name comparison is exact");
});

test("distance checks approach using the final-distance range and retry the blocking action", () => {
	const { pc, npc, handler, run, moves } = scene();
	pc.setPos(new Point(80, 0));
	npc.inMove = () => moves.length > 1;
	run(npc, 'Dialogue("pc")');
	assert.equal(handler.dlg, null);
	assert.equal(npc.getCurrentAction().actionID, 10);
	assert.deepEqual(moves, [0, [npc, pc.Pos, IF.NORETICLE | IF.RUNNING, 40]]);
});

test("off-map dialogue approach resolves the connecting exit", () => {
	const { pc, npc, area, run, moves } = scene();
	pc.setMap(stubMap({ getScriptRef: () => "ar0200" }));
	const exit = { Pos: new Point(60, 70), getGlobalID: () => 77 };
	area.getTileMap = () => ({ getTravelTo: (ref) => (ref === "ar0200" ? exit : null) });
	run(npc, 'Dialogue("pc")');
	assert.deepEqual(moves, [77, [npc, exit.Pos, IF.NORETICLE | IF.RUNNING, 40]]);
	assert.equal(npc.getCurrentAction(), null);
});

test("explicit start and override variants choose the reference and update the default selectively", () => {
	const { npc, handler, run, refs } = scene();
	run(npc, 'StartDialogue("Changed","pc")');
	assert.equal(npc.getDialog(), "changed");
	handler.endDialog();
	run(npc, 'StartDialogueOverride("Other","pc")');
	assert.deepEqual(refs, ["changed", "other"]);
	assert.equal(npc.getDialog(), "changed");
});

test("interrupting dialogue refuses unbreakable sessions and checks a queued noninterruptible target", () => {
	const { pc, npc, handler, control, runtime, events, run } = scene();
	run(npc, 'Dialogue("pc")');
	control.setDialogueFlags(DF_UNBREAKABLE, 1);
	run(npc, 'DialogueForceInterrupt("pc")');
	assert.ok(control.getDialogueFlags() & DF_IN_DIALOG);
	handler.endDialog();
	pc.noInterrupt();
	pc.addAction({ actionID: 19 });
	run(npc, 'DialogueForceInterrupt("pc")');
	assert.equal(handler.dlg, null);
	assert.equal(runtime.dialogTokens.get("TARGET"), pc.getName());
	assert.equal(events.findLast((event) => event.type === "feedback").entity, pc);
});

test("banter uses the expansion column and skips blocked interaction", () => {
	const { npc, game, run, handler, refs } = scene();
	game.expansion = 5;
	game.banterBlockTime = 1;
	run(npc, 'Interact("pc")');
	assert.equal(refs.length, 0);
	game.banterBlockTime = 0;
	run(npc, 'Interact("pc")');
	assert.deepEqual(refs, ["tobbantr"]);
	handler.dialogChoose();
	assert.equal(npc.InteractCount, 1);
});

test("player self-dialogue and direct targets use the same initialized runtime", () => {
	const { pc, npc, run, handler, refs, textCompiler, runtime } = scene();
	run(npc, 'PlayerDialogue("pc")');
	assert.equal(handler.getTarget(), pc);
	assert.equal(handler.getSpeaker(), pc);
	assert.deepEqual(refs, ["PLAYER1"]);
	handler.endDialog();
	pc.addAction(textCompiler.generateActionDirect("NIDSpecial1()", npc), runtime);
	pc.processActions(runtime);
	assert.equal(handler.getTarget(), npc);
	assert.equal(refs.at(-1), "intro");
});

test("inanimate dialogue uses the interaction point and waits for a moving actor", () => {
	const { pc, area, moves, handler, run } = scene();
	const trigger = new Scriptable(ScriptableType.ST_PROXIMITY);
	trigger.setMap(area);
	const lookup = area.getScriptableByGlobalID;
	area.getScriptableByGlobalID = (id) => (id === trigger.globalID ? trigger : lookup(id));
	trigger.setDialog("statue");
	trigger.getUsePoint = () => true;
	trigger.UsePoint = new Point(120, 10);
	pc.inMove = () => true;
	run(trigger, 'Dialogue("pc")');
	assert.equal(moves.length, 0);
	assert.ok(trigger.getCurrentAction());
	pc.inMove = () => false;
	run(trigger, 'Dialogue("pc")');
	assert.deepEqual(moves, [[pc, trigger.UsePoint, IF.NORETICLE | IF.RUNNING, 40]]);
	assert.equal(handler.getTarget(), trigger);
});

test("IWD2 dialogue clears ordinary party orders and preserves flagged spells", () => {
	const { pc, npc, handler, runtime, run } = scene([GFFlags.RULES_3ED]);
	runtime.actionFlags[30] = 16384; // AF_IWD2_OVERRIDE
	pc.addAction({ actionID: 29 }, runtime);
	pc.addAction({ actionID: 30 }, runtime);
	run(npc, 'Dialogue("pc")');
	assert.equal(handler.getTarget(), npc);
	assert.deepEqual(
		pc.actionQueue.map((action) => action.actionID),
		[30],
	);
});

test("checked dialogue references reject hostile or protected actors, and toggling talk suppresses speech", () => {
	const { pc, npc, handler, events, run, runtime, textCompiler } = scene();
	npc.setBase(IE.IE_EA, IE.EA_EVILCUTOFF);
	pc.addAction(textCompiler.generateActionDirect("NIDSpecial1()", npc), runtime);
	pc.processActions(runtime);
	assert.equal(handler.dlg, null);
	assert.equal(npc.getDialog(1), "");
	npc.setBase(IE.IE_EA, 0);
	npc.CurrentAction = { actionID: 9 };
	npc.noInterrupt();
	const feedback = [];
	assert.equal(
		npc.getDialog(2, (name) => feedback.push(name)),
		"",
	);
	assert.deepEqual(feedback, [npc.getName()]);
	npc.releaseCurrentAction();
	npc.interrupt();
	const before = events.filter((event) => event.type === "verbal").length;
	run(npc, "DialogueInterrupt(0)");
	run(npc, 'Dialogue("pc")');
	assert.ok(handler.dlg);
	assert.equal(events.filter((event) => event.type === "verbal").length, before);
});

// --- CharName (Triggers.cpp:3225–3234) ---

const charNameHandlers = Object.fromEntries(dialogTriggerLinks.map(([name, fn]) => [name, fn]));

test("charname decodes the BCS bytes through the TLK encoding and compares the short name", () => {
	const actor = new Actor();
	actor.ShortName = "Imoen";
	const runtime = {
		matching: { getScriptableFromObject: () => actor },
		tlkEncoding: { widechar: false, encoding: "ISO-8859-1" },
	};
	const trig = (name) => ({ string0Parameter: name, objectParameter: null, int0Parameter: 0 });
	const handler = charNameHandlers.charname;
	assert.equal(handler(null, trig("Imoen"), runtime), 1, "exact short name matches");
	assert.equal(handler(null, trig("imoen"), runtime), 0, "the compare is case-sensitive");
	assert.equal(handler(null, trig("Imoen "), runtime), 0, "no trimming");
	assert.equal(handler(null, trig(""), runtime), 0);
	const area = { Type: ScriptableType.ST_AREA };
	assert.equal(
		handler(null, trig("Imoen"), {
			...runtime,
			matching: { getScriptableFromObject: () => area },
		}),
		0,
		"a non-actor target answers 0",
	);
});
