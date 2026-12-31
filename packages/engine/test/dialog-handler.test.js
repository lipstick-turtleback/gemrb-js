// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_TRIGGER,
	DLG_TR_UNSOLVED,
} from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { ACF_REALLOW_SCRIPTS } from "../src/core/GameScript/ScriptFlags.js";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_DIALOG,
	DF_INTERACT,
	DF_OPENCONTINUEWINDOW,
	DF_OPENENDWINDOW,
	DF_POSTPONE_SCRIPTS,
	DF_TALKCOUNT,
	DF_UNBREAKABLE,
} from "../src/core/GUI/GameControlDefs.js";
import {
	Actor,
	Dialog,
	DialogHandler,
	GFFlags,
	IF,
	ieStrRef,
	initializeIEScript,
	Point,
	Region,
	ScriptRuntime,
	setBits,
	Table,
	TRIGGER,
} from "../src/index.js";

const action = (actionID) => ({
	actionID,
	flags: 0,
	objects: [null, null, null],
	pointParameter: new Point(0, 0),
});
const transition = (overrides = {}) => ({
	Flags: 0,
	textStrRef: ieStrRef.INVALID,
	journalStrRef: ieStrRef.INVALID,
	condition: null,
	actions: [],
	Dialog: "",
	stateIndex: 0,
	...overrides,
});
const state = (...transitions) => ({
	StrRef: 100,
	condition: { triggers: [] },
	transitions,
	transitionsCount: transitions.length,
});
const dialog = (...states) =>
	new Dialog(
		"",
		0,
		states.map((_, i) => i),
		states,
	);

function scene({ features = [], flags = DF_TALKCOUNT, loadTable, getColor } = {}) {
	const speaker = new Actor({ InParty: 2 });
	const target = new Actor();
	const redirect = new Actor();
	const actors = [speaker, target, redirect];
	const events = [];

	const dialogs = new Map();
	const logs = [];
	const area = {
		getActorByGlobalID: (id) => actors.find((actor) => actor.getGlobalID() === id),
		getScriptableByGlobalID: (id) => area.getActorByGlobalID(id),
		getScriptableByDialog: (ref) => actors.find((actor) => actor.getDialog() === ref),
		getActorByScriptName: (name) =>
			actors.find((actor) => actor.getScriptName().toLowerCase() === name.toLowerCase()),
		getItemByDialog: () => null,
		// A real Map inherits Scriptable::GetCurrentArea and points to itself
		// (Map.cpp:197), which SetMap's guard checks (Scriptable.cpp:110).
		getCurrentArea: () => area,
	};
	for (const actor of actors) actor.setMap(area);
	target.setPos(new Point(10, 20));
	const game = {
		gameTime: 123,
		getCurrentArea: () => area,

		setControlStatus: (value) => events.push({ type: "control", value }),
	};
	const gameControl = {
		viewport: () => new Region(7, 8, 100, 80),
		moveViewportTo: (point, center, speed) =>
			events.push({ type: "viewport", point, center, speed }),
		getDialogueFlags: () => flags,
		setDialogueFlags: (value, op) => {
			flags = setBits(flags, value, op);
		},
	};
	const runtime = new ScriptRuntime({
		matching: { game },
		hasFeature: (flag) => features.includes(flag),
		triggers: { 1: () => 0 },
		generateAction: (text) =>
			action(["SetInterrupt(FALSE)", "BreakInstants()", "SetInterrupt(TRUE)"].indexOf(text) + 1),
		actions: { 1: () => {}, 2: () => {}, 3: () => {}, 9: () => events.push({ type: "prior" }) },
		log: (...entry) => logs.push(entry),
	});
	const messageArea = {
		lines: [],
		markDialogStart() {
			this.dialogStart = true;
		},
		clearDialogStart() {
			this.dialogStart = false;
		},
		appendText(text) {
			this.lines.push(text);
		},
		setSpeakerPicture(picture) {
			this.picture = picture;
		},
		clearSelectOptions() {
			this.options = [];
		},
		setSelectOptions(options) {
			this.options = options;
		},
		setSelectOption(index, text, enabled) {
			this.options ??= [];
			this.options[index] = { text, enabled };
		},
		setColor() {},
		setAction(action, callback) {
			this.actions ??= new Map();
			this.actions.set(action, callback);
		},
	};
	const handler = new DialogHandler({
		game,
		gameControl,
		runtime,
		loadTable,
		loadDialog: (ref) => dialogs.get(ref),
		emit: (event) => events.push(event),
		setCircleSize: (actor) => events.push({ type: "circle", actor }),
		toggleViewsEnabled: (enabled) => events.push({ type: "views", enabled }),
		setCutSceneMode: (enabled) => events.push({ type: "cutscene", enabled }),
		setEventFlag: (flag) => events.push({ type: "event", flag }),
		// Interface::GetMessageTextArea (Interface.cpp:3034–3036): DialogChoose's first
		// bail-out tests the real control (w10 GS-6), so the harness supplies MsgSys.
		getMessageTextArea: () => messageArea,
		// displaymsg->GetColor for the TA_LB_SPOKEN tint (DialogHandler.cpp:195–202).
		getColor,
	});
	return {
		speaker,
		target,
		redirect,
		actors,
		area,
		game,
		gameControl,
		runtime,
		handler,
		dialogs,
		events,
		journal: runtime.journal,
		logs,
		messageArea,
	};
}

test("opening a dialogue sets participants and flags before consuming TalkCount", () => {
	const { speaker, target, dialogs, handler, events, gameControl, runtime } = scene();
	const opening = dialog(state());
	opening.initialStates[0].condition = { triggers: [{ triggerID: 2 }] };
	runtime.triggers[2] = (actor) => Number(actor.TalkCount === 0);
	dialogs.set("intro", opening);
	target.addAction(action(9));
	assert.equal(handler.initDialog(speaker, target, "*invalid"), false);
	assert.equal(handler.initDialog(speaker, target, "intro"), true);
	assert.equal(target.TalkCount, 0);
	assert.equal(handler.dictionary.get("DLG_SPEAKER"), 2);
	assert.equal(handler.dictionary.get("DLG_TARGET"), 0);
	assert.equal(target.objects.LastTalker, speaker.getGlobalID());
	assert.equal(speaker.objects.LastTalker, target.getGlobalID());
	assert.equal(handler.inDialog(target), true);
	assert.equal(gameControl.getDialogueFlags(), DF_TALKCOUNT | DF_IN_DIALOG | DF_FREEZE_SCRIPTS);
	assert.equal(handler.dialogChoose(), true);
	assert.equal(target.TalkCount, 1);
	assert.equal(target.getNextAction(), null);
	assert.ok(gameControl.getDialogueFlags() & DF_OPENENDWINDOW);
	assert.ok(events.some((e) => e.type === "line" && e.entity === target));
});

test("the camera can aim at the one talked to a second time (DLGVIEW-1)", () => {
	const { speaker, target, dialogs, handler, events } = scene();
	dialogs.set("intro", dialog(state()));
	assert.equal(handler.initDialog(speaker, target, "intro"), true);
	const moves = () => events.filter((e) => e.type === "viewport");
	const [first] = moves();
	assert.equal(moves().length, 1);
	handler.aimCamera();
	assert.deepEqual(moves(), [first, first]);
	handler.targetID = 0;
	handler.aimCamera();
	assert.equal(moves().length, 2, "nobody to look at: the camera stays");
});

test("IWD2 consumes InteractCount and keeps preexisting actions on opening", () => {
	const { speaker, target, dialogs, handler, gameControl } = scene({
		features: [GFFlags.RULES_3ED],
		flags: DF_INTERACT,
	});
	const opening = dialog(state());
	opening.Flags = 1;
	dialogs.set("intro", opening);
	target.addAction(action(9));
	assert.ok(handler.initDialog(speaker, target, "intro"));
	assert.ok(handler.dialogChoose());
	assert.equal(target.InteractCount, 1);
	assert.equal(gameControl.getDialogueFlags() & (DF_INTERACT | DF_FREEZE_SCRIPTS), 0);
	assert.equal(target.getNextAction().actionID, 9);
});

test("option scanning is descending, rechecks a textless Continue, and publishes ascending visible replies", () => {
	const { speaker, target, dialogs, handler, events, gameControl, runtime } = scene();
	let calls = 0;
	runtime.triggers[2] = () => ++calls && 1;
	dialogs.set(
		"intro",
		dialog(
			state(
				transition({ textStrRef: 5 }),
				transition({ Flags: DLG_TR_TRIGGER, condition: { triggers: [{ triggerID: 2 }] } }),
				transition({ textStrRef: 6 }),
				transition({ textStrRef: 7 }),
				transition({
					Flags: DLG_TR_TRIGGER,
					textStrRef: 8,
					condition: { triggers: [{ triggerID: 1 }] },
				}),
			),
		),
	);
	handler.initDialog(speaker, target, "intro");
	handler.dialogChoose();
	assert.equal(calls, 2);
	assert.equal(handler.dictionary.get("DialogOption"), 1);
	assert.ok(gameControl.getDialogueFlags() & DF_OPENCONTINUEWINDOW);
	assert.deepEqual(events.findLast((event) => event.type === "options").options, [
		{ index: 2, strRef: 6 },
		{ index: 3, strRef: 7 },
	]);
	assert.equal(handler.dialogChoose(99), false);
	assert.ok(handler.dlg);
	// Py_NoneAsInt (GUIScript.cpp:3925) is an out-of-range option too: no transition,
	// dialog untouched — this is what a missing DialogOption must reach (:379–382).
	assert.equal(handler.dialogChoose(-12345), false);
	assert.ok(handler.dlg);
});

test("final transitions drain prior work, queue dialogue actions, write the journal and restore views", () => {
	const { speaker, target, dialogs, handler, events, journal, gameControl } = scene({
		features: [GFFlags.JOURNAL_HAS_SECTIONS],
	});
	const payload = action(8);
	dialogs.set(
		"intro",
		dialog(
			state(
				transition({
					Flags: DLG_TR_FINAL | DLG_TR_JOURNAL | DLG_TR_UNSOLVED | (23 << 16),
					journalStrRef: 44,
					textStrRef: 0,
					actions: [payload],
				}),
			),
		),
	);
	handler.initDialog(speaker, target, "intro");
	handler.dialogChoose();
	target.addAction(action(9));
	assert.equal(handler.dialogChoose(0), false);
	assert.deepEqual(journal.getJournalEntry(0), {
		strRef: 44,
		section: 1,
		group: 23,
		gameTime: 123,
		chapter: 0,
		unknown09: 0,
	});
	assert.deepEqual(
		target.actionQueue.map((a) => a.actionID),
		[1, 2, 8, 3],
	);
	assert.ok(target.actionQueue[2].flags & ACF_REALLOW_SCRIPTS);
	assert.equal(payload.flags, 0, "the cached dialog stays as it was (SHAREDACTION-1)");
	assert.ok(events.some((e) => e.type === "prior"));
	assert.ok(events.some((e) => e.reply && e.strRef === 0 && e.allowZero));
	assert.equal(handler.dlg, null);
	assert.equal(handler.getSpeaker(), null);
	assert.equal(handler.dictionary.get("DLG_TARGET"), 0);
	assert.equal(gameControl.getDialogueFlags() & DF_POSTPONE_SCRIPTS, 0);
	assert.ok(speaker.matchTrigger(TRIGGER.wasindialog));
	assert.ok(target.matchTrigger(TRIGGER.wasindialog));
	assert.deepEqual(
		events.findLast((e) => e.type === "viewport"),
		{
			type: "viewport",
			point: new Point(7, 8),
			center: false,
			speed: 75,
		},
	);
});

test("unbreakable dialogue resists a break attempt and immediate actions omit BreakInstants", () => {
	const { speaker, target, dialogs, handler } = scene({ flags: DF_UNBREAKABLE });
	dialogs.set(
		"intro",
		dialog(state(transition({ Flags: DLG_TR_FINAL | DLG_TR_IMMEDIATE, actions: [action(8)] }))),
	);
	handler.initDialog(speaker, target, "intro");
	handler.endDialog(true);
	assert.ok(handler.dlg);
	handler.dialogChoose();
	handler.dialogChoose(0);
	assert.equal(handler.dlg, null);
	assert.deepEqual(
		target.actionQueue.map((a) => a.actionID),
		[1, 8, 3],
	);
});

test("external links switch target, prefer the original actor on return and present the explicit state", () => {
	const { speaker, target, redirect, dialogs, handler, events } = scene();
	target.setDialog("intro");
	redirect.setDialog("other");
	dialogs.set("intro", dialog(state(transition({ Dialog: "other", stateIndex: 1 })), state()));
	const linkedState = state(transition({ Dialog: "intro", stateIndex: 1 }));
	linkedState.condition = null;
	dialogs.set("other", dialog(state(), linkedState));
	handler.initDialog(speaker, target, "intro");
	handler.dialogChoose();
	assert.ok(handler.dialogChoose(0));
	assert.equal(handler.getTarget(), redirect);
	assert.equal(handler.initialState, 1);
	assert.ok(target.matchTrigger(TRIGGER.wasindialog));
	assert.ok(handler.dialogChoose(0));
	assert.equal(handler.getTarget(), target);
	assert.equal(handler.initialState, 0);
	assert.equal(events.findLast((e) => e.type === "state").index, 1);
});

test("external links try banter then PST items and end when the target disappears", () => {
	const table = new Table("2DA V1.0\n0\nFILE 25FILE\nBanterNPC base banter");
	const { speaker, target, redirect, dialogs, handler, game, area, actors } = scene({
		features: [GFFlags.AREA_OVERRIDE],
		loadTable: () => table,
	});
	game.expansion = 5;
	redirect.setScriptName("BanterNPC");
	area.getItemByDialog = (ref) => (ref === "item" ? target : null);
	dialogs.set("intro", dialog(state(transition({ Dialog: "banter" }))));
	dialogs.set("banter", dialog(state(transition({ Dialog: "item" }))));
	dialogs.set("item", dialog(state()));
	handler.initDialog(speaker, target, "intro");
	handler.dialogChoose();
	assert.ok(handler.dialogChoose(0));
	assert.equal(handler.getTarget(), redirect);
	assert.ok(handler.dialogChoose(0));
	assert.equal(handler.getTarget(), target);
	actors.splice(actors.indexOf(speaker), 1);
	assert.equal(handler.dialogChoose(0), false);
	assert.equal(handler.dlg, null);
	assert.equal(target.getInternalFlag() & IF.ACTIVE, 0);
});

test("registered BreakInstants keeps later dialogue instants queued until processing", () => {
	const symbols = {
		trigger: parseIds("IDS"),
		action: parseIds("IDS\n1 BreakInstants()\n2 SetInterrupt(I:State*boolean)"),
		object: parseIds("IDS"),
		instant: parseIds("IDS\n2 SetInterrupt"),
		boolean: parseIds("IDS\n0 False\n1 True"),
	};
	const { runtime } = initializeIEScript({
		loadSymbol: (name) => symbols[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
		inDialog: () => true,
	});
	const actor = new Actor({ scriptRuntime: runtime });
	// SetMap's guard requires the map to point to itself (Scriptable.cpp:110).
	actor.setMap({
		getCurrentArea() {
			return this;
		},
	});
	actor.addAction(runtime.generateAction("SetInterrupt(FALSE)"));
	assert.ok(actor.InternalFlags & IF.NOINT);
	actor.addAction(runtime.generateAction("BreakInstants()"));
	actor.addAction(runtime.generateAction("SetInterrupt(TRUE)"));
	assert.ok(actor.InternalFlags & IF.NOINT);
	assert.deepEqual(
		actor.actionQueue.map((entry) => entry.actionID),
		[1, 2],
	);
	actor.processActions();
	assert.equal(actor.InternalFlags & IF.NOINT, 0);
	assert.equal(actor.getNextAction(), null);
});

test("DLG50-2: a DLG that fails to decode takes the 'Cannot start dialog' arm (DialogHandler.cpp:59–66)", () => {
	const { speaker, target, handler, logs } = scene();
	handler.loadDialog = () => {
		throw new Error("truncated DLG");
	};
	assert.equal(handler.initDialog(speaker, target, "broken"), false);
	assert.equal(handler.dlg, null);
	assert.ok(logs.some((entry) => String(entry[1]).includes("broken failed to decode")));
	assert.ok(logs.some((entry) => String(entry[1]).includes("Cannot start dialog (broken)")));
});

test("DLG50-3: a choice past transitionsCount returns false and is logged (DialogHandler.cpp:428)", () => {
	const { speaker, target, dialogs, handler, logs } = scene();
	dialogs.set("intro", dialog(state()));
	assert.equal(handler.initDialog(speaker, target, "intro"), true);
	assert.equal(handler.dialogChoose(), true);
	const before = logs.length;
	assert.equal(handler.dialogChoose(99), false);
	assert.ok(
		logs.slice(before).some((entry) => String(entry[1]).includes("transition 99 out of range")),
	);
});

test("SPOKENCHOICE-1: a reply picked before is dimmed with TA_LB_SPOKEN when the bit is on", () => {
	// DialogHandler.cpp:195–202, :275, :382–389: the tint is the colors.2da TA_LB_SPOKEN entry (the
	// enum index sits after EMPTYCONTAINER, DisplayMessage.h:18–58) and only under GUIEnhancements
	// bit 128 (GE_DIM_SPOKEN_CHOICES, GUIDefines.py:332).
	const tint = { packed: () => 0xa4a4a4ff };
	const asked = [];
	const { speaker, target, dialogs, handler, messageArea, events } = scene({
		getColor: (index) => {
			asked.push(index);
			return tint;
		},
	});
	dialogs.set("intro", dialog(state(transition({ textStrRef: 5 }), transition({ textStrRef: 6 }))));
	const open = () => {
		handler.initDialog(speaker, target, "intro");
		handler.dialogChoose(); // StartDialog presents the opening state's replies
		return messageArea.options.map((o) => o.tint ?? null);
	};
	// Nothing picked yet: every option is untinted and no colour is looked up.
	assert.deepEqual(open(), [null, null]);
	assert.deepEqual(asked, []);

	// Pick transition 0 (strref 5); DialogHandler.cpp:275 records it for this dialog.
	assert.equal(handler.dialogChoose(0), true);
	handler.endDialog?.();

	// The bit is off by default (InterfaceConfig.js:122 — 23): the same dialog stays undimmed.
	handler.dictionary.set("GUIEnhancements", 23);
	assert.equal(handler.spokenChoicesFor(), null, "bit 128 clear: no spoken set at all");
	assert.deepEqual(open(), [null, null], "without the enhancement nothing is dimmed");

	// With the bit on, the reply that was already picked carries the TA_LB_SPOKEN tint.
	handler.dictionary.set("GUIEnhancements", 23 | 128);
	assert.deepEqual(open(), [tint, null], "only the reply picked before is dimmed");
	assert.deepEqual(asked, [27], "displaymsg->GetColor(TA_LB_SPOKEN), the colors.2da index");
	assert.ok(events.some((event) => event.type === "options"));
});
