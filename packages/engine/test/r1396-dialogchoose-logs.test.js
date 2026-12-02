// r1396 — fidelity/rule-12: DialogChoose's three bail-outs now log upstream's distinct
// messages (DialogHandler.cpp:372–390): "Dialog aborted???" (no message area),
// "Speaker gone???" and "Target gone???" — the port had one combined message that hid
// which check failed. Each still ends the dialog and returns false.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { DialogHandler } from "../src/core/DialogHandler.js";

function mkHandler(logs) {
	const runtime = {
		log: (level, msg, owner) => logs.push(`${level} [${owner}] ${msg}`),
		hasFeature: () => false,
		journal: null,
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

test("r1396 dialogChoose: a vanished message area logs 'Dialog aborted???' (DialogHandler.cpp:373)", () => {
	const logs = [];
	const h = mkHandler(logs);
	// DialogHandler.cpp:371–376 tests the real message text area (w10 GS-6: the boolean
	// `hasMessageArea` seam is gone). With no area *ever* seen the port runs headless; a
	// window that was there and disappeared is upstream's abort.
	h.getMessageTextArea = () => null;
	h.sawMessageArea = true;
	h.getSpeaker = () => ({});
	h.getTarget = () => ({});
	assert.equal(h.dialogChoose(-1), false);
	assert.equal(h.ended, 1);
	assert.ok(
		logs.some((l) => l === "error [DialogHandler] Dialog aborted???"),
		`got: ${JSON.stringify(logs)}`,
	);
});

test("r1396 dialogChoose: a headless boot logs the interim warning instead of aborting (w10 GS-6)", () => {
	const logs = [];
	const h = mkHandler(logs);
	h.getMessageTextArea = () => null; // no MsgSys window yet
	h.getSpeaker = () => ({});
	h.getTarget = () => ({});
	assert.equal(h.dialogChoose(-1), false, "no state to present");
	assert.ok(
		!logs.some((l) => l === "error [DialogHandler] Dialog aborted???"),
		"the message-area check did not abort the dialog",
	);
	assert.ok(
		logs.some(
			(l) => l === "warning [DialogHandler] DialogChoose without a message text area (headless)",
		),
		`got: ${JSON.stringify(logs)}`,
	);
});

test("r1396 dialogChoose: missing speaker/target log 'Speaker gone???'/'Target gone???' (:380/:387)", () => {
	const logs = [];
	const h = mkHandler(logs);
	h.getMessageTextArea = () => ({});
	h.getSpeaker = () => null;
	h.getTarget = () => ({});
	assert.equal(h.dialogChoose(-1), false);
	assert.ok(
		logs.some((l) => l === "error [DialogHandler] Speaker gone???"),
		`got: ${JSON.stringify(logs)}`,
	);

	const logs2 = [];
	const h2 = mkHandler(logs2);
	h2.getMessageTextArea = () => ({});
	h2.getSpeaker = () => ({});
	h2.getTarget = () => null;
	assert.equal(h2.dialogChoose(-1), false);
	assert.equal(h2.ended, 1);
	assert.ok(
		logs2.some((l) => l === "error [DialogHandler] Target gone???"),
		`got: ${JSON.stringify(logs2)}`,
	);
	// the distinct messages must not be the old combined one
	assert.ok(!logs2.some((l) => l.includes("missing message area or participant")));
});
