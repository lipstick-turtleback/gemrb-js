// r1460 — GUIOPTExtra ported (GUIScripts/GUIOPTExtra.py): the GemRB-extras button
// GUIOPT.py:90–101 adds to the options window, the window it opens, the
// GUIEnhancements toggles (GUIDefines.py:323–331 bits the engine already honours)
// and the gem-<ini> key editor. Also pins the GUIClasses primitives it needed
// (GView.CreateTextArea/SetPos, GWindow.ReparentSubview — GUIClasses.py:118–122,
// 183–185, 221–231) and the 2DA row-name case law (2DAImporter.cpp:61,66).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import {
	addGemRBOptionsButton,
	BlitFlags,
	Button,
	ButtonState,
	bindOptionsWindow,
	ControlAction,
	createButton,
	createTextArea,
	deleteControl,
	GUI_ENHANCEMENTS,
	groupINIKeys,
	guessControlType,
	Label,
	LabelFlags,
	openGemRBOptionsWindow,
	openGUIEnhancementsWindow,
	openINIConfigWindow,
	Point,
	parseIniSections,
	prepareBlankWindow,
	prepareINIKeyList,
	Region,
	registerScriptableWindow,
	reparentSubview,
	setGuiDictionary,
	setPos,
	Table,
	UNHARDCODED_SHARED,
	Window,
} from "@gemrb-js/engine";
import { portFiles } from "../../../scripts/port-roots.mjs";

/** A font stub with the metrics seam the TextContainer layout calls (lesson 24,
 * r1208; same shape as gui-textedit.test.js): 6px per character, and every
 * measure honours the target width so the wrapper converges. */
const font = {
	LineHeight: 12,
	stringSize(text, metrics) {
		let n = text.length;
		if (metrics?.size?.w > 0) n = Math.min(n, Math.floor(metrics.size.w / 6));
		if (metrics) metrics.numChars = n;
		return { w: n * 6, h: 12 };
	},
	stringSizeWidth(string, width = 0, out = null) {
		let n = string.length;
		if (width > 0) n = Math.min(n, Math.floor(width / 6));
		if (out) out.numChars = n;
		return n * 6;
	},
	print() {
		return 0;
	},
};

function buttonAt(id, region = new Region(100, 100, 61, 30)) {
	const button = new Button(region);
	button.controlId = id;
	return button;
}

function labelAt(id) {
	const label = new Label(new Region(10, 10, 100, 20), font, "");
	label.controlId = id;
	return label;
}

/**
 * A stand-in for the GUIOPT winpack. Window 10 is the autopause frame GUIOPTExtra
 * reuses as its host: controls 1–27 (17–27 are the "buddy label" buttons the
 * option helpers lock and route to the help area), the context-help TextArea at
 * 15 and the 0x10000000-prefixed authored labels. Window 5 is the extras menu
 * (buttons 0–2 and the text area at 3); window 4 is PST's equivalent.
 * @returns {(id: number) => Window} the pack's LoadWindow
 */
function guioptPack() {
	const made = new Map();
	const make = (id) => {
		const window = new Window(new Region(0, 0, 640, 480));
		window.controlId = id;
		if (id === 4 || id === 5) {
			for (const cid of [0, 1, 2]) window.addSubview(buttonAt(cid));
			createTextArea(window, 3, 10, 260, 600, 60, font).setText("");
			return window;
		}
		for (const cid of [
			0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 21, 22, 24, 25, 26, 27,
		]) {
			window.addSubview(buttonAt(cid));
		}
		createTextArea(window, 15, 10, 300, 200, 40, font).setText("");
		for (const cid of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 17, 18, 19, 20, 21, 22, 24, 27]) {
			window.addSubview(labelAt(cid + 0x10000000));
		}
		window.addSubview(labelAt(-1 + 0x10000000));
		window.addSubview(labelAt(0xb + 0x10000000));
		return window;
	};
	return (id) => {
		if (!made.has(id)) made.set(id, make(id));
		return made.get(id);
	};
}

/** The GemRB module facade GUIOPTExtra talks to (GUIOPTExtra.py:47–387). */
function optionsSvc(pack, gameType, { vars = new Map(), iniText = null } = {}) {
	const opened = [];
	return {
		gameType,
		opened,
		vars,
		loadWindow: (id) => {
			opened.push(id);
			return pack(id);
		},
		getString: (ref) => String(ref),
		getSystemVariable: (id) => (id === 1 ? 640 : id === 2 ? 480 : id === 6 ? "bg2ee.ini" : ""),
		getIniText: () => iniText,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		getOption: (name) => vars.get(name) ?? 0,
		setOption: (name, value) => vars.set(name, value),
		getView: (group) => (group === "OPTHELP" ? pack(10).getControl(15) : null),
		getFont: () => font,
		gs: { gameData: { getFactoryResource: () => null } },
	};
}

// ── GUIClasses primitives ───────────────────────────────────────────────────

test("r1460 reparentSubview moves a view into a parent and shifts its frame (GUIClasses.py:221–231)", () => {
	const window = guioptPack()(10);
	const view = buttonAt(50, new Region(100, 100, 61, 30));
	window.addSubview(view);
	const parent = window.getControl(12);
	parent.setFrame(new Region(40, 60, 100, 40));
	const moved = reparentSubview(window, view, parent);
	assert.equal(moved, view);
	assert.equal(view.superView, parent);
	// the frame becomes relative to the new parent
	assert.deepEqual([view.frame.x, view.frame.y, view.frame.w, view.frame.h], [60, 40, 61, 30]);
});

test("CHU-5 reparentSubview retires the old ref before re-registering the id (GUIScript.cpp:1951–1958)", () => {
	const window = guioptPack()(10);
	// a pack window carries its alias (GUIFactory::CreateWindow), so the button's ref is window-scoped
	registerScriptableWindow(window, "CHUH5TEST", 10);
	const created = createButton(window, 50, 100, 100, 61, 30);
	assert.ok(created, "CreateButton made the extra button");
	const before = created.firstScriptingRef();
	assert.ok(before, "CreateButton registered the button");
	const parent = window.getControl(12);
	const moved = reparentSubview(window, created, parent);
	assert.equal(moved, created);
	const live = created.scriptingRefs.filter((r) => r.scriptingGroup() !== "__DEL__");
	assert.equal(live.length, 1, "exactly one live ref after the move");
	assert.notEqual(live[0], before, "the id was registered afresh, not refused");
	assert.equal(
		created.scriptingRefs.filter((r) => r.scriptingGroup() === "__DEL__").length,
		1,
		"the old ref moved to the deleted group",
	);
});

test("r1460 createTextArea/SetPos use the GUIClasses laws (GUIClasses.py:118–122,183–185)", () => {
	const window = guioptPack()(10);
	const area = createTextArea(window, 9001, 10, 20, 50, 20, font);
	assert.ok(area);
	assert.equal(area.controlId, 9001);
	assert.deepEqual([area.frame.x, area.frame.y, area.frame.w, area.frame.h], [10, 20, 50, 20]);
	setPos(area, 70, 90);
	assert.deepEqual([area.frame.x, area.frame.y, area.frame.w, area.frame.h], [70, 90, 50, 20]);
});

test("r1460 Table::GetRowName keeps the authored case; lookups stay case-insensitive (2DAImporter.cpp:61,66,123–124)", () => {
	const table = new Table("2DA V1.0\n*\n\tVALUE\nMaximum_Frame_Rate\t30\nCHEATS\t1\n");
	assert.equal(table.getRowName(0), "Maximum_Frame_Rate");
	assert.equal(table.getRowName(1), "CHEATS");
	assert.equal(table.getRowIndex("maximum_frame_rate"), 0);
	assert.equal(table.queryField("Cheats", "VALUE"), "1");
});

// ── configparser mirror ─────────────────────────────────────────────────────

test("r1460 parseIniSections mirrors configparser's sections/keys, case and inline ';' comments (GUIOPTExtra.py:123–127)", () => {
	const text = [
		"stray = ignored",
		"# comment",
		"[resources]",
		"Maximum Frame Rate = 30   ; ticks",
		"Cheats=1",
		"[Movies]",
		"Intro = 1",
		"[Game Options]",
		"Key: value with spaces",
	].join("\n");
	const { sections, values } = parseIniSections(text);
	assert.deepEqual(sections, ["resources", "Movies", "Game Options"]);
	assert.equal(values.get("resources").get("Maximum Frame Rate"), "30");
	assert.equal(values.get("resources").get("Cheats"), "1");
	assert.equal(values.get("Game Options").get("Key"), "value with spaces");
	// keys before the first section are ignored, like configparser
	assert.equal(values.size, 3);
});

// ── PrepareINIKeyList / GuessControlType ────────────────────────────────────

const inimeta = new Table(
	"2DA V1.0\n*\n\tCONTROL\nMaximum_Frame_Rate\ttextedit\nCheats\tcheckbox\nSpacer\tnone\n",
);

const iniText = [
	"[resources]",
	"Maximum Frame Rate = 45",
	"Cheats = 0",
	"Zoom Lock = 1",
	"[Movies]",
	"Intro = 9",
].join("\n");

function iniSvc(overrides = {}) {
	return {
		getSystemVariable: (id) => (id === 6 ? "bg2ee.ini" : ""),
		getIniText: () => iniText,
		loadTable: (name) => (name === "inimeta" ? inimeta : null),
		...overrides,
	};
}

test("r1460 prepareINIKeyList lists inimeta rows first, then the ini's other keys (GUIOPTExtra.py:119–160)", () => {
	const keys = prepareINIKeyList(iniSvc());
	assert.deepEqual(
		keys.map(([key, type, value]) => [key, type, value]),
		[
			// table rows keep their order and lose the underscores
			["Maximum Frame Rate", "textedit", "45"],
			["Cheats", "checkbox", "0"],
			["Spacer", "none", null],
			// then the ini keys not in the table, in section order; Movies is ignored
			["Zoom Lock", "", "1"],
		],
	);
	// the description map lands on the known key
	assert.match(keys[0][3], /not drawing FPS/u);
});

test("r1460 guessControlType only guesses when the table has no type (GUIOPTExtra.py:162–175)", () => {
	assert.equal(guessControlType(["Cheats", "checkbox", "1"]), "checkbox");
	assert.equal(guessControlType(["Cheats", "", "1"]), "checkbox");
	assert.equal(guessControlType(["Cheats", "", "0"]), "checkbox");
	assert.equal(guessControlType(["Cheats", "", "2"]), "textedit");
	// the special list wins over the 0/1 rule
	assert.equal(guessControlType(["Bored Timeout", "", "0"]), "textedit");
	assert.equal(guessControlType(["Volume Music", "", "0"]), "textedit");
	assert.equal(guessControlType(["Gamma Level", "", "1"]), "textedit");
});

// ── AddGemRBOptionsButton ───────────────────────────────────────────────────

test("r1460 BG2:EE reparents the extras button into control 12 with the wide caption (GUIOPTExtra.py:59–66)", () => {
	const window = guioptPack()(10);
	const svc = optionsSvc(guioptPack(), "bg2ee");
	const returnFrame = window.getControl(11).frame;
	const extra = addGemRBOptionsButton(window, returnFrame, 0, -50, "GUIOSTCL", 0, svc);
	assert.ok(extra);
	assert.equal(extra.controlId, 50);
	const anchor = window.getControl(12);
	assert.equal(extra.superView, anchor);
	assert.equal(extra.frame.x, returnFrame.x - anchor.frame.x);
	assert.equal(extra.frame.y, returnFrame.y - 50 - anchor.frame.y);
	assert.equal(extra.text, "GEMRB OPTIONS"); // OPTBTN-1: upstream has three spaces
	assert.ok(extra.flags & 0x8, "CAPS (Button.h:33)");
});

test("r1460 classic BG2 keeps the button in place with the narrow caption (GUIOPTExtra.py:68–72)", () => {
	const pack = guioptPack();
	const window = pack(10);
	const extra = addGemRBOptionsButton(
		window,
		window.getControl(11).frame,
		0,
		-40,
		"GUBOTC",
		1,
		optionsSvc(pack, "bg2"),
	);
	assert.equal(extra.text, "GEMRB OPTIONS");
	assert.notEqual(extra.superView, window.getControl(12));
	assert.equal(extra.frame.y, window.getControl(11).frame.y - 40);
});

test("r1460 bindOptionsWindow adds the extras button at the authored offset per game (GUIOPT.py:88–101)", () => {
	const ee = guioptPack()(10);
	bindOptionsWindow(ee, optionsSvc(guioptPack(), "bg2ee"));
	const eeExtra = ee.getControl(50);
	assert.ok(eeExtra, "BG2:EE options window has the extras button");
	assert.equal(eeExtra.frame.y, ee.getControl(11).frame.y - 50 - ee.getControl(12).frame.y);

	const bg2 = guioptPack()(10);
	bindOptionsWindow(bg2, optionsSvc(guioptPack(), "bg2"));
	const bg2Extra = bg2.getControl(50);
	assert.ok(bg2Extra);
	assert.equal(bg2Extra.frame.y, bg2.getControl(11).frame.y - 40);
});

// ── OpenGemRBOptionsWindow ──────────────────────────────────────────────────

test("r1460 the extras menu wires Enhancements / Hidden options / Back on window 5 (GUIOPTExtra.py:47–57)", () => {
	const pack = guioptPack();
	const svc = optionsSvc(pack, "bg2ee");
	const opened = openGemRBOptionsWindow(svc);
	const menu = pack(5);
	assert.equal(opened, menu);
	assert.deepEqual(svc.opened, [5]);
	assert.equal(menu.getControl(0).text, "Enhancements");
	assert.equal(menu.getControl(1).text, "Hidden Options");
	assert.equal(menu.getControl(2).text, "Back");
	assert.equal(
		menu.getControl(3).text,
		"Small comforts over the original, and settings without their own page.",
	);
});

// ── OpenGUIEnhancementsWindow ───────────────────────────────────────────────

test("r1460 the enhancements window toggles exactly one GUIEnhancements bit per row (GUIOPTExtra.py:338–357)", () => {
	const pack = guioptPack();
	const vars = new Map([["GUIEnhancements", 0]]);
	const svc = optionsSvc(pack, "bg2ee", { vars });
	svc.getSystemVariable = (id) => (id === 1 ? 1366 : 768);
	svc.GetView = svc.getView;
	svc.getString = (ref) => {
		assert.equal(typeof ref, "number");
		return String(ref);
	};
	openGUIEnhancementsWindow(svc);
	const window = pack(10);
	// GUIOPT window 10's checkbox ids, in GUIOPTExtra.py:370 order. Row 8 is control 26 on the
	// EE windows (upstream's else branch: 8=26, 8t=27), and it owns GE_DIM_SPOKEN_CHOICES.
	const rows = [1, 2, 3, 5, 13, 25, 26];
	const bits = [
		GUI_ENHANCEMENTS.CONTAINERS,
		GUI_ENHANCEMENTS.TRY_IDENTIFY_ON_TRANSFER,
		GUI_ENHANCEMENTS.ALWAYS_OPEN_CONTAINER_ITEMS,
		GUI_ENHANCEMENTS.MARK_SCROLLS,
		GUI_ENHANCEMENTS.PERSISTENT_IDENTIFICATION,
		GUI_ENHANCEMENTS.SNAP_PORTWIN,
		GUI_ENHANCEMENTS.DIM_SPOKEN_CHOICES,
	];
	for (const [index, id] of rows.entries()) {
		const box = window.getControl(id);
		assert.ok(box, `row ${id} exists`);
		assert.equal(box.state, ButtonState.UNPRESSED, `row ${id} starts unchecked`);
		box.doToggle(); // Button.cpp:501–505, before the click callback.
		box.performAction(ControlAction.Click);
		if (index === 0) {
			const help = window.getControl(15);
			assert.match(help.queryText(), /^Chests, stashes/);
			assert.ok(Number.isFinite(help.getValue()));
		}
		assert.equal(vars.get("GUIEnhancements"), bits[index], `row ${id} owns its bit`);
		assert.equal(box.state, ButtonState.SELECTED, `row ${id} shows the new state`);
		box.doToggle(); // Button.cpp:501–505, before the click callback.
		box.performAction(ControlAction.Click);
		assert.equal(vars.get("GUIEnhancements"), 0, `row ${id} clears it again`);
	}
	// DEADOPT-1: the port always stops scrolling, so this one is on, gray and out of use
	const always = window.getControl(4);
	assert.equal(always.state, ButtonState.SELECTED);
	assert.ok(always.isDisabled());
	assert.equal(always.disabledBlit(), BlitFlags.GREY);
	assert.equal(vars.get("GUIEnhancements"), 0, "showing it does not change the stored bit");
});

test("r1460 the enhancements window labels its rows and drops the unused controls (GUIOPTExtra.py:359–387)", () => {
	const pack = guioptPack();
	openGUIEnhancementsWindow(optionsSvc(pack, "bg2ee"));
	const window = pack(10);
	// GUIOPTExtra.py:360–368 titles the label ids [5,6,7,8,9,11,22] in row order
	assert.equal(window.getControl(5 + 0x10000000).text, "New color for empty containers");
	const always = window.getControl(8 + 0x10000000);
	assert.equal(always.text, "Stop scrolling on focus loss");
	assert.ok(always.flags & LabelFlags.UseColor && always.textColor.r === 140, "gray (DEADOPT-1)");
	assert.equal(window.getControl(9 + 0x10000000).text, "Outline learnable scrolls");
	assert.equal(window.getControl(22 + 0x10000000).text, "Snap portrait window to top window");
	// The eighth row: its checkbox is 26 and its caption 27 (GUIOPTExtra.py:370–388), so the
	// caption is titled like the others instead of keeping a stale string.
	assert.equal(window.getControl(27 + 0x10000000)?.text, "Dim dialog replies already picked");
	assert.ok(window.getControl(26), "the eighth checkbox stays on the page");
	// DeleteControlsFrom(Window, 28) sweeps from 28 on, both ids (GUIOPTExtra.py:378, :392–398).
	assert.equal(window.getControl(28 + 0x10000000), null);
	assert.equal(window.getControl(31 + 0x10000000), null);
});

test("EXTRATITLE-1: the hidden options header fits a tall title font", () => {
	const pack = guioptPack();
	const label = pack(10).getControl(0x0fffffff);
	label.font = { ...font, LineHeight: 30 };
	prepareBlankWindow("Hidden options", "intro", [11, 14, 15, 16], [], optionsSvc(pack, "iwdee"));
	assert.deepEqual([label.frame.y, label.frame.h], [5, 30]);
});

// ── PrepareBlankWindow / OpenINIConfigWindow ────────────────────────────────

test("r1460 prepareBlankWindow keeps only the named controls and retitles the window (GUIOPTExtra.py:88–117)", () => {
	const pack = guioptPack();
	const window = prepareBlankWindow(
		"title",
		"intro",
		[11, 14, 15, 16],
		[1, 16, 17],
		optionsSvc(pack, "bg2ee"),
	);
	assert.equal(window, pack(10));
	const title = window.getControl(-1 + 0x10000000);
	assert.equal(title.text, "title");
	assert.deepEqual([title.frame.x, title.frame.y, title.frame.w, title.frame.h], [0, 10, 640, 20]);
	// used ids keep their control but lose the label
	assert.ok(window.getControl(11));
	assert.equal(window.getControl(12), null);
	assert.equal(window.getControl(12 + 0x10000000), null);
	assert.equal(window.getControl(15).text, "intro");
	// GUIOPTExtra.py:94 — the colour dict is a flat fill (GUIScript.cpp:2255–2257), not
	// a sprite: a Color stored as the background sprite threw on draw (no Frame).
	assert.equal(window.background, null);
	assert.deepEqual(
		[
			window.backgroundColor.r,
			window.backgroundColor.g,
			window.backgroundColor.b,
			window.backgroundColor.a,
		],
		[0, 0, 0, 180],
	);
});

/** What BG2:EE's settings file holds: the vendored defaults without comments. */
const defaultsIni = UNHARDCODED_SHARED["defaults.ini"];
const realMeta = new Table(UNHARDCODED_SHARED["inimeta.2da"]);

function hiddenGroups(gameType, text = defaultsIni) {
	const svc = iniSvc({ gameType, getIniText: () => text, loadTable: () => realMeta });
	return groupINIKeys(prepareINIKeyList(svc), svc);
}

test("HIDDENOPT-1: the hidden options stand in groups, and what is not used here comes last", () => {
	const groups = hiddenGroups("bg2ee");
	assert.deepEqual(
		groups.map(({ title }) => title),
		["Game rules", "View", "Text", "Sound", "Better left alone", "Not used here"],
	);
	const keys = groups.flatMap(({ rows }) => rows.map(({ key }) => key));
	assert.equal(new Set(keys).size, keys.length, "no key twice");
	// a page of its own, or another name for a key that is listed, or another game's setting
	for (const key of ["Volume Music", "Auto Pause State", "Display Subtitles", "EnableRollFeedback"])
		assert.ok(!keys.includes(key), key);
	for (const key of ["Colored Markers", "Infravision", "Heal Party on Rest", "Subtitles"])
		assert.ok(!keys.includes(key), `${key} has a switch on a normal page`);
	// DEADOPT-1: nothing reads these
	const idle = groups.at(-1).rows;
	for (const key of ["Always Run", "3D Acceleration", "Gamma Correction", "Translucent Shadows"])
		assert.ok(
			idle.some((row) => row.key === key),
			key,
		);
	assert.ok(idle.every((row) => row.idle));
	assert.deepEqual(
		groups.at(-2).rows.map(({ key }) => key),
		["Maximum Frame Rate", "Cheats", "Strref On", "Nightmare Mode"],
	);
	assert.ok(
		groups.flatMap(({ rows }) => rows).every(({ help }) => help),
		"every row says what it does",
	);
});

test("HIDDENOPT-1: a key nobody knows is still listed, and other games keep their own", () => {
	const groups = hiddenGroups("bg2ee", `${defaultsIni}\n[Game Options]\nBrand New Option = 7\n`);
	const other = groups.at(-3);
	assert.ok(other.rows.every((row) => row.idle && row.help));
	assert.equal(other.title, "Other settings in the file");
	assert.deepEqual(
		other.rows.map(({ key, value, control }) => [key, value, control]),
		[["Brand New Option", "7", "textedit"]],
	);
	const iwd2 = hiddenGroups("iwd2").flatMap(({ rows }) => rows);
	for (const key of ["EnableRollFeedback", "DefaultCharGenPointsPool", "Always Run", "Darkvision"])
		assert.ok(
			!/does nothing/u.test(iwd2.find((row) => row.key === key)?.help ?? "does nothing"),
			key,
		);
	assert.ok(!iwd2.some(({ key }) => key === "Gamma Correction"), "on the graphics page there");
});

/** The window over the real settings, 1024 pixels wide. */
function openHidden(t, vars = new Map()) {
	setGuiDictionary(vars);
	const pack = guioptPack();
	const svc = optionsSvc(pack, "bg2ee", { iniText: defaultsIni, vars });
	svc.loadTable = () => realMeta;
	svc.getSystemVariable = (id) => (id === 1 ? 1024 : id === 2 ? 768 : id === 6 ? "bg2ee.ini" : "");
	svc.GetView = svc.getView;
	svc.EnableCheatKeys = (flag) => vars.set("cheat keys", flag);
	const window = openINIConfigWindow(svc);
	t.after(() => {
		// the names of controls are global; the next window needs its own
		for (const control of [...window.controls]) control.clearScriptingRefs();
		window.clearScriptingRefs();
	});
	const labels = [];
	for (const base of [1000, 2000, 3000])
		for (let i = 0; window.getControl(base + i); i++)
			labels.push({ id: base + i, control: window.getControl(base + i) });
	const row = (text) => {
		const { id, control: label } = labels.find(({ control }) => control.text === text);
		return { label, value: window.getControl((id - (id % 1000)) * 10 + (id % 1000)) };
	};
	return { window, vars, labels, row };
}

const click = (box) => {
	box.doToggle(); // Button.cpp:501–505, before the click callback
	box.performAction(ControlAction.Click);
};

test("HIDDENOPT-1: columns with headings, values before names, nothing on top of each other", (t) => {
	const { window, labels, row } = openHidden(t);
	const at = (text) => row(text).label.frame;
	assert.equal(at("Game rules").y, at("View").y, "groups side by side");
	assert.ok(at("Game rules").x < at("View").x);
	assert.equal(row("Game rules").value, null, "a heading has no value");
	const { label, value } = row("Lock the zoom");
	assert.ok(value.frame.x + value.frame.w < label.frame.x);
	assert.ok(Math.abs(value.frame.y - label.frame.y) <= 5);
	// GEMTIP-1: the whole picture of a gem is drawn, 32 pixels with an empty edge of two (HIDDENOPT-4)
	assert.equal(value.frame.h, 32);
	assert.ok(
		row("Hit points over heads").value.frame.y - value.frame.y > value.frame.h,
		"with air between",
	);
	const middle = ({ y, h }) => y + h / 2;
	assert.ok(Math.abs(middle(value.frame) - middle(label.frame)) <= 2);
	const places = labels.map(({ control: { frame } }) => `${frame.x},${frame.y}`);
	assert.equal(new Set(places).size, places.length);
	const alone = at("Better left alone").y;
	for (const text of ["Story mode", "Hotkeys on tooltips", "Echo of the place"])
		assert.ok(at(text).y < alone, text);
	const lowest = Math.max(...labels.map(({ control }) => control.frame.y + control.frame.h));
	assert.ok(window.getControl(11).frame.y >= lowest, "the buttons are below the last row");
	const done = window.getControl(11).frame;
	assert.ok(done.y + done.h <= 768, "HIDDENCOL-1: all of it on one screen");
	assert.ok(window.getControl(123), "the control that makes the window scroll");
	const unused = row("Always run");
	assert.ok(at("Better left alone").y < unused.label.frame.y);
	assert.ok(unused.value.isDisabled() && unused.value.disabledBlit() === BlitFlags.GREY);
	assert.ok(!unused.label.isDisabled(), "pointing at the name still tells why");
	assert.ok(window.getControl(11).frame.x < window.getControl(14).frame.x, "Done, then Cancel");
});

test("FRACFRAME-1: a control stands on whole pixels, or its picture takes no click", () => {
	const box = new Button(new Region(0, 0, 10, 10));
	// a picture that is there from the second row on
	const asked = [];
	box.buttonImages[0] = { isPixelTransparent: (p) => asked.push(p) > 0 && p.y < 1 };
	box.setFrame(new Region(441.5, 575.4, 10.7, 10.2));
	assert.deepEqual([box.frame.x, box.frame.y, box.frame.w, box.frame.h], [441, 575, 10, 10]);
	const p = box.convertPointFromSuper(new Point(444, 578));
	assert.ok(box.hitTest(p));
	assert.deepEqual([asked[0].x, asked[0].y], [3, 3]);
	const made = new Button(new Region(1.5, 2.5, 3.5, 4.5)).frame;
	assert.deepEqual([made.x, made.y, made.w, made.h], [1, 2, 3, 4]);
});

test("DEADOPT-1: something in the engine reads every option that BG2:EE's pages show", () => {
	const pages = /GUIOPT|GUIScripts\/(iwd2|pst|bg1|iwd|how)\/|\/data\/|options-bridge/u;
	const code = portFiles()
		.filter((file) => !pages.test(file))
		.map((file) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8"))
		.join("\n");
	const listed = hiddenGroups("bg2ee").flatMap(({ rows }) =>
		rows.filter(({ idle }) => !idle).map(({ key }) => key),
	);
	const own = ["Colored Markers", "Enable Confirmation", "Locator Feedback Level"];
	const page = ["GUI Feedback Level", "Auto Pause State", "Auto Pause Center", "Tooltips", "Gore"];
	for (const key of [...listed, ...own, ...page])
		assert.ok(code.includes(`"${key}"`), `nothing reads "${key}"`);
});

test("HIDDENOPT-1: pointing at a row explains it, and a row moves everything it stands for", (t) => {
	const { window, vars, row } = openHidden(t, new Map([["Display Subtitles", 1]]));
	const movie = row("Movie subtitles");
	movie.label.performAction(ControlAction.HoverBegin);
	assert.match(window.getControl(15).queryText(), /subtitles in movies/u);
	assert.equal(movie.value.state, ButtonState.SELECTED, "on when either key is on");
	click(movie.value);
	assert.deepEqual([vars.get("Display Movie Subtitles"), vars.get("Display Subtitles")], [0, 0]);
	click(movie.value);
	assert.deepEqual([vars.get("Display Movie Subtitles"), vars.get("Display Subtitles")], [1, 1]);
	click(row("Cheat keys and console").value);
	assert.equal(vars.get("cheat keys"), 1, "the switch acts at once");
});

test("HIDDENOPT-2: a number field that is empty or holds nonsense leaves the setting alone", (t) => {
	const { vars, row } = openHidden(t, new Map([["Maximum Frame Rate", 30]]));
	const type = (text, into) => {
		into.setText(text);
		into.performAction(ControlAction.ValueChange);
	};
	const speed = row("Game speed").value;
	for (const text of ["", "0", "1", "-5", "fast", "2.5"]) type(text, speed);
	assert.equal(vars.get("Maximum Frame Rate"), 30, "a game speed of 0 would stop the clock");
	type("40", speed);
	assert.equal(vars.get("Maximum Frame Rate"), 40);
	type("0", row("Idle remarks after").value);
	assert.equal(vars.get("Bored Timeout"), 0, "0 means never here");
});

test("r1460 deleteControl clears the scripting refs and detaches the view (GUIClasses.py:197–200)", () => {
	const window = guioptPack()(10);
	const button = window.getControl(1);
	deleteControl(window, 1, "probe");
	assert.equal(window.getControl(1), null);
	assert.equal(button.superView, null);
});

for (const [button, keeps] of [
	["Cancel", false],
	["Done", true],
])
	test(`HIDDENOPT-3: a name ticks its box, and ${button} ${keeps ? "keeps" : "undoes"} the changes`, (t) => {
		const start = [
			["Display Subtitles", 1],
			["HP Over Head", 0],
			["Maximum Frame Rate", 30],
		];
		const { window, vars, row } = openHidden(t, new Map(start));
		click(row("Movie subtitles").value);
		row("Hit points over heads").label.performAction(ControlAction.Click);
		row("Cheat keys and console").label.performAction(ControlAction.Click);
		const speed = row("Game speed").value;
		speed.setText("40");
		speed.performAction(ControlAction.ValueChange);
		const changed = [0, 1, 40];
		const now = () => start.map(([key]) => vars.get(key));
		assert.deepEqual(now(), changed);
		assert.equal(vars.get("cheat keys"), 1);
		window.getControl(keeps ? 11 : 14).performAction(ControlAction.Click);
		assert.deepEqual(now(), keeps ? changed : start.map(([, value]) => value));
		assert.equal(vars.get("cheat keys"), keeps ? 1 : 0, "and in the engine too");
	});

for (const gameType of ["iwdee", "bgee", "bg2ee"])
	for (const keep of [false, true])
		test(`ENHCANCEL-1: ${gameType} captions toggle one bit and ${keep ? "Done saves" : "Cancel restores"} the whole mask`, () => {
			const vars = new Map([["GUIEnhancements", 128]]);
			const svc = optionsSvc(guioptPack(), gameType, { vars });
			let saves = 0;
			svc.saveConfig = () => {
				saves++;
			};
			svc.GetView = svc.getView;
			const win = openGUIEnhancementsWindow(svc);
			if (gameType === "iwdee")
				for (const [id, buddy, caption] of [
					[1, 17, 5],
					[2, 18, 6],
					[3, 19, 7],
					[4, 20, 8],
					[5, 21, 9],
					[13, 22, 11],
					[25, 24, 22],
				]) {
					const gem = win.getControl(id).frame;
					const hit = win.getControl(buddy).frame;
					assert.deepEqual(hit, win.getControl(0x10000000 + caption).frame);
					assert.equal(gem.y + gem.h / 2, hit.y + hit.h / 2);
					assert.equal(gem.x - hit.x - hit.w, 12);
				}
			assert.ok(win.getControl(25).isDisabled(), "no snapping at 640 pixels");
			win.getControl(24).performAction(ControlAction.Click);
			win.getControl(20).performAction(ControlAction.Click);
			assert.equal(vars.get("GUIEnhancements"), 128);
			win.getControl(18).performAction(ControlAction.Click);
			const changed = 128 | GUI_ENHANCEMENTS.TRY_IDENTIFY_ON_TRANSFER;
			assert.equal(vars.get("GUIEnhancements"), changed);
			win.getControl(keep ? 11 : 14).performAction(ControlAction.Click);
			assert.equal(vars.get("GUIEnhancements"), keep ? changed : 128);
			assert.equal(saves, keep ? 1 : 0);
		});

test("IWD:EE lists a setting on only one page", () => {
	const keys = hiddenGroups("iwdee").flatMap((group) => group.rows.map((row) => row.key));
	for (const key of [
		"Maximum HP",
		"Zoom Lock",
		"3E Thief Sneak Attack",
		"HP Over Head",
		"Suppress Extra Difficulty Damage",
	])
		assert.ok(!keys.includes(key), key);
	assert.ok(keys.includes("Story Mode"));
});
