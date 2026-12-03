// r1343 — dialogue-choice revalidation against the retail BG2:EE disc (P0 "dialogue
// choice polish"): the authored Imoen10 tree in EE AR0602 opens, trigger-filtered
// options are offered, and walking the choices to the natural end has observable
// consequences — reply lines, journal entries, Imoen joining the party (InParty),
// and a clean DF_IN_DIALOG teardown. Mirrors boot-dialog.test.js (demo) with the EE
// game folder. SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { CHUImporter, composeAreaView, EventMgr, GEM_KEY } from "@grb/engine";
import { bootEngine } from "../src/boot.js";
import { DF_IN_DIALOG } from "../src/core/DialogFlags.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { GetContinueWindow } from "../src/GUIScripts/GUIWORLD.js";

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
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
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
	const pump = (ticks = 60) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
			eng.updateDialogBehaviour();
		}
	};
	return { eng, map, pc, imoen, events, eventsInput, pump };
}

test("r1343 EE: Imoen10 dialog opens with state line + trigger-filtered options (BG2:EE disc)", {
	skip,
}, async () => {
	const errors = [];
	const { eng, pc, imoen, events, pump } = await bootDialogArenaEE(errors);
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
}, async () => {
	const errors = [];
	const { eng, pc, imoen, events, eventsInput, pump } = await bootDialogArenaEE(errors);
	eng.tryToTalk(pc, imoen);
	pump();
	const journal = eng.scriptRuntime.journal;
	const journal0 = journal.entries.length;
	// Walk the tree: prefer a numbered player option when offered (NextDialogState
	// hides the continue button while options are up), else click continue/end.
	let ended = false;
	let keyboardSteps = 0;
	for (let i = 0; i < 12 && eng.gameControl.inDialog(); i++) {
		const options = events.filter((e) => e.type === "options").pop();
		if (options && options.options.length > 0) {
			eng.chooseDialogOption(0);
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
	assert.ok(!eng.gameControl.inDialog(), "DF_IN_DIALOG cleared");
	assert.equal(eng.dialogHandler.dlg, null);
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
