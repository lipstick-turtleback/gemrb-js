// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/dialog.md §4–§6 — the parts the existing sibling does not
// reach: `GetDialogOptions` only *raises* DF_OPENCONTINUEWINDOW / DF_OPENENDWINDOW
// (DialogHandler.cpp:195–228) and `Interface::HandleGUIBehaviour` consumes them and clears both
// (Interface.cpp:1919–1954); `EndDialog` is the one place the exit trigger is sent and the whole
// control-flag word is reset (DialogHandler.cpp:131–175); a final reply with actions builds
// SetInterrupt(FALSE) … ACF_REALLOW_SCRIPTS … SetInterrupt(TRUE) before it ends (:271–299).
// packages/engine/test pins the two halves separately; the coupling and the identities are here.
import assert from "node:assert/strict";
import test from "node:test";
import {
	DF_IN_DIALOG,
	DF_OPENCONTINUEWINDOW,
	DF_OPENENDWINDOW,
	DF_POSTPONE_SCRIPTS,
	DF_TALKCOUNT,
	DF_UNBREAKABLE,
} from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { handleGUIBehaviour } from "../../../packages/engine/src/core/Interface.js";
import {
	Actor,
	AreaMap,
	Dialog,
	DialogHandler,
	GFFlags,
	Journal,
	Point,
	Region,
	ScriptRuntime,
	setBits,
} from "../../../packages/engine/src/index.js";

const queuedAction = (actionID) => ({
	actionID,
	flags: 0,
	objects: [null, null, null],
	pointParameter: new Point(0, 0),
});
const reply = (Flags, textStrRef = 0xffffffff, condition = null, actions = []) => ({
	Flags,
	textStrRef,
	condition,
	actions,
	Dialog: "",
	stateIndex: 0,
	journalStrRef: 73,
});

/** One open conversation on an in-memory area, with every seam the handler calls instrumented. */
function open(transitions, { word = 0, sections = true, features = [] } = {}) {
	const area = new AreaMap("AR0001");
	const target = new Actor();
	const speaker = new Actor({ InParty: 1 });
	for (const actor of [speaker, target]) area.addActor(actor, true);
	const trace = [];
	const game = {
		gameTime: 23,
		getCurrentArea: () => area,
		setControlStatus: (mask, op) => trace.push(["controlStatus", mask, op]),
	};
	const journal = new Journal(game, { emit: (event) => trace.push(["journal", event.type]) });
	let flags = DF_TALKCOUNT;
	const flagCalls = [];
	const moved = [];
	const gameControl = {
		viewport: () => new Region(0, 0, 100, 100),
		moveViewportTo: (...args) => moved.push(args),
		getDialogueFlags: () => flags,
		setDialogueFlags: (value, op) => {
			flagCalls.push([value, op]);
			flags = setBits(flags, value, op);
		},
	};
	const runtime = new ScriptRuntime({
		matching: { game },
		hasFeature: (feature) =>
			(sections && feature === GFFlags.JOURNAL_HAS_SECTIONS) || features.includes(feature),
		log: () => {},
	});
	runtime.evaluateCondition = (condition, actor) => condition(actor);
	runtime.generateAction = (text) => ({ name: text });
	const queued = [];
	target.addAction = (action) => {
		const name = action.name ?? `action#${action.actionID}`;
		queued.push(name);
		trace.push(["action", name]);
	};
	target.processActions = () => trace.push(["process"]);
	target.releaseCurrentAction = () => trace.push(["release"]);
	target.getInternalFlag = () => 0; // IF_NOINT clear
	const gui = [];
	const handler = new DialogHandler({
		game,
		gameControl,
		runtime,
		journal,
		setEventFlag: (flag) => trace.push(["event", flag]),
		setCircleSize: (actor) => trace.push(["circle", actor === target]),
		toggleViewsEnabled: (on, why) => trace.push(["views", on, why]),
		runGUIScript: (module, fn) => gui.push(`${module}.${fn}`),
		getMessageTextArea: () => null,
		loadDialog: () =>
			new Dialog(
				"A",
				word,
				[0],
				[{ StrRef: 23, transitions, transitionsCount: transitions.length, condition: () => true }],
			),
	});
	assert.equal(handler.initDialog(speaker, target, "A"), true);
	assert.equal(handler.dialogChoose(-1), true);
	return { handler, target, speaker, flags: () => flags, flagCalls, queued, trace, moved, gui };
}

test("a final textless reply raises the END window, which the pump opens once and clears", () => {
	const { handler } = open([reply(0x11, 11), reply(0x18)]);
	assert.equal(handler.dictionary.get("DialogOption"), 1);
	assert.ok(handler.gameControl.getDialogueFlags() & DF_OPENENDWINDOW, "DialogHandler.cpp:212");
	assert.equal(handler.gameControl.getDialogueFlags() & DF_OPENCONTINUEWINDOW, 0);

	// GUIWORLD.CloseContinueWindow copies DialogOption into DialogChoose (GUIWORLD.py:69–71);
	// Interface::HandleGUIBehaviour reads it (Interface.cpp:1927) and the window flags after.
	// -3 means "nothing chosen yet", so the pump only consumes the window flag here.
	const vars = new Map([["DialogChoose", -3]]);
	const gui = [];
	const { handler: h2 } = open([reply(0x11, 11), reply(0x18)]);
	handleGUIBehaviour(
		{
			getDialogueFlags: () => h2.gameControl.getDialogueFlags(),
			setDialogueFlags: (value, op) => h2.gameControl.setDialogueFlags(value, op),
		},
		{
			vars: { get: (key, def) => vars.get(key) ?? def, set: (key, value) => vars.set(key, value) },
			dialogHandler: h2,
			runGUI: (module, fn) => gui.push(`${module}.${fn}`),
		},
	);
	assert.deepEqual(gui, ["GUIWORLD.OpenEndMessageWindow"], "one window, opened once");
	const after = h2.gameControl.getDialogueFlags();
	assert.equal(after & (DF_OPENENDWINDOW | DF_OPENCONTINUEWINDOW), 0, "both bits cleared");

	// The flag sample is taken once at entry (Interface.cpp:1921). A choice that ends the
	// dialog therefore still opens the window the *entry* flags asked for, after NextDialogState.
	const ending = new Map([["DialogChoose", 1]]);
	const gui2 = [];
	handleGUIBehaviour(
		{
			getDialogueFlags: () => handler.gameControl.getDialogueFlags(),
			setDialogueFlags: (value, op) => handler.gameControl.setDialogueFlags(value, op),
		},
		{
			vars: {
				get: (key, def) => ending.get(key) ?? def,
				set: (key, value) => ending.set(key, value),
			},
			dialogHandler: handler,
			runGUI: (module, fn) => gui2.push(`${module}.${fn}`),
		},
	);
	assert.deepEqual(gui2, ["GUIWORLD.NextDialogState", "GUIWORLD.OpenEndMessageWindow"]);
});

test("a textless Continue raises the CONTINUE window, and no passing option raises END", () => {
	const continuing = open([reply(0x11, 11), reply(0x12)]);
	assert.ok(continuing.flags() & DF_OPENCONTINUEWINDOW, "DialogHandler.cpp:219");
	assert.equal(continuing.flags() & DF_OPENENDWINDOW, 0);

	const empty = open([reply(0x12, 0xffffffff, () => false)]);
	assert.ok(empty.flags() & DF_OPENENDWINDOW, "the no-valid-options fallback (:443–446)");
	assert.equal(empty.flags() & DF_OPENCONTINUEWINDOW, 0);
});

test("EndDialog sends WasInDialog to both participants and resets the whole flag word", () => {
	const { handler, target, speaker, flags, flagCalls, trace, moved } = open([reply(0x11, 11)]);
	handler.gameControl.setDialogueFlags(DF_POSTPONE_SCRIPTS, BitOp.OR);
	handler.endDialog();
	const triggerIDs = (actor) => actor.triggers.map((t) => t.triggerID);
	assert.ok(triggerIDs(target).includes(0xa5), "target WasInDialog (Scriptable.cpp:577–580)");
	assert.ok(triggerIDs(speaker).includes(0xa5), "speaker WasInDialog — the only exit trigger");
	assert.equal(handler.speakerID, 0);
	assert.equal(handler.targetID, 0);
	assert.equal(handler.originalTargetID, 0);
	assert.equal(handler.dlg, null);
	assert.equal(flags(), 0, "POSTPONE and IN_DIALOG are both wiped (DialogHandler.cpp:172)");
	assert.deepEqual(flagCalls.at(-1), [0, BitOp.SET], "a SET, not a NAND of known bits");
	assert.deepEqual(
		trace.filter((t) => t[0] === "controlStatus"),
		[["controlStatus", 8, BitOp.NAND]],
		"CS_DIALOG (:170)",
	);
	assert.deepEqual(
		trace.find((t) => t[0] === "event"),
		["event", 4],
		"EF_PORTRAIT (:174)",
	);
	assert.deepEqual(moved.at(-1).slice(1), [false, 75], "viewport restored without centering");
});

test("an unbreakable dialog refuses EndDialog(true) but a plain end still closes it", () => {
	const { handler, flags } = open([reply(0x11, 11)]);
	handler.gameControl.setDialogueFlags(DF_UNBREAKABLE, BitOp.OR);
	handler.endDialog(true);
	assert.ok(flags() & DF_IN_DIALOG, "the break attempt left the dialog open (:137–140)");
	handler.endDialog(false);
	assert.equal(flags(), 0);
});

test("a final reply with actions queues interrupt(F) … reallow … interrupt(T), then postpones and ends", () => {
	const { handler, queued, flags, flagCalls, trace } = open([
		reply(0x18, 0xffffffff, null, [queuedAction(41), queuedAction(42)]),
	]);
	assert.equal(handler.dialogChoose(0), false);
	assert.deepEqual(queued, [
		"SetInterrupt(FALSE)",
		"BreakInstants()",
		"action#41",
		"action#42",
		"SetInterrupt(TRUE)",
	]);
	assert.ok(
		flagCalls.some(([value, op]) => value === DF_POSTPONE_SCRIPTS && op === BitOp.OR),
		"DF_POSTPONE_SCRIPTS raised before EndDialog (:296)",
	);
	assert.equal(flags(), 0, "…and wiped by the same end path (:172)");
	assert.ok(
		trace.findIndex((t) => t[0] === "journal") < trace.findIndex((t) => t[0] === "action"),
		"the journal write precedes the first queued action (:262 before :271)",
	);
});

test("TR_IMMEDIATE drops BreakInstants; TR_JOURNAL gates the write", () => {
	const immediate = open([reply(0x18 | 0x200, 0xffffffff, null, [queuedAction(41)])]);
	immediate.handler.dialogChoose(0);
	assert.deepEqual(immediate.queued, ["SetInterrupt(FALSE)", "action#41", "SetInterrupt(TRUE)"]);

	// 0x1a carries 0x10; without it the transition writes nothing even when it is final.
	const silent = open([reply(0x08)]);
	silent.handler.dialogChoose(0);
	assert.deepEqual(
		silent.trace.filter((t) => t[0] === "journal"),
		[],
	);
	assert.equal(silent.handler.journal.entries.length, 0);
});
