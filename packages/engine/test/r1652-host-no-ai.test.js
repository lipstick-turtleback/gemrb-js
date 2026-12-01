// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISC-4 — the host must not make AI decisions. GemRB's creature decisions are
// entirely its BCS scripts (core/GameScript/*, Actor::RunScript); there is no
// idle-retaliation pass anywhere upstream. The browser host used to run one from the
// render loop: any hostile, non-party, script-less actor with a live LastAttacker got
// `generateActionDirect("NIDSpecial3()", attacker)` (rules 13/14 — an engine decision
// in the host, plus a per-tick map scan and a string compile per triggered actor).
// This pin keeps the stand-in out of the host.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const MAIN = new URL("../../../apps/game/main.js", import.meta.url).pathname;

test("the host runs no fallback AI pass", () => {
	const source = readFileSync(MAIN, "utf8");
	// The removed stand-in and its compile target.
	assert.equal(
		source.includes("NIDSpecial3"),
		false,
		"apps/game/main.js must not command NIDSpecial3() itself",
	);
	// A fallback-AI pass reads LastAttacker in the host; the engine's own script
	// objects live in GSUtils/Actor, never in the host render loop.
	const matches = source.match(/LastAttacker/g) ?? [];
	assert.equal(
		matches.length,
		0,
		`apps/game/main.js must not scan LastAttacker for an AI pass (found ${matches.length})`,
	);
});
