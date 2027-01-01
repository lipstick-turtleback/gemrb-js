// SPDX-License-Identifier: GPL-2.0-or-later
// r2006 — iwd2/GUIJRNL.py: IWD2's journal is the chapter diary only. The pins cover the parts
// that differ from bg2's copy: the `YEARS` seed written into `GAMEDAY` (not `GAMEDAYS`), the
// composed yellow title, the in-loop repaint, and the two chapter arrows clamped by the game's
// own `chapter` variable. The top-window wiring is the shared `CreateTopWinLoader` pair.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { TextAreaFlags } from "../src/core/GUI/TextArea.js";
import * as Shared from "../src/GUIScripts/GUIJRNL.js";
import * as Iwd2 from "../src/GUIScripts/iwd2/GUIJRNL.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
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

/** A control double that records what the journal writes to it. */
function fakeControl(id) {
	return {
		controlId: id,
		text: null,
		flags: 0,
		hotKey: null,
		action: null,
		cleared: 0,
		texts: [],
		setText(v) {
			this.text = v;
			this.texts.push(v);
		},
		setFlags(value, op = BitOp.SET) {
			this.flags = op === BitOp.OR ? this.flags | value : value;
		},
		setHotKey(key, id2, global) {
			this.hotKey = [key, id2, global];
		},
		setAction(key, fn) {
			if (key === ControlAction.Click) this.action = fn;
		},
		clearText() {
			this.cleared++;
			this.text = "";
		},
	};
}

/** GUIJRNL:2 with the five controls iwd2's script touches (1 text, 3/4 arrows, 5 title). */
function fakeJournalWindow() {
	const controls = new Map();
	const win = {
		controls,
		proxy: null,
		getControl(id) {
			if (!controls.has(id)) controls.set(id, fakeControl(id));
			return controls.get(id);
		},
		setEventProxy(control) {
			this.proxy = control;
		},
	};
	for (const id of [1, 3, 4, 5]) win.getControl(id);
	return win;
}

/** The `YEARS` table: STARTTIME 12000 → 12000/4500 = 2, STARTYEAR 1281. */
const yearsTable = {
	queryFieldSigned: (row, column) =>
		({ STARTTIME: { VALUE: 12000 }, STARTYEAR: { VALUE: 1281 } })[row]?.[column] ?? 0,
};

function makeSvc(overrides = {}) {
	const tokens = [];
	const vars = new Map();
	const entries = [];
	const svc = {
		tokens,
		vars,
		entries,
		gameData: { loadTable: (ref) => (ref === "YEARS" ? yearsTable : null) },
		getString: (ref) => `strref:${ref}`,
		GetGameVar: (name) => (name === "chapter" ? 3 : 0),
		SetToken: (name, value) => tokens.push([name, value]),
		setVar: (name, value) => vars.set(name, value),
		GetJournalSize: () => entries.length,
		GetJournalEntry: (chapter, index) => entries[index] ?? null,
		...overrides,
	};
	return svc;
}

test("boot: `GUIJRNL` resolves to IWD2's module for iwd2 and the shared one for bg2", () => {
	assert.equal(resolveGuiScriptModule("iwd2", "GUIJRNL"), Iwd2);
	assert.notEqual(resolveGuiScriptModule("bg2", "GUIJRNL"), Iwd2);
	assert.equal(
		resolveGuiScriptModule("bg2ee", "GUIJRNL"),
		Shared,
		"the EE spelling shares bg2's dir",
	);
});

test("InitJournalWindow (iwd2/GUIJRNL.py:21–46): the YEARS seed, the proxy and the two arrows", () => {
	Iwd2.resetIwd2Journal();
	const svc = makeSvc();
	const win = fakeJournalWindow();

	Iwd2.initJournalWindow(win, svc);
	assert.equal(Iwd2.getJournalWindow(), win, ":31 — the module global");
	assert.equal(win.proxy, win.getControl(1), ":33–34 SetEventProxy(TextArea)");
	assert.deepEqual(win.getControl(3).hotKey, [GEM_KEY.LEFT, 0, true], ":38 GEM_LEFT, global");
	assert.deepEqual(win.getControl(4).hotKey, [GEM_KEY.RIGHT, 0, true], ":42 GEM_RIGHT, global");
	assert.equal(typeof win.getControl(3).action, "function", ":37 OnPress");
	assert.equal(typeof win.getControl(4).action, "function", ":41 OnPress");

	// :44–45 — the first paint runs from the game's own chapter variable (3), so chapter 3 is
	// painted, not 0: the title comes from 16202 + 3.
	assert.equal(
		win.getControl(5).text,
		"[color=FFFF00]strref:16205[/color]",
		':44–45 — GetGameVar("chapter") drives the first paint',
	);
});

test("UpdateJournalWindow (iwd2/GUIJRNL.py:49–76): GAMEDAY, not GAMEDAYS; one repaint per entry", () => {
	Iwd2.resetIwd2Journal();
	const svc = makeSvc();
	const win = fakeJournalWindow();
	// One entry: 25 hours of game time → day 1, hour 1, DAYANDMONTH = startTime(2) + 1.
	svc.entries.push({ GameTime: 4500 * 25, Text: 7001 });

	Iwd2.initJournalWindow(win, svc);
	const text = win.getControl(1);
	assert.equal(text.flags, TextAreaFlags.AutoScroll, ":56 — SetFlags replaces the authored flags");
	assert.equal(text.cleared, 1, ":57 Text.Clear()");

	const tokens = new Map(svc.tokens);
	assert.equal(tokens.get("GAMEDAY"), "1", ":70 — IWD2's token spelling");
	assert.equal(tokens.get("HOUR"), "1", ":71");
	assert.equal(tokens.get("YEAR"), "1281", ":73 — STARTYEAR with no full year elapsed");
	assert.equal(svc.vars.get("DAYANDMONTH"), 3, ":72 — STARTTIME//4500 (2) + days % 365 (1)");
	assert.equal(
		svc.tokens.some(([name]) => name === "GAMEDAYS"),
		false,
		"bg2's spelling is never written here",
	);
	assert.equal(
		text.text,
		"[color=FFFF00]strref:15980[/color]\nstrref:7001\n\n",
		":74–75 — the yellow date line, then the entry text",
	);

	// A second day past a full year: 366 days → 1282, and DAYANDMONTH wraps back to 3.
	Iwd2.resetIwd2Journal();
	const svc2 = makeSvc();
	svc2.entries.push({ GameTime: 4500 * 24 * 366, Text: 7002 });
	const win2 = fakeJournalWindow();
	Iwd2.initJournalWindow(win2, svc2);
	const tokens2 = new Map(svc2.tokens);
	assert.equal(tokens2.get("GAMEDAY"), "366");
	assert.equal(tokens2.get("HOUR"), "0", "8784 hours is midnight");
	assert.equal(tokens2.get("YEAR"), "1282", "366 days rolls the year");
	assert.equal(svc2.vars.get("DAYANDMONTH"), 3, "366 % 365 = 1 day past the new year");
});

test("UpdateJournalWindow: one repaint per entry, and a null entry is skipped (iwd2/GUIJRNL.py:63,76)", () => {
	Iwd2.resetIwd2Journal();
	const svc = makeSvc();
	const win = fakeJournalWindow();
	svc.entries.push({ GameTime: 4500 * 25, Text: 7001 }, { GameTime: 4500 * 49, Text: 7002 });
	svc.GetJournalEntry = (chapter, index) => (index === 1 ? null : (svc.entries[index] ?? null));

	Iwd2.initJournalWindow(win, svc);
	const text = win.getControl(1);
	assert.equal(
		text.texts.length,
		1,
		":63,76 — the null entry writes nothing, the other repaints once",
	);
	assert.ok(text.text.endsWith("strref:7001\n\n"));
});

test("the chapter arrows (iwd2/GUIJRNL.py:83–99) clamp at both ends", () => {
	Iwd2.resetIwd2Journal();
	const svc = makeSvc();
	const win = fakeJournalWindow();
	Iwd2.initJournalWindow(win, svc); // chapter = 3
	const title = win.getControl(5);

	// :88–89 — one chapter back from 3, repainting.
	win.getControl(3).action();
	assert.equal(title.text, "[color=FFFF00]strref:16204[/color]", "chapter 2 after Prev");
	win.getControl(3).action();
	win.getControl(3).action();
	assert.equal(title.text, "[color=FFFF00]strref:16202[/color]", "chapter 0 at the floor");
	win.getControl(3).action();
	assert.equal(title.text, "[color=FFFF00]strref:16202[/color]", ":85 — Prev stops at 0");

	// :96–98 — forward is clamped by the game's own `chapter` variable, not by entry counts.
	for (let i = 0; i < 5; i++) win.getControl(4).action();
	assert.equal(
		title.text,
		"[color=FFFF00]strref:16205[/color]",
		":94–95 — Next stops at GetGameVar",
	);
});

test("a press with no journal window is named, not silently dropped (rule 12)", () => {
	Iwd2.resetIwd2Journal(); // chapter 0, no window
	const svc = makeSvc({ GetGameVar: () => 3 });
	// Prev at chapter 0 is a no-op upstream as well: no log at all.
	const quiet = captureLogs(() => Iwd2.journalPrevSectionPress(svc));
	assert.deepEqual(quiet, []);
	const lines = captureLogs(() => {
		Iwd2.journalNextSectionPress(svc);
	});
	assert.ok(
		lines.some(
			(line) =>
				line.level <= LogLevel.WARNING &&
				/JournalNextSectionPress: no journal window/.test(line.message),
		),
		"the chapter moved but there was nothing to repaint — say so",
	);
});
