// r2114 — round 24's four audits (save/load, spellbook, worldmap travel, morale/death) ran
// 133,597 assertions. Morale/death and the save/load round trip produced **no** behaviour
// defect; the two confirmed ones and the one seam live here:
//   TRAVEL24-F1 (P3)  `MoveToNewArea` runs `CreateMovement` and *ignores its answer*
//                     (`GUIMACommon.py:34`; `GemRB_CreateMovement` is `Py_RETURN_NONE`), then
//                     always advances the clock and prints the journey line (`:36–57`). The port
//                     read the seam's `false` as "do not travel" and skipped both.
//   MEMO24-F1   (P4)  `Spellbook::MemorizeSpell`'s "can't memorise that many" refusal
//                     (`Spellbook.cpp:750–753`) was silent in a port whose only caller acts on
//                     `true`; rule 12 wants it named.
//   SAVELOAD24-F3 (P4) the "still loading" guard compared against the **process-wide**
//                     `core->GetGame()` holder, so a second engine in the same page made the
//                     first one's in-flight load throw. It now tests the boot closure's own
//                     lifetime (`close()`), which is what `Interface.cpp:2607–2609` is about.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { CREKnownSpell, IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/core/Spellbook.js";
import { moveToNewArea, setWorldMapControl } from "../src/GUIScripts/GUIMACommon.js";

// ---------------------------------------------------------------------------------------------
// TRAVEL24-F1 — the journey clock and message do not depend on CreateMovement's answer.
test("TRAVEL24-F1: a journey advances the clock even when CreateMovement answers false", () => {
	const calls = { movements: [], exec: [], display: [], tokens: new Map() };
	const control = {
		getDestinationArea: () => ({
			Destination: "AR0602",
			Entrance: "FROMMAP",
			Direction: 0,
			Distance: 5, // hours
		}),
	};
	setWorldMapControl(control);
	const svc = {
		getView: () => null, // no WIN_TOP, no PST map
		getGameString: () => "AR0601",
		CreateMovement: (...args) => {
			calls.movements.push(args);
			return false; // the seam could not prepare the area
		},
		executeString: (text) => calls.exec.push(text),
		SetToken: (name, value) => calls.tokens.set(name, value),
		getString: (ref) => `<${ref}>`,
		displayString: (ref) => calls.display.push(ref),
		gamePause: () => {},
		isPST: false,
	};
	moveToNewArea(svc);
	setWorldMapControl(null);
	assert.deepEqual(calls.movements, [["AR0602", "FROMMAP", 0]], "CreateMovement still ran");
	assert.deepEqual(calls.exec, ["AdvanceTime(1500)"], "5 hours × 300 seconds (:40)");
	assert.deepEqual(calls.display, [10689], "the journey line (:54)");
	assert.equal(calls.tokens.get("HOUR"), "5");
	// hours == 0 returns before the clock (:36–37) on both sides
	const sameArea = {
		getDestinationArea: () => ({ Destination: "AR0603", Entrance: "", Direction: 0, Distance: 0 }),
	};
	setWorldMapControl(sameArea);
	const zero = {
		...svc,
		executeString: (t) => calls.exec.push(t),
		displayString: (r) => calls.display.push(r),
	};
	calls.exec.length = 0;
	calls.display.length = 0;
	moveToNewArea(zero);
	setWorldMapControl(null);
	assert.deepEqual(calls.movements.at(-1), ["AR0603", "FROMMAP", 0], "the default entrance");
	assert.deepEqual(calls.exec, [], "a zero-hour route advances nothing");
	assert.deepEqual(calls.display, []);
});

// ---------------------------------------------------------------------------------------------
// MEMO24-F1 — the memorisation refusal is named.
const logLines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg?.owner === "Spellbook") logLines.push(String(msg.message ?? ""));
	},
	flush() {},
});
toggleLogging(true);

test("MEMO24-F1: a full spell level logs the refusal (rule-12 port addition)", () => {
	const book = new Spellbook();
	book.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
	const page = book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	page.SlotCountWithBonus = 1; // one slot only
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	let first;
	let second;
	try {
		first = book.memorizeSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD), false);
		second = book.memorizeSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD), false);
	} finally {
		setMainLogLevel(previous);
	}
	assert.equal(first, true, "the first copy fits");
	assert.equal(second, false, "the second is refused");
	assert.equal(
		logLines.filter((l) => l.includes("MemorizeSpell: SPWI112 has no free level-0 slot")).length,
		1,
		`one refusal, one line — got ${JSON.stringify(logLines)}`,
	);
});

// ---------------------------------------------------------------------------------------------
// SAVELOAD24-F3 — the active-load guard is per Interface, not per process.
test("SAVELOAD24-F3: the load guard tests this Interface, not the process-wide game holder", () => {
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const guard = boot.match(/function requireActiveLoad\(resource\) \{[\s\S]{0,400}?\n\t\}/);
	assert.ok(guard, "requireActiveLoad moved; re-derive this pin");
	assert.match(guard[0], /interfaceClosed/, "it reads the boot closure's own lifetime");
	assert.doesNotMatch(guard[0], /interfaceGetGame\(\)/, "not the process-wide core->GetGame()");
	assert.match(boot, /let interfaceClosed = false;/, "the flag exists per boot");
	assert.match(
		boot,
		/close\(\) \{\n\t\t\tif \(interfaceClosed\) return;\n\t\t\tinterfaceClosed = true;/,
	);
	// and the host closes the engine it is about to replace
	const host = readFileSync(new URL("../../../apps/game/main.js", import.meta.url), "utf8");
	assert.match(host, /window\.__grbBoot\?\.close\?\.\(\);/, "boot() closes the previous engine");
});
