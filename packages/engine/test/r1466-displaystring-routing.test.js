// SPDX-License-Identifier: GPL-2.0-or-later
// DisplayMessage::DisplayString(text, color, target) (core/DisplayMessage.cpp:207–231)
// routes a line through four sinks: the inline-console Label ("MsgSys", 1), the
// inventory TextArea ("MsgSys", 1), the message TextArea ("MsgSys", 0) and only
// then overhead text. The port jumped straight to a host sink, so `GetMessageLabel`
// (Interface.cpp:3024–3027) and the textarea branch had no caller at all.

import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { bootEngine, GUIColors, getDisplayMessage, viewAddAlias } from "@gemrb-js/engine";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { DisplayMessage, format } from "../src/core/DisplayMessage.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";

const ORANGE = new Color(0xff, 0x80, 0x00, 0xff);

/** A `Label` that records what DisplayString does to it (instanceof Label holds). */
function labelStub() {
	const stub = Object.assign(Object.create(Label.prototype), {
		visible: true,
		colors: null,
		text: "",
		scriptingRefs: [], // View.h:71 — assignScriptingRef registers into it
	});
	stub.isVisible = () => stub.visible;
	stub.setColors = (fg, bg) => {
		stub.colors = [fg, bg];
	};
	stub.setText = (t) => {
		stub.text = String(t);
	};
	return stub;
}

/** A `TextArea` that records setText/appended text (instanceof TextArea holds). */
function textAreaStub() {
	const stub = Object.assign(Object.create(TextArea.prototype), {
		visible: true,
		setCalls: [],
		appended: [],
		scriptingRefs: [],
	});
	stub.isVisible = () => stub.visible;
	stub.setText = (t) => {
		stub.setCalls.push(String(t));
	};
	stub.appendText = (t) => {
		stub.appended.push(String(t));
	};
	return stub;
}

test("DisplayString picks Label → TextArea(1) → TextArea(0) → target.overHead (DisplayMessage.cpp:207–231)", () => {
	const markup = [];
	const emitted = [];
	const label = labelStub();
	const ta1 = textAreaStub();
	const ta0 = textAreaStub();
	const services = {
		loadTable: () => null,
		getColor: () => ORANGE,
		displayMarkup: (t) => markup.push(t),
		displayMessage: (t, c, target) => emitted.push([t, c, target]),
		getMessageLabel: () => label,
		getMessageTextArea: (which) => (which === 1 ? ta1 : ta0),
	};
	const dm = new DisplayMessage(services);
	const expected = format(ORANGE, "hello");

	// 1. the inline console label wins while it is visible (:209–214)
	dm.displayString("hello", ORANGE);
	assert.equal(label.colors?.[0], ORANGE);
	assert.equal(label.colors?.[1], ColorBlack, "SetColors(color, ColorBlack)");
	assert.equal(label.text, "hello", "the label gets the raw text, not markup");
	assert.deepEqual(ta0.appended, [], "no textarea touch while the label shows");
	assert.deepEqual(emitted, []);

	// 2. a hidden label falls through to the inventory textarea (:216–222)
	label.visible = false;
	dm.displayString("hello", ORANGE);
	assert.deepEqual(ta1.setCalls, [expected], "SetText with the [p][color] markup");
	assert.deepEqual(ta0.appended, []);

	// 3. an invisible TextArea(1) falls through to the message textarea, which has
	//    no visibility test upstream (:224–228)
	ta1.visible = false;
	dm.displayString("hello", ORANGE);
	assert.deepEqual(markup, [expected], "DisplayMarkupString appends the markup");
	assert.deepEqual(emitted, [], "the host sink is never reached while a MsgSys exists");

	// 4. no message window at all → the host projection (documented interim deviation)
	services.getMessageLabel = () => null;
	services.getMessageTextArea = () => null;
	const target = {
		overHead: {
			text: "",
			setText(t) {
				this.text = t;
			},
		},
	};
	dm.displayString("hello", ORANGE, target);
	assert.deepEqual(emitted, [["hello", ORANGE, target]]);
	// r1650 W10-UIC-3: the sink observes, it never replaces the engine's own
	// overhead state (DisplayMessage.cpp:229–231 always writes it)
	assert.equal(target.overHead.text, "hello", "overHead is written before the sink runs");

	// 5. and without the sink the line is still overhead text (:229–231)
	services.displayMessage = null;
	target.overHead.text = "";
	dm.displayString("hello", ORANGE, target);
	assert.equal(target.overHead.text, "hello");
	assert.equal(markup.length, 1, "the overhead path never reaches DisplayMarkupString");
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} boot wires the MsgSys label/textarea seams for DisplayString`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const gamePath = gameFolder(`${install}/`);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path.normalize(gamePath)),
			compression: nodeCompression,
			config: { gamePath: path.normalize(gamePath) },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const dm = getDisplayMessage();
		assert.ok(dm, "core->GetDisplayMessage is the boot DisplayMessage");
		const color = dm.getColor(GUIColors.XPCHANGE);
		const expected = format(color, "engine line");

		// Nothing is aliased before the authored message window loads, so the interim
		// host projection still sees the line.
		const emitted = [];
		const hostSink = dm.services.displayMessage;
		dm.services.displayMessage = (text) => emitted.push(text);
		try {
			assert.equal(dm.services.getMessageLabel(), null);
			assert.equal(dm.services.getMessageTextArea(0), null);
			dm.displayString("engine line", color);
			assert.deepEqual(emitted, ["engine line"]);

			// MessageWindow.py:34 aliases the log control as MsgSys:0.
			const ta = textAreaStub();
			viewAddAlias(ta, "MsgSys", 0, true);
			assert.equal(dm.services.getMessageTextArea(0), ta);
			assert.equal(
				dm.services.getMessageLabel(),
				null,
				"a TextArea is not a Label (GetControl cast)",
			);

			dm.displayString("engine line", color);
			assert.deepEqual(ta.appended, [expected], "the MsgSys log control receives the markup");
			assert.equal(emitted.length, 1, "the host sink is no longer the display path");

			// GetMessageTextArea(1) and GetMessageLabel both address "MsgSys",1 — the
			// class decides which one resolves (Interface.cpp:3024–3031).
			viewAddAlias(ta, "MsgSys", 1, true);
			assert.equal(dm.services.getMessageTextArea(1), ta);
			assert.equal(dm.services.getMessageLabel(), null);
			dm.displayString("engine line", color);
			assert.deepEqual(ta.setCalls, [expected], "the inventory textarea takes over while visible");

			const label = labelStub();
			viewAddAlias(label, "MsgSys", 1, true);
			assert.equal(dm.services.getMessageLabel(), label);
			assert.equal(dm.services.getMessageTextArea(1), null, "a Label is not a TextArea");
			dm.displayString("engine line", color);
			assert.equal(label.text, "engine line");
			assert.equal(label.colors?.[1]?.a, 255, "SetColors received the black background");
		} finally {
			dm.services.displayMessage = hostSink;
		}
	});
}
