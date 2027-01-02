// SPDX-License-Identifier: GPL-2.0-or-later
// r1985 — iwd2/GUIREC.py:1035–1151, the in-game help pane: CloseHelpWindow, OpenHelpWindow,
// UpdateHelpWindow and RefreshHelpWindow.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import {
	closeHelpWindow,
	openHelpWindow,
	refreshHelpWindow,
	updateHelpWindow,
} from "../src/GUIScripts/iwd2/GUIREC.js";

/* ---------------------------------------------------------------- fixtures */

/** Collect the engine's log lines while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

/**
 * A 2DA stand-in: rows are objects keyed by cell name, and both numeric column indices and
 * column names resolve (GUIScript's Table_GetValue accepts either).
 */
function table(columns, rows) {
	return {
		columns,
		getRowCount: () => rows.length,
		getColumnIndex: (name) => columns.indexOf(String(name)),
		queryField: (row, col) => {
			const values = rows[row];
			if (!values) return "";
			const index = typeof col === "number" ? col : columns.indexOf(String(col));
			const value = index < 0 ? undefined : values[index];
			return value === undefined ? "" : String(value);
		},
	};
}

/** One control: everything the help pane calls on its buttons, labels and scrollbar. */
function control(id) {
	return {
		id,
		text: undefined,
		colors: [],
		state: undefined,
		assoc: undefined,
		actions: new Map(),
		bound: undefined,
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		bindDictVariable(name, value, range = null) {
			this.bound = { name, value, range };
		},
	};
}

function helpWindow() {
	const controls = new Map();
	const getControl = (id) => {
		if (!controls.has(id)) controls.set(id, control(id));
		return controls.get(id);
	};
	return {
		controls,
		getControl,
		closed: 0,
		proxy: null,
		close() {
			this.closed++;
		},
		setEventProxy(proxy) {
			this.proxy = proxy;
		},
	};
}

const S = {
	100: "Topic one",
	101: "Topic two",
	11973: "Done",
};

function fakeSvc({ topics = null, descriptions = {}, window = helpWindow(), strings = S } = {}) {
	const vars = new Map();
	const svc = {
		window,
		vars,
		modal: null,
		GetVar: (name) => vars.get(name) ?? 0,
		SetVar: (name, value) => vars.set(name, value),
		GetString: (ref) => strings[ref] ?? `str${ref}`,
		LoadWindow: (id, pack) => (id === 57 && pack === "GUIREC" ? window : null),
		LoadTable: (name) => (name === "topics" ? topics : (descriptions[name] ?? null)),
		Control_SetText: (ctrl, text) => {
			if (!ctrl) return;
			ctrl.text = typeof text === "number" ? (strings[text] ?? `str${text}`) : String(text);
		},
		Control_SetColor: (ctrl, color) => ctrl?.colors.push(color),
		Control_SetVarAssoc: (ctrl, name, value) => {
			if (ctrl) ctrl.assoc = [name, value];
			vars.set(name, value); // as BindDictVariable does (Control.cpp:179–200)
		},
		Control_SetAction: (ctrl, fn) => ctrl?.setAction("press", fn),
		Button_SetState: (ctrl, state) => {
			if (ctrl) ctrl.state = state;
		},
		Window_ShowModal: (_win, shadow) => {
			svc.modal = shadow;
		},
	};
	return svc;
}

/** topics.2da: TITLE, RESOURCE, TITLE_COL, DESC_COL, START_ROW (five columns). */
const topics = (...rows) =>
	table(["TITLE", "RESOURCE", "TITLE_COL", "DESC_COL", "START_ROW"], rows);

/** A description table: the title column plus DESC (the columns topics.2da names). */
const desc = (titleCol, rows, descCol = "DESC") => table([titleCol, descCol], rows);

/* ----------------------------------------------------------- CloseHelpWindow */

test("GUIREC.py:1035–1047 — CloseHelpWindow closes and forgets the information window", () => {
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics([0, 100, "Topic one", "RESOURCE", "TITLE", "DESC", -5]),
		window,
	});
	openHelpWindow(svc);
	assert.equal(window.closed, 0);
	closeHelpWindow();
	assert.equal(window.closed, 1);
	// a second close has nothing to close (the global is gone) and must not throw
	closeHelpWindow();
	assert.equal(window.closed, 1);
});

/* ------------------------------------------------------------ OpenHelpWindow */

test("GUIREC.py:1050–1080 — the topic list binds, locks and shows the window modally", () => {
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics(
			// row 0: a real topic (TITLE strref 100)
			[100, "helpgen", "TITLE", "DESC", -5],
			// row 1: an empty title row — present but locked out
			[0, "", "TITLE", "DESC", 0],
		),
		descriptions: { helpgen: desc("TITLE", [["First", "The first line"]]) },
		window,
	});
	openHelpWindow(svc);

	assert.equal(svc.vars.get("Topic"), 0, ":1055 the chosen topic starts at 0");
	assert.equal(svc.vars.get("TopIndex"), 0, ":1056 and so does the scroll position");
	// the first topic's button is locked but pressable, its label carries the title
	const first = window.getControl(27);
	assert.equal(first.state, ButtonState.LOCKED, ":1066");
	assert.deepEqual(first.assoc, ["Topic", 0], ":1063");
	assert.equal(window.getControl(0x10000004).text, "Topic one", ":1065 a strref resolves");
	assert.equal(typeof first.actions.get("press"), "function", ":1067 UpdateHelpWindow");
	// the empty row is disabled with a blank label and no action
	const second = window.getControl(28);
	assert.equal(second.state, ButtonState.DISABLED, ":1070");
	assert.equal(window.getControl(0x10000005).text, "");
	assert.equal(second.actions.has("press"), false);
	// done button + modal shadow
	assert.equal(window.getControl(1).text, "Done", ":1074 strref 11973");
	assert.equal(
		typeof window.getControl(1).actions.get("press"),
		"function",
		":1075 CloseHelpWindow",
	);
	assert.equal(svc.modal, 1, ":1076 MODAL_SHADOW_GRAY");
	// and the first paint ran (:1077)
	assert.ok(window.getControl(2).text.length >= 0, "the description area was written");
});

test("GUIREC.py:1050–1080 — a missing window or table is reported, not thrown", () => {
	const noWindow = fakeSvc({ topics: topics([0, 0, "T", "D", 0]), window: null });
	const windowMissing = captureLogs(() => openHelpWindow(noWindow));
	assert.ok(
		windowMissing.some((l) => l.message.includes("window 57 of pack GUIREC is missing")),
		`got ${JSON.stringify(windowMissing.map((l) => l.message))}`,
	);

	const window = helpWindow();
	const noTopics = fakeSvc({ topics: null, window });
	const topicMissing = captureLogs(() => openHelpWindow(noTopics));
	assert.ok(
		topicMissing.some((l) => l.message.includes("topics is missing")),
		`got ${JSON.stringify(topicMissing.map((l) => l.message))}`,
	);
	assert.equal(window.closed, 1, "the half-built window is closed again");
	assert.ok(topicMissing.every((l) => l.level === LogLevel.ERROR));
});

/* ---------------------------------------------------------- UpdateHelpWindow */

test("GUIREC.py:1108–1114 — a negative START_ROW counts the scroll position from the end", () => {
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics([100, "helpgen", "TITLE", "DESC", -15]),
		descriptions: {
			helpgen: desc(
				"TITLE",
				Array.from({ length: 20 }, (_, i) => [`Row ${i}`, `Text ${i}`]),
			),
		},
		window,
	});
	openHelpWindow(svc);
	// startrow -15 → topIndex = 15 - 10 = 5
	const bar = window.getControl(4);
	assert.equal(bar.bound.name, "TopIndex", ":1117");
	assert.equal(bar.bound.value, 0, "the list starts at its top (HELPFIRST-1)");
	assert.deepEqual(bar.bound.range, [0, 5], ":1110 -startrow - 10");
	assert.equal(typeof bar.actions.get(5), "function", ":1118 OnChange → RefreshHelpWindow");
	assert.equal(window.proxy, bar, ":1119 the scrollbar is the event proxy");
});

test("GUIREC.py:1111–1114 — a positive START_ROW shows the table's tail, clamped at zero", () => {
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics([100, "helpgen", "TITLE", "DESC", 2]),
		descriptions: {
			helpgen: desc(
				"TITLE",
				Array.from({ length: 20 }, (_, i) => [`Row ${i}`, `Text ${i}`]),
			),
		},
		window,
	});
	openHelpWindow(svc);
	// 20 rows - 11 - 2 = 7
	assert.deepEqual(window.getControl(4).bound.range, [0, 7]);

	const small = helpWindow();
	const svc2 = fakeSvc({
		topics: topics([100, "helpgen", "TITLE", "DESC", 5]),
		descriptions: { helpgen: desc("TITLE", [["Only", "One row"]]) },
		window: small,
	});
	openHelpWindow(svc2);
	// 1 - 10 - 5 is negative → 0 (:1114)
	assert.deepEqual(small.getControl(4).bound.range, [0, 0]);
});

test("GUIREC.py:1087–1099 — a new topic resets the selection and recolours the list", () => {
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics([100, "helpgen", "TITLE", "DESC", -5], [101, "helpgen2", "TITLE", "DESC", -5]),
		descriptions: {
			helpgen: desc("TITLE", [["First", "The first line"]]),
			helpgen2: desc("TITLE", [["Second", "The second line"]]),
		},
		window,
	});
	openHelpWindow(svc);
	// topic 0 is yellow, the rest white (:1096–1098)
	const yellow = window.getControl(0x10000004).colors.at(-1);
	assert.deepEqual([yellow.r, yellow.g, yellow.b], [255, 255, 0], ":1096 the chosen topic");
	const white = window.getControl(0x10000005).colors.at(-1);
	assert.deepEqual([white.r, white.g, white.b], [255, 255, 255], ":1098 the others");

	// choose the second topic
	svc.SetVar("Topic", 1);
	svc.SetVar("Selected", 4);
	updateHelpWindow(svc);
	assert.equal(svc.vars.get("TopIndex"), 0, ":1089 the scroll position resets");
	assert.equal(svc.vars.get("Selected"), 0, ":1090 and so does the selection");
	const second = window.getControl(0x10000005).colors.at(-1);
	assert.deepEqual([second.r, second.g, second.b], [255, 255, 0], ":1096");
	const first = window.getControl(0x10000004).colors.at(-1);
	assert.deepEqual([first.r, first.g, first.b], [255, 255, 255], ":1098");
});

test("GUIREC.py:1111–1114 — a topic with no description table is reported (rule 12)", () => {
	const window = helpWindow();
	const svc = fakeSvc({ topics: topics([100, "", "TITLE", "DESC", 3]), window });
	const lines = captureLogs(() => openHelpWindow(svc));
	assert.ok(
		lines.some((l) => l.message.includes("topic 0 has no description table")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.equal(window.getControl(4).bound.value, 0, "the scroll position falls back to the top");
});

/* --------------------------------------------------------- RefreshHelpWindow */

test("GUIREC.py:1123–1151 — the visible rows, the `*` cells and the description", () => {
	const rows = [
		["Row A", "Text A"],
		["*", ""],
		["Row C", "Text C"],
	];
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics([100, "helpgen", "TITLE", "DESC", -5]),
		descriptions: { helpgen: desc("TITLE", rows) },
		window,
	});
	openHelpWindow(svc);
	svc.SetVar("Selected", 2);
	refreshHelpWindow(svc);

	// row 0 (i=0, topIndex=0, startrow=0) is not selected → white, titled and pressable
	const label0 = window.getControl(0x10000030);
	assert.equal(label0.text, "Row A", ":1148");
	assert.equal(window.getControl(71).state, ButtonState.LOCKED, ":1149");
	assert.deepEqual(window.getControl(71).assoc, ["Selected", 0], ":1150");
	// the `*` row locks its button out and blanks the label (:1152–1154)
	assert.equal(window.getControl(0x10000031).text, "");
	assert.equal(window.getControl(72).state, ButtonState.DISABLED);
	// the selected row is yellow (:1139–1143)
	const selectedColor = window.getControl(0x10000032).colors.at(-1);
	assert.deepEqual([selectedColor.r, selectedColor.g, selectedColor.b], [255, 255, 0], ":1139");
	// the description area shows the selected row's DESC cell (:1157–1163)
	assert.equal(window.getControl(2).text, "Text C");
});

test("GUIREC.py:1157–1160 — a negative selection prints no description", () => {
	const window = helpWindow();
	const svc = fakeSvc({
		topics: topics([100, "helpgen", "TITLE", "DESC", -5]),
		descriptions: { helpgen: desc("TITLE", [["Row A", "Text A"]]) },
		window,
	});
	openHelpWindow(svc);
	window.getControl(2).text = "stale";
	svc.SetVar("Selected", -1);
	refreshHelpWindow(svc);
	assert.equal(window.getControl(2).text, "", "Selected < 0 shows nothing");
});
