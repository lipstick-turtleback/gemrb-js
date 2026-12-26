// SPDX-License-Identifier: GPL-2.0-or-later
// r1946 — the trap-detection laws read during LB-1's second file (Highlightable.cpp:259–268):
//   - SetTrapDetected is a no-op when the value does not change; 0 → 1 plays
//     DS_FOUNDSECRET (defsounds.h:27) and asks for the TRAP autopause; 1 → 0 is silent.
//   - A host without the `autopauseTrap` seam still detects the trap and logs the skip.
//   - VisibleTrap (Highlightable.cpp:248–256) needs Trapped + CanDetectTrap + a script,
//     and then `seeAll || TrapDetected`.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { setAudioPlayback } from "../src/core/Interface.js";
import { Highlightable } from "../src/core/Scriptable/Highlightable.js";

const DS_FOUNDSECRET = 10; // defsounds.h:27

function mkH(services = {}) {
	const h = new Highlightable();
	h.services = services;
	h.Scripts = ["trap"];
	return h;
}

function withAudio(events) {
	setAudioPlayback({
		playDefaultSound: (id) => events.push({ kind: "sound", id }),
	});
}

test("r1946 SetTrapDetected: unchanged value is a no-op (Highlightable.cpp:259–268)", () => {
	const events = [];
	withAudio(events);
	const h = mkH({ autopauseTrap: () => events.push({ kind: "autopause" }) });
	h.TrapDetected = 0;
	h.setTrapDetected(0);
	assert.deepEqual(events, [], "no sound, no autopause, no change");
	assert.equal(h.TrapDetected, 0);
});

test("r1946 SetTrapDetected: 0 → 1 sounds the found-secret and asks for the TRAP autopause (Highlightable.cpp:264–267)", () => {
	const events = [];
	withAudio(events);
	const h = mkH({ autopauseTrap: (target) => events.push({ kind: "autopause", target }) });
	h.setTrapDetected(1);
	assert.equal(h.TrapDetected, 1);
	assert.deepEqual(events, [
		{ kind: "sound", id: DS_FOUNDSECRET },
		{ kind: "autopause", target: h },
	]);
});

test("r1946 SetTrapDetected: 1 → 0 clears the flag silently (Highlightable.cpp:263–264)", () => {
	const events = [];
	withAudio(events);
	const h = mkH({ autopauseTrap: () => events.push({ kind: "autopause" }) });
	h.TrapDetected = 1;
	h.setTrapDetected(0);
	assert.equal(h.TrapDetected, 0);
	assert.deepEqual(events, [], "only the `if (TrapDetected)` arm fires sound/autopause");
});

let trapLogs = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "Highlightable") trapLogs.push(msg.message);
	},
	flush() {},
});

test("r1946 SetTrapDetected: a missing autopause seam still detects, and says so (rule 12)", () => {
	const events = [];
	withAudio(events);
	trapLogs = [];
	const h = mkH({});
	h.setTrapDetected(1);
	assert.equal(h.TrapDetected, 1, "detection happens regardless of the seam");
	assert.deepEqual(events, [{ kind: "sound", id: DS_FOUNDSECRET }], "the sound still plays");
	assert.match(
		trapLogs.join("\n"),
		/no autopauseTrap seam; TRAP autopause skipped/,
		"the skipped autopause is logged, not silent",
	);
});

test("r1946 VisibleTrap: Trapped + CanDetectTrap + a script, then seeAll || TrapDetected (Highlightable.cpp:248–256)", () => {
	const h = mkH({});
	h.Trapped = 0;
	assert.equal(h.visibleTrap(true), false, "not trapped");
	h.Trapped = 1;
	assert.equal(h.visibleTrap(true), true, "seeAll bypasses TrapDetected");
	assert.equal(h.visibleTrap(false), false, "undetected traps stay invisible");
	h.TrapDetected = 1;
	assert.equal(h.visibleTrap(false), true);
	h.Scripts = [];
	assert.equal(h.visibleTrap(true), false, "no script, no trap behaviour");
});
