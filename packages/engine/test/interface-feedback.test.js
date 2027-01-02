// Interface::FeedbackLevel/SetFeedbackLevel/HasFeedback (Interface.cpp:3045–3054,
// Interface.h:704) driven by Actor::UpdateActorConfig (Actor.cpp:1577–1578), plus
// GameControl::SetCutSceneMode's cursor feedback through the canonical WindowManager.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { feedbackLevelOf } from "../src/boot.js";
import { GameControl, ScreenFlags } from "../src/core/GUI/GameControl.js";
import { CursorFeedback } from "../src/core/GUI/WindowManager.js";
import { getConfig, hasFeedback, setConfig, setFeedbackLevel } from "../src/core/Interface.js";
import { updateActorConfig } from "../src/core/Scriptable/Actor.js";

test("HasFeedback gates on the FeedbackLevel bitfield (:3040–3043)", () => {
	setFeedbackLevel(0);
	assert.equal(hasFeedback(2 /* FT_COMBAT */), false);
	setFeedbackLevel(126);
	assert.equal(hasFeedback(2), true);
	assert.equal(hasFeedback(32 /* FT_MISC */), true);
	setFeedbackLevel(2);
	assert.equal(hasFeedback(32), false);
	setFeedbackLevel(0);
});

test("UpdateActorConfig writes the store from the dictionary (:1574–1575)", () => {
	setFeedbackLevel(0);
	updateActorConfig({
		getDictionaryValue: (name, def) => (name === "Effect Text Level" ? 126 : def),
	});
	assert.equal(hasFeedback(8 /* FT_STATES */), true);
	updateActorConfig({ getDictionaryValue: (_n, d) => d }); // missing → default 0
	assert.equal(hasFeedback(8), false);
});

test("the config store is canonical core->config (Interface.h:333)", () => {
	setConfig(null);
	assert.equal(getConfig(), null);
	setConfig({ MouseFeedback: 3, CapFPS: 30 });
	assert.equal(getConfig().MouseFeedback, 3);
});

test("SetCutSceneMode takes cursor feedback down/up via WindowManager (:2695–2708)", () => {
	setConfig({ MouseFeedback: CursorFeedback.MOUSE_NO_TOOLTIPS });
	const wm = {
		cursorFeedback: CursorFeedback.MOUSE_ALL,
		setCursorFeedback(f) {
			const o = this.cursorFeedback;
			this.cursorFeedback = f;
			return o;
		},
	};
	const gc = new GameControl(new Region(), { windowManager: wm });
	gc.setCutSceneMode(true);
	assert.equal(wm.cursorFeedback, CursorFeedback.MOUSE_NONE);
	assert.ok(gc.screenFlags & (1 << ScreenFlags.Cutscene));
	gc.setCutSceneMode(false);
	assert.equal(wm.cursorFeedback, CursorFeedback.MOUSE_NO_TOOLTIPS); // restored from config
	assert.equal(gc.screenFlags & (1 << ScreenFlags.Cutscene), 0);
	setConfig(null);
});

test("IWD2 tells of casts although its settings do not know that switch (CASTTEXT-1)", () => {
	assert.equal(feedbackLevelOf("iwd2", 62), 126);
	assert.equal(feedbackLevelOf("bg2", 62), 62);
	assert.equal(feedbackLevelOf("iwd2"), 64);
});
