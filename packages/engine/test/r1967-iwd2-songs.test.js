// SPDX-License-Identifier: GPL-2.0-or-later
// r1967 — iwd2/Songs.py: the song-list window ("instead of credits, you can listen the songs").
// IWD2-only; it is the only script in the tree that loads the MUSIC table, so it has no bg2
// counterpart to fall back on and lives in the per-game overlay.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { creditsPress, onLoad, playPress } from "../src/GUIScripts/iwd2/Songs.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/** A control stub that records text, actions and hotkeys. */
function control(id) {
	return {
		id,
		text: null,
		action: null,
		hotkey: null,
		options: null,
		setSelectOptions(options) {
			this.options = options;
		},
		setVarAssoc() {},
		bindDictVariable() {},
		setText(t) {
			this.text = t;
		},
		setAction(kind, fn) {
			this.action = { kind, fn };
		},
		setHotKey(key, mod, flag) {
			this.hotkey = { key, mod, flag };
		},
	};
}

/** The facade Songs.OnLoad needs: a GUIMOVIE window with controls 0/2/3/4 and a MUSIC table. */
function spySvc({ rows = ["THEME01", "THEME02"], values = ["theme1.mus", "theme2.mus"] } = {}) {
	const controls = new Map([
		[0, control(0)],
		[2, control(2)],
		[3, control(3)],
		[4, control(4)],
	]);
	const calls = [];
	const win = {
		controls,
		getControl: (id) => controls.get(id) ?? null,
		close: () => calls.push(["close"]),
		focus: () => calls.push(["focus"]),
	};
	const table = {
		getRowCount: () => rows.length,
		getRowName: (i) => rows[i] ?? "",
		queryField: (r, c) => (c === 0 ? values[r] : ""),
	};
	return {
		calls,
		controls,
		getVar: (name) => (name === "MovieIndex" ? 1 : 0),
		getString: (ref) => `str${ref}`,
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return win;
		},
		loadTable: (name) => {
			calls.push(["loadTable", name]);
			return table;
		},
		loadMusicPL: (ref, flag) => calls.push(["loadMusicPL", ref, flag]),
		playMovie: (ref, flag) => calls.push(["playMovie", ref, flag]),
	};
}

/** Collect engine log lines while a case runs. */
function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

test("r1967 Songs lists every MUSIC row and labels the three buttons (Songs.py:11–30)", () => {
	const svc = spySvc();
	const win = onLoad(svc);
	assert.ok(win, "the window is built");
	assert.deepEqual(svc.calls[0], ["loadWindow", 2, "GUIMOVIE"], "LoadWindow(2, GUIMOVIE)");
	assert.deepEqual(
		svc.calls[1],
		["loadTable", "MUSIC"],
		"the MUSIC table, column 0 = the playlist",
	);
	// GTextArea.SetOptions with one option per row — Songs.py:24 has no filter (GUIMOVIE's does)
	assert.deepEqual(
		svc.controls.get(0).options.map((o) => o.text),
		["THEME01", "THEME02"],
		"every MUSIC row name is an option",
	);
	assert.equal(svc.controls.get(2).text, "str17318");
	assert.equal(svc.controls.get(3).text, "str15591");
	assert.equal(svc.controls.get(4).text, "str11973");
	// DoneButton.MakeEscape + the three OnPress handlers
	assert.equal(svc.controls.get(4).hotkey !== null, true, "Escape closes the window");
	assert.equal(typeof svc.controls.get(2).action?.fn, "function");
	assert.equal(typeof svc.controls.get(3).action?.fn, "function");
	assert.equal(typeof svc.controls.get(4).action?.fn, "function");
	// MovieWindow.Focus()
	assert.deepEqual(svc.calls.at(-1), ["focus"]);
});

test("r1967 PlayPress plays the row MovieIndex selects (Songs.py:32–36)", () => {
	const svc = spySvc();
	onLoad(svc);
	playPress(svc);
	// getVar("MovieIndex") is 1 in the spy, so row 1's column 0 plays
	assert.deepEqual(svc.calls.at(-1), ["loadMusicPL", "theme2.mus", 1]);
});

test("r1967 PlayPress without a table or a resource is a logged refusal (rule 12)", () => {
	// the module keeps its table between calls (Songs.py:9, 12), so clear it the way a failed
	// OnLoad does — a window with no MUSIC table — instead of reaching into module state.
	const noTable = {
		getString: (ref) => `str${ref}`,
		loadWindow: () => ({
			controls: new Map([[0, control(0)]]),
			getControl: () => control(0),
			close() {},
			focus() {},
		}),
		loadTable: () => null,
	};
	const loadLines = captureLogs(() => onLoad(noTable));
	assert.equal(loadLines.at(-1).level, LogLevel.ERROR);
	assert.match(loadLines.at(-1).message, /MUSIC table missing/);
	const before = captureLogs(() => playPress({ getVar: () => 0 }));
	assert.equal(before.length, 1, "no table → one error");
	assert.equal(before[0].level, LogLevel.ERROR);
	assert.match(before[0].message, /without the MUSIC table/);
	// an empty cell in the table is a warning, and nothing plays
	const svc = spySvc({ rows: ["THEME01"], values: [""] });
	onLoad(svc);
	const calls = svc.calls.length;
	const after = captureLogs(() => playPress({ ...svc, getVar: () => 0 }));
	assert.equal(after[0].level, LogLevel.WARNING);
	assert.match(after[0].message, /has no resource/);
	assert.equal(svc.calls.length, calls, "nothing was played");
});

test("r1967 CreditsPress plays the CREDITS movie (Songs.py:38–39)", () => {
	const svc = spySvc();
	creditsPress(svc);
	assert.deepEqual(svc.calls, [["playMovie", "CREDITS", 1]]);
});

test("r1967 Songs resolves only for iwd2, where no shared script of that name exists", () => {
	const iwd2 = resolveGuiScriptModule("iwd2", "Songs");
	assert.equal(typeof iwd2.onLoad, "function");
	// bg2 has no Songs.py at all, so the generic table must not answer for it
	assert.equal(resolveGuiScriptModule("bg2", "Songs"), undefined);
});
