// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { Console, HistoryMaxSize } from "../src/core/GUI/Console.js";
import { INVALID_VALUE } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MOD, setModState } from "../src/core/GUI/EventMgr.js";
import { TextArea } from "../src/core/GUI/TextArea.js";

/** A real console receives its font from the CHU (TextEdit::SetFont → the
 * container); tests supply the same seam so layout — and therefore
 * DeleteContentsInRect — works (TextContainer.cpp:588–610). */
const stubFont = () => {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	return font;
};

const makeConsole = (runFunction = null, textArea = null, services = {}) => {
	const con = new Console(
		new Region(0, 0, 200, 16),
		textArea,
		runFunction ? { runFunction, ...services } : services,
	);
	con.setFont(stubFont());
	return con;
};

const makeTextArea = () => {
	const font = new Font(null, 10, 8);
	return new TextArea(new Region(0, 0, 400, 200), font);
};

const pressReturn = (con) => con.onKeyPress({ keycode: GEM_KEY.RETURN });
const type = (con, cmd) => {
	con.setText(cmd);
	pressReturn(con);
};

test("Console is a TextEdit with an effectively unlimited buffer (Console.cpp:98)", () => {
	const con = makeConsole();
	assert.equal(con.max, 0xffff, "-1 as unsigned short");
	con.setText("x".repeat(200));
	assert.equal(con.queryText().length, 200, "no truncation at the default 32");
});

test("Console executes the typed line on Return and records it (Console.cpp:13–15,120–128)", () => {
	const calls = [];
	const con = makeConsole((moduleName, functionName, params) => {
		calls.push([moduleName, functionName, params]);
		return { isNull: () => false };
	});
	con.setText("print xyz");
	assert.equal(pressReturn(con), true);
	assert.deepEqual(calls, [["Console", "Exec", ["print xyz"]]]);
	assert.equal(con.History.size(), 1);
	assert.equal(con.History.retrieve(0), "print xyz");
	assert.equal(con.queryText(), "", "HistorySetPos(Size) clears the input line");
});

test("Console.Execute reports success but records failed and unbound commands (Console.cpp:60–70)", () => {
	const failing = makeConsole(() => ({ isNull: () => true }));
	type(failing, "bogus");
	assert.equal(failing.History.size(), 1, "failures still enter the history");
	assert.equal(failing.History.retrieve(0), "bogus");

	const detached = makeConsole();
	type(detached, "printable");
	assert.equal(detached.History.size(), 1, "no scripting seam still records the line");
	assert.equal(detached.execute(""), false, "empty input is ignored");
	assert.equal(detached.History.size(), 1, "and not recorded");
});

test("Console history walks from the oldest span to the fresh line (Console.cpp:85–108)", () => {
	const area = makeTextArea();
	const con = makeConsole(null, area);
	type(con, "a");
	type(con, "b");
	type(con, "c");
	assert.equal(con.queryText(), "");

	// spans are newest-first, so the first Up selects the bottom (oldest) span
	con.historyBack();
	assert.equal(con.HistPos, 0);
	assert.equal(area.selectOptions.selected, 2);
	assert.equal(con.queryText(), "a");

	con.historyBack();
	assert.equal(con.HistPos, 1);
	assert.equal(con.queryText(), "b");
	con.historyBack();
	assert.equal(con.queryText(), "c");
	con.historyForward();
	assert.equal(con.queryText(), "b");
	con.historyForward();
	assert.equal(con.queryText(), "a");

	con.historyForward();
	assert.equal(con.HistPos, 3, "past the newest entry = the fresh line");
	assert.equal(con.queryText(), "");
	assert.equal(area.selectOptions.selected, -1, "fresh line clears the selection");
	assert.equal(area.getValue(), INVALID_VALUE);

	con.historyBack();
	assert.equal(con.HistPos, 0);
	assert.equal(con.queryText(), "", "same-span reselect after the fresh line stays empty");
	con.historyBack();
	assert.equal(con.queryText(), "b", "the next span re-fires and refills the line");
});

test("Console history moves a repeated command to the newest slot (CircularBuffer unique)", () => {
	const con = makeConsole();
	type(con, "a");
	type(con, "b");
	type(con, "a");
	assert.equal(con.History.size(), 2);
	assert.equal(con.History.retrieve(0), "a");
	assert.equal(con.History.retrieve(1), "b");
});

test("Console history is bounded to HistoryMaxSize (Console.h:30)", () => {
	const con = makeConsole();
	for (let i = 0; i < 12; i++) type(con, `c${i}`);
	assert.equal(HistoryMaxSize, 10);
	assert.equal(con.History.size(), 10);
	assert.equal(con.History.retrieve(0), "c11");
	assert.equal(con.History.retrieve(9), "c2", "the oldest entries were evicted");
});

test("Console Select handler recalls a span, ALT executes it (Console.cpp:18–35)", () => {
	const calls = [];
	const area = makeTextArea();
	const con = makeConsole((moduleName, functionName, params) => {
		calls.push(params[0]);
		return { isNull: () => false };
	}, area);
	type(con, "a");
	type(con, "b");
	assert.deepEqual(calls, ["a", "b"], "typing executes each command");

	// spans are newest-first; the oldest "a" is the bottom span (value 2)
	area.selectAvailableOption(1);
	assert.equal(con.queryText(), "a");
	assert.equal(con.HistPos, 0, "histSize - value");
	assert.deepEqual(calls, ["a", "b"], "recall does not execute");

	// ALT executes the span text, but HistoryAdd records the edit field's text
	// (Console.cpp:28 vs :123): "b" runs, the recalled "a" is moved to newest.
	setModState(GEM_MOD.ALT, true);
	try {
		area.selectAvailableOption(0);
	} finally {
		setModState(GEM_MOD.ALT, false);
	}
	assert.deepEqual(calls, ["a", "b", "b"], "ALT executes the recalled span");
	assert.equal(area.selectOptions.selected, -1, "and clears the span selection");
	assert.equal(con.History.size(), 2, "the repeat is not duplicated");
	assert.equal(con.History.retrieve(0), "a", "the edit field's text entered the history");
	assert.equal(con.queryText(), "", "historyAdd reset the input line");
});

test("Console load/save history through the filesystem seam (Console.cpp:130–152)", (t) => {
	const fs = new MemoryFilesystem();
	setPlatformFilesystem(fs);
	t.after(() => setPlatformFilesystem(null));
	fs.addFile("gemrb_console.txt", "alpha\nbeta\n");

	const area = makeTextArea();
	const con = makeConsole(null, area, { gamePath: "." });
	assert.equal(con.History.size(), 2);
	assert.equal(con.History.retrieve(0), "beta", "retrieve is newest-first");
	assert.equal(con.History.retrieve(1), "alpha");
	assert.equal(area.selectOptions.numOpts(), 2, "the history area lists the entries");
	assert.equal(area.selectOptions.textAtIndex(0).text(), "beta");
	assert.equal(area.values[0], 1, "values are 1-based history indices");

	con.saveHistory();
	const saved = fs.files.get("gemrb_console.txt");
	assert.ok(saved, "history file written");
	assert.equal(
		new TextDecoder().decode(saved.bytes),
		"alpha\nbeta\n",
		"oldest first — the file round-trips in chronological order",
	);
});
