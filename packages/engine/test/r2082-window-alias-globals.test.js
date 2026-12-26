// r2082 pins: FA-42 — the HUD's window globals are upstream's view aliases, not facade names.
//
// MessageWindow.py never holds `optionsWin`/`portraitWin`/`actionsWin`: it *creates* the panes in
// OnLoad (:44–63) and everywhere else reads them back through `GemRB.GetView("OPTWIN"/"ACTWIN"/
// "PORTWIN")` (:144–152, :222–225, :81–82), comparing window **ids** rather than objects (:144).
// GUIOPTControls.py does the same for its context help (`GemRB.GetView("OPTHELP")`, :36,:88,:159).
// The port read six invented facade properties (`optionsWin`, `portraitWin`, `actionsWin`,
// `helpControl`, `pack`, `onPaneChange`) — all undefined on a real boot, so the side panes never
// minimized and the options help never wrote a word.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	Button,
	bindMessageWindow,
	ControlAction,
	createWindowFromChu,
	extToType,
	GS,
	parseChu,
	TextArea,
	WindowManager,
} from "@gemrb-js/engine";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { optBuddyLabel, optHelpText } from "../src/GUIScripts/GUIOPTControls.js";
import * as MessageWindow from "../src/GUIScripts/MessageWindow.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
const PACK = "GUIW13";

/** Boots BG2:EE, mounts GUIW13's four HUD windows and registers their aliases. */
async function hud() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	const chu = parseChu(eng.scheduler.getBytesSync(PACK, extToType("chu")), PACK);
	const manager = new WindowManager();
	const load = (id) =>
		createWindowFromChu(
			chu,
			chu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: eng.getString,
				getFont: eng.cache.peekBamFont,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
			},
		);
	const msg = load(12);
	const options = load(0);
	const portraits = load(1);
	const actions = load(3);
	assert.ok(msg && options && portraits && actions, `GUIW13 authors the four HUD windows`);
	// MessageWindow.py:44–63 registers these itself; the harness mounts the CHU HUD, so it
	// stands in for that half (the same deviation the host carries, decisions.md r2082).
	viewAddAlias(options, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(portraits, "PORTWIN", 0, true);
	const svc = eng.guiScriptSvc();
	const binding = bindMessageWindow(msg, {
		game: eng.game,
		hasResource: svc.hasResource,
		getImage: svc.getImage,
		getSprite: (...args) => svc.getSprite(...args),
		isAnyEE: true,
		getWindowPack: () => PACK,
		GetView: (name, id = 0) => svc.getView(name, id),
	});
	assert.ok(binding);
	return { eng, svc, msg, options, portraits, actions, binding };
}

test("WIN-1: ToggleWindowMinimize finds OPTWIN by alias and drives the ACTWIN clock", {
	skip,
}, async () => {
	const { eng, options, portraits, actions, binding } = await hud();
	// BG2:EE's GUIW13 action bar stops at control 63 by way of 0..11, so the clock control
	// MessageWindow.py:151 addresses is authored by the *classic* pack; mount one so the law
	// is exercised rather than skipped (GetControl(62) answering null is upstream's `if`).
	const clock = new Button(new Region(0, 0, 40, 20));
	clock.controlId = 62;
	actions.addSubview(clock);
	// MessageWindow.py:144–145 — key == GetView("OPTWIN").ID → ToggleActionbarClock(not maximize).
	binding.toggleMinimize(options, GS.OPTIONPANE);
	assert.equal(options.frame.h, 5, ":133–135 minimizes the options pane to its 5-px strip");
	// :145 ToggleActionbarClock(not maximize): the clock lives *under* the pane, so collapsing
	// the pane to its strip uncovers it and restoring the pane covers it again.
	assert.equal(clock.isVisible(), true, ":148–152 shows the clock once the pane is a strip");
	assert.ok(eng.game.controlStatus & GS.OPTIONPANE, ":140–141 the pane flag is stored");
	binding.toggleMinimize(options, GS.OPTIONPANE);
	assert.equal(clock.isVisible(), false, "restoring the pane hides the clock again");
	assert.equal(eng.game.controlStatus & GS.OPTIONPANE, 0);

	// :222–225 — init reads the two panes back through PORTWIN/OPTWIN, not through a seam.
	eng.game.controlStatus = GS.PORTRAITPANE;
	MessageWindow.updateControlStatus(true);
	assert.equal(portraits.frame.h, 5, "GS_PORTRAITPANE minimizes PORTWIN on init");
});

test("WIN-2: ToggleMenuWindow (the keymap row) minimizes the alias'd OPTWIN", {
	skip,
}, async () => {
	const { options } = await hud();
	// MessageWindow.py:81–82 — ToggleWindowMinimize(GemRB.GetView("OPTWIN"), GS_OPTIONPANE).
	MessageWindow.toggleMenuWindow();
	assert.equal(options.frame.h, 5);
	MessageWindow.toggleMenuWindow();
	assert.ok(options.frame.h > 5, "the second call restores the authored height");
});

test("WIN-3: the options help textarea is the OPTHELP alias, not a facade name", {
	skip,
}, async () => {
	const { eng, svc, options } = await hud();
	// GUIOPT.py:138 OptHelpText(33, 18038); EE's GUIOPT window id 0 stops at 13, so the
	// authored textarea/label pair is mounted here for the law's sake.
	const text = new TextArea(new Region(0, 0, 300, 40), eng.cache.peekBamFont("NORMAL"));
	text.controlId = 33;
	options.addSubview(text);
	assert.equal(optHelpText(options, svc, 33, 18038), text);
	// GUIOPTControls.py:139 — the textarea is aliased, so :159's GetView finds it.
	assert.equal(svc.GetView("OPTHELP"), text);
	assert.equal(text.text, eng.getString(18038), ":138 writes the page's default help");

	// :164 (BG2 has no hover path) — the buddy label's click writes the focused text.
	const buddy = new Button(new Region(0, 0, 40, 20));
	buddy.controlId = 31;
	options.addSubview(buddy);
	assert.equal(optBuddyLabel(options, svc, 31, null, "Focused help", "Default help"), buddy);
	buddy.performAction(ControlAction.Click);
	assert.equal(svc.GetView("OPTHELP").text, "Focused help", "the click lands through the alias");
});
