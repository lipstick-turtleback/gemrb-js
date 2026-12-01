// Wave-10 LOW batch 4 pins (round 1676): a negative Wait blocks like upstream instead of
// throwing out of the tick (W10-GS-2), DialogChoose tests the real message text area
// instead of a constant boolean seam (W10-GS-6), and EndDialog's two silent refusals are
// logged with the upstream FIXME restored (W10-GS-7).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { actionLinks } from "../src/core/GameScript/ScriptLinks.js";
import {
	addLogWriter,
	DialogHandler,
	getMainLogLevel,
	LogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/index.js";

/** Capture log lines (level + owner + message) for rule-12 assertions. */
function captureLog(lines) {
	toggleLogging(false, true);
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	return () => {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	};
}

const link = (name) => actionLinks.find(([n]) => n === name)[1];

// ── W10-GS-2: a negative wait blocks, it does not throw ─────────────────────

test("r1676 W10-GS-2: Wait(-1) leaves the action blocked and logs once (Actions.cpp:1076–1090)", () => {
	const released = [];
	const sender = {
		CurrentActionState: 0,
		releaseCurrentAction: () => released.push(1),
		svc: () => ({ defaultTicksPerSec: 15, ticksPerSec: 15 }),
	};
	const action = { int0Parameter: -1 };
	const lines = [];
	const stop = captureLog(lines);
	try {
		// upstream: state = -1*15 → non-zero → the action stays pending; the assert is inert
		link("wait")(sender, action);
		assert.equal(sender.CurrentActionState, -15, "the negative counter is kept");
		assert.deepEqual(released, [], "nothing released");
		// the next tick decrements through 0… no: -15 → -16, so it never reaches zero
		link("wait")(sender, action);
		assert.equal(sender.CurrentActionState, -16);
	} finally {
		stop();
	}
	assert.equal(lines.length, 1, "one warning, not one per tick");
	assert.match(lines[0], /^WARNING \[GameScript] Negative wait \(-15 ticks\)/);
});

test("r1676 W10-GS-2: Wait(2) still waits two ticks then releases (Actions.cpp:1076–1090)", () => {
	const released = [];
	const sender = {
		CurrentActionState: 0,
		releaseCurrentAction: () => released.push(1),
		svc: () => ({ defaultTicksPerSec: 1, ticksPerSec: 1 }),
	};
	const action = { int0Parameter: 2 };
	link("wait")(sender, action);
	assert.equal(sender.CurrentActionState, 2);
	link("wait")(sender, action);
	assert.equal(sender.CurrentActionState, 1);
	link("wait")(sender, action);
	assert.equal(sender.CurrentActionState, 0);
	assert.deepEqual(released, [1], "released exactly when the counter hits zero");
});

// ── W10-GS-6: the message-area bail-out tests the real control ──────────────

function mkHandler(logs) {
	const runtime = {
		log: (level, msg, owner) => logs.push(`${level} [${owner}] ${msg}`),
		hasFeature: () => false,
	};
	const handler = new DialogHandler({
		game: {},
		gameControl: {},
		runtime,
		loadDialog: () => null,
	});
	handler.ended = 0;
	handler.endDialog = () => handler.ended++;
	return handler;
}

test("r1676 W10-GS-6: DialogChoose uses getMessageTextArea, and the boolean seam is gone (DialogHandler.cpp:371–376)", () => {
	const logs = [];
	const h = mkHandler(logs);
	assert.equal(h.hasMessageArea, undefined, "the constant-true stand-in seam is deleted");
	// a real area was seen and then vanished → upstream's abort
	h.getMessageTextArea = () => ({});
	h.getSpeaker = () => ({});
	h.getTarget = () => ({});
	h.dialogChoose(-1); // sets sawMessageArea
	h.getMessageTextArea = () => null;
	const logs2 = [];
	h.runtime.log = (level, msg, owner) => logs2.push(`${level} [${owner}] ${msg}`);
	h.endDialog = () => (h.ended += 1);
	h.ended = 0;
	assert.equal(h.dialogChoose(-1), false);
	assert.equal(h.ended, 1, "the dialog ends");
	assert.deepEqual(logs2, ["error [DialogHandler] Dialog aborted???"]);
});

// ── W10-GS-7: EndDialog's refusals are logged, FIXME restored ───────────────

test("r1676 W10-GS-7: EndDialog without a dialog logs and returns (DialogHandler.cpp:133–135)", () => {
	const logs = [];
	const h = mkHandler(logs);
	h.dlg = null;
	h.endDialog = DialogHandler.prototype.endDialog.bind(h); // the real method, not the spy
	h.endDialog(true);
	assert.deepEqual(logs, ["debug [DialogHandler] EndDialog without a dialog, nothing to do"]);
});

test("r1676 W10-GS-7: EndDialog(try to break) refuses on DF_UNBREAKABLE and says so (DialogHandler.cpp:137–140)", () => {
	const logs = [];
	const h = mkHandler(logs);
	h.dlg = { Flags: 0 };
	let cleared = 0;
	h.gameControl = { getDialogueFlags: () => 1 /* DF_IN_DIALOG */ | 4 /* DF_UNBREAKABLE */ };
	h.getMessageTextArea = () => ({ clearSelectOptions: () => cleared++ });
	h.endDialog = DialogHandler.prototype.endDialog.bind(h);
	h.endDialog(true);
	assert.equal(cleared, 0, "the refusal returns before touching the text area");
	assert.deepEqual(logs, ["debug [DialogHandler] EndDialog(try to break) refused: DF_UNBREAKABLE"]);
});
