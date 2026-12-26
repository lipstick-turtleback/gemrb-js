// SPDX-License-Identifier: GPL-2.0-or-later
// The dialogue display law: DialogHandler writes NPC lines and player replies
// through Interface::GetMessageTextArea (Interface.cpp:3029–3031) — a newline
// then displaymsg->DisplayStringName with the party/dialog colours and the
// SOUND|SPEECH flags (DialogHandler.cpp:264–269, 419–431) — installs the
// numbered options on the same area (DialogHandler.cpp:432–438), and resets the
// area on EndDialog (DialogHandler.cpp:142–147) while running GUIWORLD.DialogEnded
// (DialogHandler.cpp:167).

import assert from "node:assert/strict";
import test from "node:test";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { DLG_TR_FINAL } from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { DF_IN_DIALOG } from "../src/core/GUI/GameControlDefs.js";
import { Actor, Dialog, DialogHandler, Region, ScriptRuntime, setBits } from "../src/index.js";

const action = (actionID) => ({ actionID, flags: 0, objects: [null, null, null] });

function scene() {
	const speaker = new Actor({ InParty: 2 });
	const target = new Actor();
	const portrait = new Sprite2D(new Region(0, 0, 60, 70));
	target.copyPortrait = () => portrait;
	const area = {
		getActorByGlobalID: (id) => [speaker, target].find((a) => a.getGlobalID() === id) ?? null,
		getScriptableByGlobalID: (id) => area.getActorByGlobalID(id),
		getScriptableByDialog: () => null,
		getActorByScriptName: () => null,
		getItemByDialog: () => null,
		// A real Map points to itself (Map.cpp:197); SetMap guards on it.
		getCurrentArea: () => area,
	};
	speaker.setMap(area);
	target.setMap(area);

	let flags = DF_IN_DIALOG;
	const gameControl = {
		viewport: () => new Region(0, 0, 100, 80),
		moveViewportTo: () => {},
		getDialogueFlags: () => flags,
		setDialogueFlags: (value, op) => {
			flags = setBits(flags, value, op);
		},
	};
	const game = { gameTime: 0, getCurrentArea: () => area, setControlStatus: () => {} };
	const runtime = new ScriptRuntime({
		matching: { game },
		hasFeature: () => false,
		triggers: {},
		generateAction: () => action(1),
		actions: { 1: () => {} },
		log: () => {},
	});

	const appended = [];
	const displayed = [];
	const gui = [];
	const ta = {
		appendText: (text) => appended.push(text),
		setSpeakerPicture: (pic) => {
			ta.speakerPic = pic;
		},
		markDialogStart: () => {
			ta.dialogStart = true;
		},
		clearDialogStart: () => {
			ta.dialogStart = false;
		},
		setSelectOptions: (opts, numbered) => {
			ta.selectOptions = { opts, numbered };
		},
		clearSelectOptions: () => {
			ta.selectOptions = null;
		},
		setAction: (actionKind, handler) => {
			ta.selectAction = { actionKind, handler };
		},
	};

	const handler = new DialogHandler({
		game,
		gameControl,
		runtime,
		loadDialog: (ref) => (ref === "talk" ? dlg : null),
		emit: () => {},
		setCircleSize: () => {},
		toggleViewsEnabled: () => {},
		setCutSceneMode: () => {},
		setEventFlag: () => {},
		getMessageTextArea: () => ta,
		displayStringNameRef: (strRef, color, entity, fl) =>
			displayed.push({ strRef, color, entity, fl }),
		getString: (strRef) => `#${strRef}`,
		runGUIScript: (module, fn) => gui.push([module, fn]),
	});

	const reply = {
		Flags: DLG_TR_FINAL,
		textStrRef: 555,
		journalStrRef: ieStrRef.INVALID,
		condition: null,
		actions: [],
		Dialog: "",
		stateIndex: 0,
	};
	const dlg = new Dialog(
		"",
		0,
		[0],
		[{ StrRef: 777, condition: { triggers: [] }, transitions: [reply], transitionsCount: 1 }],
	);

	return { handler, ta, appended, displayed, gui, target, speaker, dlg };
}

test("dialog state appends a newline, the portrait, and DisplayStringName(DIALOG)", () => {
	const { handler, ta, appended, displayed, target, speaker } = scene();
	assert.ok(handler.initDialog(speaker, target, "talk"));
	handler.dialogChoose();
	assert.deepEqual(appended, ["\n"], "the NPC line is preceded by a newline");
	assert.deepEqual(displayed, [
		{
			strRef: 777,
			color: GUIColors.DIALOG,
			entity: target,
			fl: STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
		},
	]);
	assert.equal(ta.dialogStart, true, "MarkDialogStart anchors the scroll position");
	assert.ok(ta.speakerPic, "speaker portrait installed (DialogHandler.cpp:424–427)");

	assert.ok(ta.selectOptions, "options installed on the message area (DialogHandler.cpp:436)");
	assert.equal(ta.selectOptions.numbered, true);
	assert.deepEqual(
		ta.selectOptions.opts.map((o) => o.text),
		["#555"],
	);
	// The Select action routes the option value back into DialogChoose.
	ta.selectAction.handler({ getValue: () => 0 });
	assert.deepEqual(displayed.length, 2, "choosing the reply displayed its line");
});

test("a missing portrait clears the previous speaker picture during an ongoing dialog", () => {
	const { handler, ta, target, dlg } = scene();
	assert.ok(handler.initDialog(target, target, "talk"));
	assert.ok(handler.dialogChoose());
	assert.ok(ta.speakerPic);

	const transition = dlg.getState(0).transitions[0];
	transition.Flags = 0;
	transition.stateIndex = 1;
	dlg.initialStates.push({
		StrRef: 888,
		condition: { triggers: [] },
		transitions: [],
		transitionsCount: 0,
	});
	dlg.TopLevelCount = dlg.initialStates.length;
	target.copyPortrait = () => null;

	assert.ok(handler.dialogChoose(0));
	assert.equal(ta.speakerPic, null, "DialogHandler.cpp:424–427 installs null too");
});

test("a player reply appends a newline and DisplayStringName(DIALOGPARTY, ALLOW_ZERO)", () => {
	const s = scene();
	assert.ok(s.handler.initDialog(s.speaker, s.target, "talk"));
	s.handler.dialogChoose(); // the NPC state first (DialogChoose with no choice)
	s.handler.dialogChoose(0); // then the player's reply transition
	// DialogHandler.cpp:365–367 — the final transition appends "\n" after EndDialog
	assert.deepEqual(s.appended, ["\n", "\n", "\n"], "reply is preceded by a newline too");
	assert.deepEqual(s.displayed, [
		{
			strRef: 777,
			color: GUIColors.DIALOG,
			entity: s.target,
			fl: STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
		},
		{
			strRef: 555,
			color: GUIColors.DIALOGPARTY,
			entity: s.speaker,
			fl: STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH | STRING_FLAGS.ALLOW_ZERO,
		},
	]);
	assert.equal(s.ta.speakerPic, null, "EndDialog cleared the portrait");
	assert.equal(s.ta.selectOptions, null, "EndDialog cleared the options");
	assert.equal(s.ta.dialogStart, false, "EndDialog cleared the dialog-start anchor");
	assert.deepEqual(s.gui, [["GUIWORLD", "DialogEnded"]], "DialogEnded runs GUIWORLD");
});
