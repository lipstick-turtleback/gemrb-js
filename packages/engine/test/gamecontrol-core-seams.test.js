// SPDX-License-Identifier: GPL-2.0-or-later
// GameControl paths that used to ride unwired hooks: the enemy injured string
// (GameControl.cpp:1236–1257), the dialog arrow-key scroll of the message window
// (:728–733) and the controller / float-menu RunFunction calls (:2176,2495–2497).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ControllerButton, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { setGetStringSeams, setGuiScriptEngine } from "../src/core/Interface.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { HCStrings } from "../src/includes/strrefs.js";

function tooltipFor(hp, maxhp, { ea = IE.EA_ENEMY, hasUninjured = true } = {}) {
	const actor = {
		InParty: 0,
		getStat: (stat) =>
			({ [IE.IE_EA]: ea, [IE.IE_HITPOINTS]: hp, [IE.IE_MAXHITPOINTS]: maxhp })[stat] ?? 0,
		getDefaultName: () => "Ogre",
		isInvisibleTo: () => false,
	};
	const ctx = {
		currentArea: () => ({ isVisible: () => true, getActorAt: () => actor }),
		gameMousePos: () => ({ x: 0, y: 0 }),
		services: {
			hasFeature: () => false,
			displaymsg: {
				hasStringReference: () => hasUninjured,
				getStringReference: (idx) => idx, // HCStrings index stands in for the strref
			},
		},
	};
	return GameControl.prototype.tooltipText.call(ctx);
}

test("enemy tooltips append the injured string for the HP band", () => {
	setGetStringSeams({ getStringFrom: (ref) => `str${ref}` }); // core->GetString
	const band = (hp) => tooltipFor(hp, 100).split("\n")[1];
	try {
		assert.deepEqual(
			[100, 80, 60, 40, 10].map(band),
			[
				HCStrings.Uninjured,
				HCStrings.Injured1,
				HCStrings.Injured2,
				HCStrings.Injured3,
				HCStrings.Injured4,
			].map((i) => `str${i}`),
		);
		// "Barely injured" of IWD2 ends with a line break, which made the tooltip a line too high (TIPBREAK-1)
		setGetStringSeams({ getStringFrom: () => "Barely injured\r\n" });
		assert.equal(tooltipFor(80, 100), "Ogre\nBarely injured");
	} finally {
		setGetStringSeams(null);
	}
	assert.equal(tooltipFor(100, 100).split("\n")[0], "Ogre");
	assert.equal(tooltipFor(50, 100, { ea: IE.EA_NEUTRAL }), "Ogre", "neutrals show no state");
	assert.equal(tooltipFor(50, 100, { hasUninjured: false }), "Ogre", "games without the strings");
});

test("arrow keys scroll the MsgSys text area while in dialog", () => {
	const ta = new TextArea(new Region(0, 0, 100, 40));
	const scrolled = [];
	ta.lineHeight = () => 12;
	ta.scrollDelta = (p) => scrolled.push(p.y);
	viewAddAlias(ta, "MsgSys", 0, true);
	try {
		const gc = Object.create(GameControl.prototype);
		gc.services = { game: null };
		gc.inDialog = () => true;
		gc.onKeyPress({ keycode: GEM_KEY.UP }, 0);
		gc.onKeyPress({ keycode: GEM_KEY.DOWN }, 0);
		assert.deepEqual(scrolled, [12, -12], "one line up, one line down");
	} finally {
		const ref = ScriptEngine.getScriptingRef("MsgSys", 0);
		ref?.getObject().removeScriptingRef(ref);
	}
});

test("controller Y/X run the GUIINV/GUIMA toggles through the GUI script engine", () => {
	const calls = [];
	setGuiScriptEngine({ runFunction: (...args) => (calls.push(args), true) });
	try {
		const gc = Object.create(GameControl.prototype);
		gc.services = {};
		// ce.button is the numeric ControllerButton (EventMgr.h:70–86); the old pin used
		// the strings "Y"/"X", which the switch could never match (GameControl.cpp:2524–2537).
		assert.equal(gc.onControllerButtonDown({ button: ControllerButton.Y }), true);
		assert.equal(gc.onControllerButtonDown({ button: ControllerButton.X }), true);
		assert.deepEqual(
			calls.map(([m, f]) => `${m}.${f}`),
			["GUIINV.ToggleInventoryWindow", "GUIMA.ToggleMapWindow"],
		);
	} finally {
		setGuiScriptEngine(null);
	}
});
