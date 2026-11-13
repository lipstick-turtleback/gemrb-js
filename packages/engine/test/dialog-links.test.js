// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@grb/core";
import { DF_IN_DIALOG, DF_UNBREAKABLE } from "../src/core/DialogFlags.js";
import {
	Actor,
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

function scene(features = []) {
	const pc = new Actor({ InParty: 1 });
	const npc = new Actor();
	pc.setScriptName("pc");
	npc.setScriptName("npc");
	npc.setDialog("intro");
	const actors = [pc, npc];
	const area = {
		getActor: (name) => actors.find((actor) => actor.getScriptName() === name),
		getActorByGlobalID: (id) => actors.find((actor) => actor.globalID === id),
		getScriptableByGlobalID: (id) => actors.find((actor) => actor.globalID === id),
	};
	for (const actor of actors) actor.setMap(area);
	const game = {
		getCurrentArea: () => area,
		getPC: () => pc,
		getPartySize: () => 1,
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
18 NIDSpecial1()`),
		trigger: parseIds("IDS\n0x400a NumTimesTalkedTo(I:Count*,O:Target*)"),
		object: parseIds("IDS"),
		instant: parseIds("IDS"),
	};
	const { runtime, textCompiler } = initializeIEScript({
		game,
		loadSymbol: (name) => tables[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
		hasFeature: (flag) => features.includes(flag),
		runtimeOptions: {
			dialogMovement: {
				walkTo: (actor, point, walkFlags, range) => {
					moves.push([actor, point, walkFlags, range]);
				},
				useExit: (_actor, id) => {
					moves.push(id);
				},
			},
		},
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
	const run = (sender, text) => {
		sender.releaseCurrentAction();
		const action = runtime.generateAction(text);
		assert.ok(action, text);
		sender.addAction(action, runtime);
		sender.processActions(runtime);
	};
	return { pc, npc, area, game, control, handler, runtime, textCompiler, moves, events, refs, run };
}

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
	run(npc, "SetNumTimesTalkedTo(-1)");
	assert.equal(runtime.evaluateString(npc, 'NumTimesTalkedTo(-1,"npc")'), 1);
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
	pc.setMap({ getScriptRef: () => "ar0200" });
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
