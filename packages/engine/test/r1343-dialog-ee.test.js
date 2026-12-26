// r1343 — dialogue-choice revalidation against the retail BG2:EE disc (P0 "dialogue
// choice polish"): the authored Imoen10 tree in EE AR0602 opens, trigger-filtered
// options are offered, and walking the choices to the natural end has observable
// consequences — reply lines, journal entries, Imoen joining the party (InParty),
// and a clean DF_IN_DIALOG teardown. Mirrors boot-dialog.test.js (demo) with the EE
// game folder.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	BitOp,
	CHUImporter,
	composeAreaView,
	EventMgr,
	GEM_KEY,
	GEM_MB,
	Point,
	ViewFlags,
} from "@gemrb-js/engine";
import { bootEngine } from "../src/boot.js";
import { DF_IN_DIALOG } from "../src/core/GUI/GameControlDefs.js";
import { WindowPosition } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { GetContinueWindow } from "../src/GUIScripts/GUIWORLD.js";
import { bindMessageWindow } from "../src/GUIScripts/MessageWindow.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

// rule-12 sweep: capture every ERROR line. Boot noise is filtered; the one
// data-dependent line allowed is the Imoen10 DESTROYSELF on m05pcspy — the spy
// actors are spawned by the area script, which this arena detaches to isolate the
// dialog, so the target lookup legitimately fails and logs (rule 12 working).
// r1407: the harness runs no Main.py:44–50, so no global SBGLOB scrollbar exists
// and the WindowManager's game window plus the dialog window ERROR-log the
// missing template (ScrollView.cpp:114–118 — upstream's pre-Main.py FIXME noise).
const BENIGN =
	/LoadScreen|LoadProgress|Video Driver|worldmap pair|random item|ActionOverride failed: target Object: m05pcspy|Unable to add scrollbars: missing default scrollbar template\.|no window manager attached/s;

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

async function bootDialogArenaEE(errors) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: makeLogger(errors),
		getMilliseconds: () => clock,
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const area = await composeAreaView({
		scheduler: eng.scheduler,
		name: "AR0602",
		logger: makeLogger(errors),
	});
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.Scripts.fill(null); // isolate the dialog from the intro script
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	const imoen = map.actors.find((a) => a.getDialog() === "Imoen10");
	pc.setPos({ x: imoen.Pos.x + 30, y: imoen.Pos.y }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	const events = [];
	eng.onDialogEvent = (ev) => events.push(ev);
	const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
	const eventsInput = new EventMgr({ windowManager: manager, getMilliseconds: () => clock });
	manager.setEventMgr(eventsInput);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type),
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			getButtonFont: eng.getButtonFont,
			getFont: eng.getFont,
			getString: eng.getString,
			scrollbarTemplate: eng.cache.peekScrollbarTemplate(),
			hasFeature: eng.gameData.services.hasFeature,
		}),
	);
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowPack = () => "GUIW10";
	const pane = manager.loadWindow(12, "GUIW10", WindowPosition.Bottom | WindowPosition.Hmid);
	const actions = manager.loadWindow(3, "GUIW10", WindowPosition.Bottom | WindowPosition.Hmid);
	pane.setFrameOrigin(new Point(pane.frame.x, pane.frame.y - actions.frame.h));
	pane.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	// MWinBG's two engine calls come from the real facade (MessageWindow.py:108,118):
	// HasResource(bg, RES_MOS) and GetSprite's size dictionary.
	const facade = eng.guiScriptSvc();
	const messageBinding = bindMessageWindow(
		pane,
		{
			game: eng.game,
			hasResource: facade.hasResource,
			getImage: facade.getImage,
			getSprite: (...args) => facade.getSprite(...args),
			isAnyEE: true,
			getWindowPack: () => "GUIW10",
		},
		{ actions },
	);
	const pump = (ticks = 60) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
			eng.updateDialogBehaviour();
			messageBinding.refresh();
		}
	};
	return { eng, map, pc, imoen, events, eventsInput, manager, message: messageBinding.area, pump };
}

test("r1343 EE: Imoen10 dialog opens with state line + trigger-filtered options (BG2:EE disc)", {
	skip,
}, async (t) => {
	const errors = [];
	const { eng, pc, imoen, events, manager, pump } = await bootDialogArenaEE(errors);
	t.after(() => {
		eng.dialogHandler.endDialog();
		manager.dispose();
	});
	assert.equal(imoen.getDialog(), "Imoen10", "CRE dialog ref imported (ReadDialog)");
	eng.tryToTalk(pc, imoen);
	pump();
	assert.ok(eng.gameControl.inDialog(), "DF_IN_DIALOG set");
	assert.ok(eng.gameControl.getDialogueFlags() & DF_IN_DIALOG);
	assert.equal(eng.dialogHandler.dlg?.resRef, "Imoen10");
	const line = events.find((e) => e.type === "line" && !e.reply);
	assert.equal(line?.strRef, 19752, "Imoen10's first state line on EE");
	const options = events.find((e) => e.type === "options");
	assert.ok(options && options.options.length === 3, "EE tree offers 3 trigger-passing options");
	assert.deepEqual(
		options.options.map((o) => o.strRef),
		[19753, 19754, 19756],
	);
	const dialogErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(dialogErrors, [], "no dialog-path ERROR logs (rule 12)");
});

test("r1343 EE: walking the choices has observable consequences — journal + JoinParty + clean end (BG2:EE disc)", {
	skip,
}, async (t) => {
	const errors = [];
	const { eng, pc, imoen, events, eventsInput, manager, message, pump } =
		await bootDialogArenaEE(errors);
	t.after(() => manager.dispose());
	eng.tryToTalk(pc, imoen);
	pump();
	const journal = eng.scriptRuntime.journal;
	const journal0 = journal.entries.length;
	// Follow transition 0 using the installed replies and use Enter on the
	// authored button when the current state has no numbered choices.
	let ended = false;
	let keyboardSteps = 0;
	let keyboardReplies = 0;
	let mouseReplies = 0;
	for (let i = 0; i < 12 && eng.gameControl.inDialog(); i++) {
		const options = events.filter((e) => e.type === "options").pop();
		if (options && options.options.length > 0) {
			const index = message.values.indexOf(0);
			assert.ok(index >= 0, "transition 0 is visible in the original dialogue replies");
			const digit = "1".charCodeAt(0) + index;
			const state = eng.dialogHandler.ds;
			const priorReplies = events.filter((event) => event.reply).length;
			eventsInput.dispatchEvent(EventMgr.createKeyEvent(digit, false));
			assert.equal(eng.dialogHandler.ds, state, "a released digit does not select a reply");
			assert.equal(events.filter((event) => event.reply).length, priorReplies);
			if (keyboardReplies === 0) {
				eventsInput.dispatchEvent(EventMgr.createKeyEvent(digit, true));
				eventsInput.dispatchEvent(EventMgr.createKeyEvent(digit, false));
				keyboardReplies++;
			} else {
				const row = message.selectOptions.spans[index];
				const point = row.convertPointToScreen(new Point(18, Math.floor(row.frame.h / 2)));
				eventsInput.dispatchEvent(EventMgr.createMouseMotionEvent(point));
				eventsInput.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
				eventsInput.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
				mouseReplies++;
			}
			assert.equal(events.filter((event) => event.reply).length, priorReplies + 1);
		} else {
			const win = GetContinueWindow();
			const button = win?.getControl?.(0);
			if (!button) break;
			assert.ok(eventsInput.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true)));
			eventsInput.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
			keyboardSteps++;
		}
		pump();
		if (events.some((e) => e.type === "ended")) {
			ended = true;
			break;
		}
	}
	assert.ok(ended, "the conversation reached its natural end");
	assert.ok(keyboardSteps > 0, "Enter advanced the authored dialogue button");
	assert.ok(keyboardReplies > 0 && mouseReplies > 0, "digits and mouse clicks advance replies");
	assert.ok(!eng.gameControl.inDialog(), "DF_IN_DIALOG cleared");
	assert.equal(eng.dialogHandler.dlg, null);
	assert.equal(message.selectOptions, null, "the ended conversation clears the reply selector");
	assert.ok(
		events.some((e) => e.type === "line" && e.reply),
		"player reply lines emitted",
	);
	assert.ok(journal.entries.length > journal0, "a choice added a journal entry");
	assert.ok(imoen.InParty > 0, "the choice chain ran JoinParty — Imoen joined");
	assert.equal(eng.game.getPartySize(), 2, "party grew to 2");
	const dialogErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(dialogErrors, [], "no dialog-path ERROR logs (rule 12)");
});
