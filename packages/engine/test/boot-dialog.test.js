// Boot dialog pins (packages/engine-docs/mechanics/runtime/boot-order.md "dialog / interaction"): the ported
// DialogHandler + DLGImporter driven through the Interface.cpp:1915–1955 pump on
// the real demo disc — Imoen's authored tree opens, options filter by trigger,
// replies/journal/transitions execute, and the conversation ends cleanly.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { DF_FREEZE_SCRIPTS, DF_IN_DIALOG } from "../src/core/GUI/GameControlDefs.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { GetContinueWindow } from "../src/GUIScripts/GUIWORLD.js";

/** The authored GUIW 9 continue/end window (GUIWORLD.py OpenDialogButton) needs
 * a window stack; the headless arena supplies a stand-in factory. */
function fakeWindowStack() {
	const manager = new WindowManager();
	manager.setGUIFactory({
		// r1522: the stub stands in for one pack only (lesson 27: check the name).
		loadWindowPack: (ref) => ref === "GUIW13",
		getWindow: () => {
			const win = manager.createWindow(9, new Region(37, 798, 846, 58));
			const button = new Button(new Region(0, 0, 846, 58));
			button.controlId = 0;
			win.addSubview(button);
			return win;
		},
		getWindowsCount: () => 1,
	});
	return manager;
}

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

async function bootDialogArena() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null); // isolate dialog from the intro script
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	const events = [];
	eng.onDialogEvent = (ev) => events.push(ev);
	eng.guiHooks.windowManager = fakeWindowStack();
	eng.guiHooks.windowPack = () => "GUIW13";
	const pump = (ticks = 60) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
			eng.updateDialogBehaviour();
		}
	};
	return { eng, map, pc, events, pump };
}

async function spawnImoen(eng, map, pc) {
	await eng.cache.prefetchCreature("IMOEN");
	const imoen = eng.gameData.getCreature("IMOEN");
	imoen.setPos({ x: pc.Pos.x + 30, y: pc.Pos.y }, true);
	map.addActor(imoen, true);
	return imoen;
}

test("Imoen dialog opens: state line + trigger-filtered options, scripts freeze (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, events, pump } = await bootDialogArena();
	const imoen = await spawnImoen(eng, map, pc);
	assert.equal(imoen.getDialog(), "Imoen", "CRE dialog ref imported (ReadDialog)");
	eng.tryToTalk(pc, imoen);
	pump();
	assert.ok(eng.gameControl.inDialog(), "DF_IN_DIALOG set");
	assert.equal(eng.dialogHandler.dlg?.resRef, "Imoen");
	const line = events.find((e) => e.type === "line" && !e.reply);
	assert.equal(line?.strRef, 16382, "Imoen's first state line");
	const options = events.find((e) => e.type === "options");
	assert.ok(options && options.options.length === 3, "5 transitions, 2 fail their triggers");
	// BG2 gemrb.ini ForceDialogPause=0 → DLG Flags=1 → scripts do NOT freeze
	// (DLGImporter.cpp:46 + DialogHandler.cpp:123): time flows during conversation.
	assert.ok(
		!(eng.gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS),
		"BG2 dialog keeps time flowing",
	);
	assert.ok(eng.gameControl.getDialogueFlags() & DF_IN_DIALOG);
	assert.ok(eng.game.controlStatus & 8, "DialogStarted sets the message-pane flag");
});

test("dialog choice: reply line, journal entry, next state, natural end (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, events, pump } = await bootDialogArena();
	const imoen = await spawnImoen(eng, map, pc);
	eng.tryToTalk(pc, imoen);
	pump();
	// option 0: the journal transition (flags TEXT|JOURNAL) into state 1
	eng.chooseDialogOption(0);
	pump();
	const reply = events.find((e) => e.type === "line" && e.reply);
	assert.equal(reply?.strRef, 16383, "the player reply line emitted");
	assert.equal(eng.dialogHandler.ds?.StrRef, 16389, "advanced to state 1");
	assert.equal(eng.scriptRuntime.journal.entries.length, 1, "journal entry added");
	// state 1 option 0 → state 6, whose only transition is a textless FINAL
	eng.chooseDialogOption(0);
	pump();
	assert.equal(eng.dialogHandler.ds?.StrRef, 16399, "advanced to state 6");
	// GUIWORLD.py:94–105: the textless FINAL transition opens the End button on
	// window 9; pressing it writes DialogChoose = DialogOption (CloseContinueWindow).
	const endWin = GetContinueWindow();
	assert.ok(endWin, "textless FINAL opened the continue/end window");
	assert.equal(endWin.getControl(0).text, eng.getString(9371), "END Dialog label");
	endWin.getControl(0).performAction(ControlAction.Click);
	pump();
	assert.ok(
		events.some((e) => e.type === "ended"),
		"dialog ended",
	);
	assert.ok(!eng.gameControl.inDialog(), "DF_IN_DIALOG cleared");
	assert.equal(eng.game.controlStatus & 8, 0, "ending dialogue restores gameplay message size");
	assert.equal(eng.dialogHandler.dlg, null);
});

test("party-member talk uses the PLAYER1 protagonist dialog (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pc, events, pump } = await bootDialogArena();
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		hp: 30,
		name: "MAGE",
	});
	mage.setPos({ x: pc.Pos.x + 30, y: pc.Pos.y }, true);
	map.addActor(mage, true);
	eng.game.joinParty(mage);
	// PLAYER1's top-level states are story-gated: a fresh PC has nothing to say.
	eng.tryToTalk(pc, mage);
	pump();
	assert.ok(!eng.gameControl.inDialog(), "no PLAYER1 state passes for a fresh PC");
	assert.ok(
		events.some((e) => e.type === "feedback"),
		"NothingToSay feedback emitted",
	);
	// open the SelfTalk gate (state 0: Global("SelfTalk","GLOBAL",1))
	eng.game.locals.set("SelfTalk", 1);
	eng.tryToTalk(pc, mage);
	pump();
	assert.equal(eng.dialogHandler.dlg?.resRef, "PLAYER1", "swap → protagonist dialog");
	assert.ok(
		events.some((e) => e.type === "line"),
		"PLAYER1 state line emitted",
	);
	// This is an open conversation with choices, not a terminal End button.
	eng.dialogHandler.endDialog(true);
	pump();
	assert.ok(!eng.gameControl.inDialog(), "closed cleanly");
});
