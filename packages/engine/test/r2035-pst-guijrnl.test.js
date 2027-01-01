// SPDX-License-Identifier: GPL-2.0-or-later
// r2035 — PST's journal, quests, bestiary and log windows (`GUIScripts/pst/GUIJRNL.py`).
//
// PST has no chapters, sections or user entries: its quests and beasts are recomputed from
// `quests.ini` / `beasts.ini` on every open. The quest law tries each `possibleEndings`
// letter suffix first (`""`, `A`, `B`, …) and keeps the first satisfied block as *completed*,
// then the unsuffixed assigned block; a quest matching neither is invisible. The bestiary
// keeps only beasts `GameIsBeastKnown` has seen, split by the INI's `class` cell and sorted.
// The log prints the last 250 chapter-0 entries, each with a day counter derived from the
// `YEARS` table's `STARTTIME/VALUE` cell.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import * as PstJournal from "../src/GUIScripts/pst/GUIJRNL.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const {
	closeAll,
	evaluateAllBeasts,
	evaluateAllQuests,
	evaluateCondition,
	evaluateQuest,
	getBeastImage,
	getBeasts,
	getBeastsList,
	getQuests,
	getQuestsList,
	getSelectedBeastClass,
	getSelectedQuestClass,
	getStartTime,
	initJournalWindow,
	onJournalBeastSelect,
	onJournalNPCPress,
	onJournalPCPress,
	onJournalQuestSelect,
	openBeastsWindow,
	openJournalWindow,
	openLogWindow,
	openQuestsWindow,
	populateBeastsList,
	populateQuestsList,
	resetPstJournal,
	toggleJournalWindow,
} = PstJournal;

/* ------------------------------------------------------------------ harness --- */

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

function makeControl(id) {
	return {
		id,
		flags: 0,
		text: null,
		options: null,
		actions: new Map(),
		binds: [],
		hotkeys: [],
		picture: undefined,
		focused: false,
		setAction(action, handler) {
			this.actions.set(action, handler);
		},
		setFlags(flag, op) {
			if (op === BitOp.SET) this.flags = flag;
			else if (op === BitOp.OR) this.flags |= flag;
		},
		setText(t) {
			this.text = t;
		},
		setSelectOptions(options) {
			this.options = options;
		},
		setPicture(pic) {
			this.picture = pic;
		},
		bindDictVariable(name, value) {
			this.binds.push({ name, value });
		},
		setHotKey(key, mod, global) {
			this.hotkeys.push({ key, mod, global });
		},
		makeEscape() {
			this.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		focus() {
			this.focused = true;
		},
	};
}

function makeWindow(name) {
	const controls = new Map();
	return {
		name,
		controls,
		closed: false,
		setEventProxy(proxy) {
			this.eventProxy = proxy;
		},
		close() {
			this.closed = true;
		},
		focus() {
			this.focused = true;
		},
		setFlags() {},
		setEventHandler() {},
		assignScriptingRef() {},
		clearScriptingRefs() {},
		hasFocus: () => true,
		addSubview(view) {
			controls.set(view.controlId, view);
		},
		getControl(cid) {
			if (!controls.has(cid)) controls.set(cid, makeControl(cid));
			return controls.get(cid);
		},
	};
}

/**
 * A `quests.ini` / `beasts.ini` stand-in plus the journal's own bindings. `questKeys` maps
 * `tag/key` to a string, exactly as `GetINIQuestsKey(tag, key, def)` reads it.
 */
function scene({
	questKeys = {},
	beastKeys = {},
	known = [],
	gameVars = {},
	journal = [],
	startTime = 100,
} = {}) {
	const vars = new Map();
	const windows = new Map();
	const loaded = [];
	const svc = {
		gameType: "pst",
		game: { controlStatus: 0 },
		vars,
		loaded,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		getString: (ref) => `S${ref}`,
		getImage: (ref) => (ref ? { ref, Frame: { x: 0, y: 0, w: 2, h: 2 } } : null),
		GetGameVar: (name) => gameVars[name] ?? 0,
		GetINIQuestsKey: (tag, key, def = "") => questKeys[`${tag}/${key}`] ?? def,
		GetINIBeastsKey: (tag, key, def = "") => beastKeys[`${tag}/${key}`] ?? def,
		GameIsBeastKnown: (index) => (known.includes(index) ? 1 : 0),
		GetJournalSize: (chapter) => (chapter === 0 ? journal.length : 0),
		GetJournalEntry: (chapter, index) =>
			chapter === 0 && index >= 0 && index < journal.length ? journal[index] : null,
		loadTable: (name) =>
			name === "YEARS"
				? {
						getRowIndex: () => 0,
						getColumnIndex: () => 0,
						queryField: () => startTime,
						getValue: () => startTime,
					}
				: null,
		loadWindow: (id, pack) => {
			if (pack !== "GUIJRNL") return null;
			loaded.push([pack, id]);
			const win = makeWindow(`${pack}:${id}`);
			windows.set(id, win);
			return win;
		},
		windows,
	};
	svc.gs = {
		getVar: svc.getVar,
		setVar: svc.setVar,
		getString: svc.getString,
		getButtonFont: () => null,
	};
	return svc;
}

/* ----------------------------------------------------------------- registry --- */

test("pst/GUIJRNL is PST's own journal module", () => {
	const pst = resolveGuiScriptModule("pst", "GUIJRNL");
	assert.equal(pst, PstJournal);
});

/* --------------------------------------------------------------- menu page --- */

test("InitJournalWindow reads YEARS/STARTTIME and wires the three pages (:50–75)", () => {
	resetPstJournal();
	const svc = scene({ startTime: 7200 });
	const win = makeWindow("GUIJRNL:0");
	initJournalWindow(win, svc);

	assert.equal(getStartTime(), 7200, ":53–55 the log's day origin");
	assert.equal(win.getControl(0).text, "S20430", ":56 Quests");
	assert.equal(win.getControl(1).text, "S20634", ":58 Beasts");
	assert.equal(win.getControl(2).text, "S20635", ":60 Journal");
	win.getControl(0).actions.get(ControlAction.Click)();
	assert.deepEqual(svc.loaded.at(-1), ["GUIJRNL", 1], ":57 OpenQuestsWindow");
	win.getControl(1).actions.get(ControlAction.Click)();
	assert.deepEqual(svc.loaded.at(-1), ["GUIJRNL", 2], ":59 OpenBeastsWindow");
	win.getControl(2).actions.get(ControlAction.Click)();
	assert.deepEqual(svc.loaded.at(-1), ["GUIJRNL", 3], ":61 OpenLogWindow");

	assert.equal(win.getControl(3).text, "S20636", ":62 Done");
	assert.deepEqual(win.getControl(3).hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }]);
	win.getControl(3).actions.get(ControlAction.Click)();
	assert.equal(win.closed, true);
});

test("InitJournalWindow logs a missing YEARS table (rule 12)", () => {
	resetPstJournal();
	const svc = scene();
	svc.loadTable = () => null;
	const win = makeWindow("GUIJRNL:0");
	const lines = captureLogs(() => initJournalWindow(win, svc));
	assert.equal(getStartTime(), 0);
	assert.ok(lines.some((l) => l.level === LogLevel.ERROR && /YEARS is missing/.test(l.message)));
});

/* ------------------------------------------------------------------ quests --- */

test("EvaluateCondition is EQ/NE/GT/LT, and an unknown condition is logged (:156–173)", () => {
	resetPstJournal();
	const svc = scene({ gameVars: { QuestVar: 5 } });
	assert.equal(evaluateCondition(svc, "QuestVar", "5", "EQ"), true);
	assert.equal(evaluateCondition(svc, "QuestVar", "6", "NE"), true);
	assert.equal(evaluateCondition(svc, "QuestVar", "4", "GT"), true);
	assert.equal(evaluateCondition(svc, "QuestVar", "6", "LT"), true);
	assert.equal(evaluateCondition(svc, "QuestVar", "5", "GT"), false);

	const lines = captureLogs(() => evaluateCondition(svc, "QuestVar", "5", "ZZ"));
	assert.ok(
		lines.some((l) => l.level === LogLevel.WARNING && /unknown condition ZZ/.test(l.message)),
	);
});

test("EvaluateQuest tries the ending suffixes first, then the assigned block (:175–219)", () => {
	resetPstJournal();
	// Two endings: the plain one needs QuestVar 1, the "A" one needs QuestVar 2.
	const svc = scene({
		gameVars: { QuestVar: 2 },
		questKeys: {
			"7/possibleEndings": "2",
			"7/completeChecks": "1",
			"7/cVar1": "QuestVar",
			"7/cValue1": "1",
			"7/cCondition1": "EQ",
			"7/descCompleted": "100",
			"7/completeChecksB": "1",
			"7/cVarB1": "QuestVar",
			"7/cValueB1": "2",
			"7/cConditionB1": "EQ",
			"7/descCompletedB": "101",
			"7/descAssigned": "102",
		},
	});
	assert.deepEqual(evaluateQuest(svc, 7), [1, "101"], "the B ending wins (:185–188)");

	// With neither ending satisfied the assigned block decides.
	svc.GetGameVar = () => 9;
	svc.GetINIQuestsKey = (tag, key, def = "") => {
		const map = {
			"7/possibleEndings": "2",
			"7/descAssigned": "102",
		};
		if (key.startsWith("completeChecks") || key.startsWith("assignedChecks"))
			return key.startsWith("completeChecks") ? "1" : "0";
		return map[`${tag}/${key}`] ?? def;
	};
	assert.deepEqual(evaluateQuest(svc, 7), [0, "102"], "no ending holds → assigned");

	// A quest whose checks fail everywhere — including the assigned block, which defaults
	// to "satisfied" when it has no checks at all — is invisible.
	svc.GetINIQuestsKey = (tag, key, def = "") => {
		if (key === "possibleEndings" || key === "completeChecks" || key === "assignedChecks")
			return "1";
		if (key === "cVar1" || key === "aVar1") return "QuestVar";
		if (key === "cValue1" || key === "aValue1") return "1";
		if (key === "cCondition1" || key === "aCondition1") return "EQ";
		return def;
	};
	assert.equal(evaluateQuest(svc, 7), null);
});

test("EvaluateAllQuests rebuilds both lists from init/questcount (:221–234)", () => {
	resetPstJournal();
	const svc = scene({
		gameVars: { A: 1, B: 0 },
		questKeys: {
			"init/questcount": "3",
			// 0 — assigned (A == 1) because its completion check fails first
			"0/completeChecks": "1",
			"0/cVar1": "A",
			"0/cValue1": "2",
			"0/assignedChecks": "1",
			"0/aVar1": "A",
			"0/aValue1": "1",
			"0/descAssigned": "200",
			// 1 — completed (B != 1)
			"1/completeChecks": "1",
			"1/cVar1": "B",
			"1/cValue1": "1",
			"1/cCondition1": "NE",
			"1/descCompleted": "201",
			// 2 — neither block holds, so the quest stays invisible
			"2/completeChecks": "1",
			"2/cVar1": "B",
			"2/cValue1": "1",
			"2/cCondition1": "EQ",
			"2/assignedChecks": "1",
			"2/aVar1": "B",
			"2/aValue1": "1",
		},
	});
	evaluateAllQuests(svc);
	assert.deepEqual(getQuests()[0], [[0, "200"]], ":229 the assigned list");
	assert.deepEqual(getQuests()[1], [[1, "201"]], "the completed list");

	// A second run starts from scratch, not from the old lists (:222–223).
	evaluateAllQuests(svc);
	assert.equal(getQuests()[0].length, 1, "rebuilt, not appended");
});

test("OpenQuestsWindow binds the page, its filters and the list (:86–139)", () => {
	resetPstJournal();
	const svc = scene({
		questKeys: { "init/questcount": "1", "0/assignedChecks": "0", "0/descAssigned": "200" },
	});
	const win = openQuestsWindow(svc);

	assert.deepEqual(svc.loaded.at(-1), ["GUIJRNL", 1], ":89");
	assert.equal(win.getControl(8).text, "S39433", ":95 Assigned");
	assert.equal(win.getControl(9).text, "S39434", ":97 Completed");
	assert.equal(win.getControl(5).text, "S46677", ":112 Back");
	assert.deepEqual(win.getControl(5).hotkeys, [{ key: GEM_KEY.ESCAPE, mod: 0, global: false }]);
	assert.equal(win.getControl(5).focused, true, ":115 Focus()");
	assert.equal(win.getControl(0).text, "S20636", ":118 Done");
	assert.equal(win.eventProxy, getQuestsList(), ":125 SetEventProxy(QuestsList)");
	assert.deepEqual(getQuestsList().binds, [{ name: "SelectedQuest", value: 0xffffffff }]);

	// :101–108 — the filters relabel the header and reclassify the list.
	win.getControl(9).actions.get(ControlAction.Click)();
	assert.equal(getSelectedQuestClass(), 1, ":106");
	assert.equal(win.getControl(0x10000005).text, "S39527", ":105 Completed Quests");
	win.getControl(8).actions.get(ControlAction.Click)();
	assert.equal(getSelectedQuestClass(), 0);
	assert.equal(win.getControl(0x10000005).text, "S38585", ":93 Assigned Quests");

	// Done closes the page (:118).
	win.getControl(0).actions.get(ControlAction.Click)();
	assert.equal(win.closed, true);
});

test("PopulateQuestsList prints '- <title>' and clears the pane (:147–154)", () => {
	resetPstJournal();
	const svc = scene({ questKeys: { "3/title": "300", "4/title": "301" } });
	const win = openQuestsWindow(svc);
	// The open rebuilt both lists from quests.ini (:127–128), so seed them here.
	getQuests()[0].push([3, "200"], [4, "201"]);
	populateQuestsList(svc);

	assert.deepEqual(
		getQuestsList().options.map((o) => o.text),
		["- S300", "- S301"],
		":151–153 the '- ' prefix is upstream's",
	);
	assert.equal(win.getControl(3).text, "", ":149 QuestDesc.Clear()");
	assert.equal(svc.vars.get("SelectedQuest"), null, ":148 the selection is dropped");
});

test("OnJournalQuestSelect prints the selected description (:141–145)", () => {
	resetPstJournal();
	const svc = scene();
	const win = openQuestsWindow(svc);
	getQuests()[0].push([3, "200"]);
	getQuestsList().actions.get(ControlAction.CustomAction)(); // no selection yet
	svc.vars.set("SelectedQuest", 0);
	getQuestsList().actions.get(ControlAction.CustomAction)();
	assert.equal(win.getControl(3).text, "S200", ":144 SetText(int(q[1]))");
});

/* ---------------------------------------------------------------- bestiary --- */

test("EvaluateAllBeasts keeps known beasts, splits them by class and sorts (:313–325)", () => {
	resetPstJournal();
	const svc = scene({
		known: [1, 2, 5],
		beastKeys: {
			"init/beastcount": "6",
			"1/class": "1",
			"2/class": "0",
			"5/class": "0",
			"3/class": "0",
		},
	});
	evaluateAllBeasts(svc);
	assert.deepEqual(getBeasts()[0], [2, 5], ":323–325 class 0, sorted");
	assert.deepEqual(getBeasts()[1], [1], "class 1");
});

test("OpenBeastsWindow builds the runtime picture and the list (:238–277)", () => {
	resetPstJournal();
	const svc = scene({
		known: [0],
		beastKeys: {
			"init/beastcount": "1",
			"0/class": "0",
			"0/name": "400",
			"0/desc0": "401",
			"0/imageKnown": "BEAST1",
		},
	});
	const win = openBeastsWindow(svc);

	assert.equal(win.getControl(5).text, "S20637", ":243 PC");
	assert.equal(win.getControl(6).text, "S20638", ":247 NPC");
	assert.equal(win.getControl(7).text, "S46677", ":252 Back");
	assert.equal(win.getControl(4).text, "S20636", ":258 Done");
	assert.equal(win.eventProxy, getBeastsList(), ":262");

	// :266–267 — CreateButton(8, 19, 19, 281, 441) with PICTURE|NO_IMAGE.
	const image = getBeastImage();
	assert.ok(image, "the runtime button exists");
	assert.equal(image.controlId, 8);
	assert.equal(image.flags, ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE);
	assert.deepEqual(
		[image.frame.x, image.frame.y, image.frame.w, image.frame.h],
		[19, 19, 281, 441],
	);

	// :304–309 — the picture resets to "default" and the list is a strref list.
	assert.equal(image.picture?.ref, "default", ":304 SetPicture('default')");
	assert.deepEqual(
		getBeastsList().options.map((o) => o.text),
		["S400"],
	);

	// Select → description strref and the known image (:284–287).
	svc.vars.set("SelectedBeast", 0);
	getBeastsList().actions.get(ControlAction.CustomAction)();
	assert.equal(win.getControl(2).text, "S401", ":284");
	assert.equal(image.picture?.ref, "BEAST1", ":286");

	// The PC/NPC switch (:290–299).
	onJournalNPCPress(svc);
	assert.equal(getSelectedBeastClass(), 1);
	onJournalPCPress(svc);
	assert.equal(getSelectedBeastClass(), 0);
});

test('a beast without imageKnown passes "", which clears and logs like Button_SetPicture (CHU-60)', () => {
	resetPstJournal();
	const svc = scene({
		known: [0],
		beastKeys: { "init/beastcount": "1", "0/class": "0", "0/name": "400", "0/desc0": "401" },
	});
	openBeastsWindow(svc);
	svc.vars.set("SelectedBeast", 0);
	const lines = captureLogs(() => onJournalBeastSelect(svc));
	assert.equal(getBeastImage().picture, null, "the picture is cleared");
	// GUIScript.cpp:3392–3396 — "" is a str that fails to load, not None.
	assert.ok(lines.some((l) => l.level === LogLevel.ERROR && /Neither picture/i.test(l.message)));
});

/* --------------------------------------------------------------------- log --- */

test("OpenLogWindow prints the last entries with the YEARS day counter (:330–361)", () => {
	resetPstJournal();
	// STARTTIME 100 + GameTime 86300 = 86400 → day 2.
	const journal = [
		{ Text: 500, GameTime: 0 },
		{ Text: 501, GameTime: 86300 },
	];
	const svc = scene({ journal, startTime: 100 });
	initJournalWindow(makeWindow("GUIJRNL:0"), svc); // :53–55 — the log's day origin
	const win = openLogWindow(svc);

	assert.deepEqual(svc.loaded.at(-1), ["GUIJRNL", 3], ":331");
	assert.equal(win.getControl(1).text, "S46677", ":334 Back");
	assert.equal(win.getControl(0).text, "S20636", ":340 Done");
	assert.equal(win.eventProxy, win.getControl(2), ":345");
	assert.equal(
		win.getControl(2).text,
		"[color=FFFF00]S19310 1:[/color] S500\n\n[color=FFFF00]S19310 2:[/color] S501\n\n",
		":359–361 the day header and the entry text",
	);
	assert.equal(win.focused, true, ":362 LogWindow.Focus()");
});

test("OpenLogWindow's empty journal prints nothing at all (:347–355)", () => {
	resetPstJournal();
	const svc = scene({ journal: [], startTime: 0 });
	const win = openLogWindow(svc);
	assert.equal(win.getControl(2).text, "", "no entries, no headers");
});

/* ------------------------------------------------------------ missing bits --- */

test("a pack without the authored controls logs each refusal (rule 12)", () => {
	resetPstJournal();
	const svc = scene();
	const win = makeWindow("GUIJRNL:0");
	win.getControl = () => null;
	const lines = captureLogs(() => initJournalWindow(win, svc));
	const warnings = lines.filter((l) => l.level === LogLevel.WARNING && l.owner === "pst/GUIJRNL");
	assert.equal(warnings.length, 4, "0, 1, 2 and 3 are named");
});

test("each page logs when its window is unavailable (rule 12)", () => {
	resetPstJournal();
	const svc = scene();
	svc.loadWindow = () => null;
	const lines = captureLogs(() => {
		openQuestsWindow(svc);
		openBeastsWindow(svc);
		openLogWindow(svc);
	});
	assert.equal(lines.filter((l) => l.level === LogLevel.ERROR).length, 3);
});

test("CloseAll closes the page and the top window behind it (:80–82)", () => {
	resetPstJournal();
	const svc = scene();
	const win = makeWindow("GUIJRNL:1");
	closeAll(win, svc);
	assert.equal(win.closed, true);
});

test("ToggleJournalWindow/OpenJournalWindow ask for GUIJRNL window 0 (:77–78)", () => {
	resetPstJournal();
	const svc = scene();
	captureLogs(() => {
		toggleJournalWindow(svc);
		openJournalWindow(svc);
	});
	assert.deepEqual(
		svc.loaded.map(([, id]) => id),
		[0, 0],
		"both loaders use the menu page",
	);
});
