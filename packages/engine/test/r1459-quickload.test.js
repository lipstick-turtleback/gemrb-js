// r1459 — GUILOAD.GetQuickLoadSlot / QuickLoadPressed (GUILOAD.py:154–175): the
// keymap.2da `Quick_Load` row was ported nowhere, so the hotkey only reached boot's
// "keymap function GUILOAD.QuickLoadPressed has no port consumer" warning. Pins the
// slot-selection law (SaveID 1 first, else the second slot when its SaveID > 1), the
// start-load → LoadGame → EnterGame seam order, its rule-12 refusal log, and that
// boot's keymap dispatch now consumes the row (host seam first, engine law second).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { getQuickLoadSlot, quickLoadPressed, StartLoadScreen } from "../src/index.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, event() {}, getLevel: () => 0 };

/** A SaveGame stand-in: GUILOAD only asks GetSaveID (SaveGame.h:30–37). */
const save = (id) => ({ getSaveID: () => id, name: `save-${id}` });

function capture(fn) {
	const lines = [];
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
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

// ── GetQuickLoadSlot (GUILOAD.py:154–167) ───────────────────────────────────

test("r1459 GetQuickLoadSlot returns the SaveID-1 quicksave, not the first slot (GUILOAD.py:162–165)", () => {
	const saves = [save(2), save(1)];
	assert.equal(getQuickLoadSlot(saves).getSaveID(), 1);
});

test("r1459 GetQuickLoadSlot falls back to the SECOND slot when its SaveID is above 1 (GUILOAD.py:163)", () => {
	// expansions keep the quicksave out of slot 1, so position 1 identifies it
	const saves = [save(2), save(5), save(6)];
	assert.equal(getQuickLoadSlot(saves).getSaveID(), 5);
});

test("r1459 GetQuickLoadSlot does not take a lone SaveID-2 slot, nor an empty list (GUILOAD.py:162–167)", () => {
	// idx is 0 there, and SaveID 2 is not 1 — upstream returns None
	assert.equal(getQuickLoadSlot([save(2)]), null);
	assert.equal(getQuickLoadSlot([]), null);
	assert.equal(getQuickLoadSlot(), null);
});

test("r1459 GetQuickLoadSlot keeps walking past a SaveID-1 miss at index 0 (GUILOAD.py:166 idx increments only on a miss)", () => {
	// [3, 2, 1]: index 1 sees SaveID 2 > 1, so the third slot is never reached
	assert.equal(getQuickLoadSlot([save(3), save(2), save(1)]).getSaveID(), 2);
});

// ── QuickLoadPressed (GUILOAD.py:169–175) ───────────────────────────────────

test("r1459 QuickLoadPressed starts the load screen, queues LoadGame, then sets EnterGame (GUILOAD.py:169–175)", () => {
	const calls = [];
	const slot = save(1);
	const handed = quickLoadPressed({
		getSaveGames: () => {
			calls.push("getSaveGames");
			return [slot];
		},
		startLoadScreen: () => calls.push("startLoadScreen"),
		loadGame: (s) => calls.push(["loadGame", s]),
		enterGame: () => calls.push("enterGame"),
	});
	assert.equal(handed, slot);
	// LoadScreen.StartLoadScreen → GemRB.LoadGame → GemRB.EnterGame, in that order
	assert.deepEqual(
		calls.slice(1).map((c) => (Array.isArray(c) ? c[0] : c)),
		["startLoadScreen", "loadGame", "enterGame"],
	);
	assert.equal(calls[2][1], slot);
});

test("r1459 QuickLoadPressed with no quicksave touches no seam and logs why (rule 12; GUILOAD.py:171 silently returns)", () => {
	const calls = [];
	const { lines, result } = capture(() =>
		quickLoadPressed({
			getSaveGames: () => [],
			startLoadScreen: () => calls.push("startLoadScreen"),
			loadGame: () => calls.push("loadGame"),
			enterGame: () => calls.push("enterGame"),
		}),
	);
	assert.equal(result, null);
	assert.deepEqual(calls, []);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("WARNING [GUILOAD]") &&
				l.includes("QuickLoadPressed: no quicksave slot to load"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});

// ── boot keymap dispatch (GUIScript.cpp:2986–2996, keymap.2da Quick_Load row) ─

test("r1459 boot consumes the Quick_Load keymap row instead of warning (keymap.2da:30)", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("keymap.ini", "Quick Load=L\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	// the unhardcoded keymap (Interface.cpp:635–640) binds the row upstream ships
	const binding = eng.keyMap.lookupFunction("quick_load");
	assert.equal(binding?.moduleName, "GUILOAD");
	assert.equal(binding?.function, "QuickLoadPressed");
	// no save exists in this install: the law runs and refuses, but the row is consumed
	const { lines, result } = capture(() =>
		eng.guiScript.runKeymapFunction("GUILOAD", "QuickLoadPressed"),
	);
	assert.equal(result, true);
	assert.ok(
		!lines.some((l) => l.includes("has no port consumer")),
		`got: ${JSON.stringify(lines)}`,
	);
	assert.ok(
		lines.some((l) => l.includes("QuickLoadPressed: no quicksave slot to load")),
		`got: ${JSON.stringify(lines)}`,
	);
});

test("r1459 a host-provided load boundary wins over boot's engine seams (platform boundary, rule 13)", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("keymap.ini", "Quick Load=L\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	const seen = [];
	eng.guiHooks.runKeymapFunction = (moduleName, functionName) => {
		seen.push(`${moduleName}.${functionName}`);
		return true;
	};
	const { lines, result } = capture(() =>
		eng.guiScript.runKeymapFunction("GUILOAD", "QuickLoadPressed"),
	);
	assert.equal(result, true);
	assert.deepEqual(seen, ["GUILOAD.QuickLoadPressed"]);
	// the engine's own path never ran, so nothing logged the missing quicksave
	assert.ok(!lines.some((l) => l.includes("no quicksave slot to load")));
});

test("r1459 the load-screen seam is the ported LoadScreen.StartLoadScreen (LoadScreen.py:28)", () => {
	assert.equal(typeof StartLoadScreen, "function");
});
