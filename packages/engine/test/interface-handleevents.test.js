// Interface::HandleEvents (Interface.cpp:716–806): slice order, the window
// gates (PORTWIN/ACTWIN), the CONTROL-before-clear + early return (:746–755),
// and RESETTARGET deferring TARGETMODE to the next frame (:788–793).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import {
	ControlStatus,
	EventFlags,
	getEventFlag,
	handleEvents,
	setEventFlag,
	setEventFlagValue,
} from "../src/core/Interface.js";

function harness(flags, extra = {}) {
	setEventFlagValue(0); // the canonical store is process-wide; start clean
	const calls = [];
	const gc = {
		resetTargetMode: () => calls.push("reset-target"),
		updateTargetMode: () => calls.push("update-target"),
	};
	const game = {
		controlStatus: 0,
		setControlStatus(flag, op) {
			this.controlStatus = op === BitOp.OR ? this.controlStatus | flag : this.controlStatus & ~flag;
		},
	};
	const seams = {
		game,
		gameControl: gc,
		runGUI: (m, f, svc) => calls.push(`${m}.${f}:${svc === undefined ? "none" : svc}`),
		getWindow: extra.getWindow ?? (() => null),
		...extra,
	};
	setEventFlag(flags);
	return { calls, seams, game };
}

test("SELECTION and UPDATEANIM run without windows (:718–726)", () => {
	const h = harness(EventFlags.SELECTION | EventFlags.UPDATEANIM);
	handleEvents(h.seams);
	assert.deepEqual(h.calls, [
		"GUICommonWindows.SelectionChanged:false",
		"GUICommonWindows.UpdateAnimation:false",
	]);
	assert.equal(getEventFlag(), 0);
});

test("PORTRAIT and ACTION are gated on their windows (:728–744)", () => {
	const h = harness(EventFlags.PORTRAIT | EventFlags.ACTION);
	handleEvents(h.seams); // no windows → flags cleared, no scripts
	assert.deepEqual(h.calls, []);
	assert.equal(getEventFlag(), 0);
	setEventFlag(EventFlags.PORTRAIT | EventFlags.ACTION);
	const h2 = harness(EventFlags.PORTRAIT | EventFlags.ACTION, {
		getWindow: (_i, n) => (n === "PORTWIN" ? {} : null),
	});
	handleEvents(h2.seams);
	assert.deepEqual(h2.calls, ["PortraitWindow.UpdatePortraitWindow:true"]);
});

test("CONTROL toggles HIDE_CUT before clearing, then returns (:746–755)", () => {
	setEventFlag(EventFlags.CONTROL | EventFlags.SHOWMAP);
	const h = harness(EventFlags.CONTROL | EventFlags.SHOWMAP);
	handleEvents(h.seams);
	assert.deepEqual(h.calls, ["MessageWindow.UpdateControlStatus:none"]);
	assert.equal(getEventFlag() & EventFlags.CONTROL, 0);
	assert.equal(getEventFlag() & EventFlags.SHOWMAP, EventFlags.SHOWMAP); // not reached: return
	assert.equal(h.game.controlStatus & ControlStatus.HIDEGUI, 0); // CS_HIDEGUI cleared → chrome visible
});

test("CONTROL hides chrome when CS_HIDEGUI is set", () => {
	setEventFlag(EventFlags.CONTROL);
	const h = harness(EventFlags.CONTROL);
	h.game.controlStatus = ControlStatus.HIDEGUI;
	handleEvents(h.seams);
	assert.equal(h.game.controlStatus & ControlStatus.HIDEGUI, ControlStatus.HIDEGUI);
});

test("RESETTARGET defers TARGETMODE to the next frame (:788–799)", () => {
	setEventFlag(EventFlags.RESETTARGET);
	const h = harness(EventFlags.RESETTARGET);
	handleEvents(h.seams);
	assert.deepEqual(h.calls, ["reset-target"]);
	assert.equal(getEventFlag(), EventFlags.TARGETMODE); // raised, not consumed this frame
	handleEvents(h.seams);
	assert.deepEqual(h.calls, ["reset-target", "update-target"]);
	assert.equal(getEventFlag(), 0);
});

test("TEXTSCREEN sets cursor feedback (:802–805)", () => {
	setEventFlag(EventFlags.TEXTSCREEN);
	const h = harness(EventFlags.TEXTSCREEN, {
		cursorFeedback: (v) => h.calls.push(`feedback:${v}`),
	});
	handleEvents(h.seams);
	// No config bound here → InterfaceConfig's MouseFeedback default, 0 = MOUSE_ALL
	// (InterfaceConfig.h:78). The old fallback was 3 = MOUSE_NONE, which hid the
	// cursor (r1463).
	assert.deepEqual(h.calls, ["feedback:0", "TextScreen.StartTextScreen:none"]);
	assert.equal(getEventFlag(), 0);
});
