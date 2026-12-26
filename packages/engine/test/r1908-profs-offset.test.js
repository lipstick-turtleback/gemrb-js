// r1908 — `SetupProfsWindow`'s two missing parameters (LUProfsSelection.py:51,73): `scroll`
// (the `if (scroll)` guards only decide whether ProfsScrollBar exists) and `profTableOffset`
// (the first weapprof row). Upstream's non-EE callers pass `False, 0`, and the port used to
// ignore both: it always wired the scrollbar and always started at row 8.
// The weapprof/Classes/ClassText/KitList tables are real `Table` objects over synthetic 2DA, so
// the row math is the engine's own.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { dcOpenProfsWindowIn } from "../src/GUIScripts/DualClass.js";
import { openProfsWindow } from "../src/GUIScripts/GUICG9.js";
import {
	LUPROFS_TYPE_DUALCLASS,
	LUPROFS_TYPE_LEVELUP,
	setupProfsWindow,
} from "../src/GUIScripts/LUProfsSelection.js";

/** 12 weapprof rows; the last one is 2WEAPON so getRowIndex has a target. */
function weapprof() {
	const lines = ["2DA V1.0", "0", "ID NAME DESC FIGHTER MAGE"];
	for (let i = 0; i < 12; i++) {
		const row = i === 11 ? "2WEAPON" : `ROW${i}`;
		lines.push(`${row} ${30 + i} ${1000 + i} ${2000 + i} 1 1`);
	}
	return new Table(lines.join("\n"));
}

function control(id) {
	const c = {
		id,
		value: 0,
		frame: { x: 0, y: 0, w: 10, h: 10 },
		setFrameOrigin() {},
		setFrame() {},
		setAlignment() {},
		setText(value) {
			c.text = value;
		},
		setState(value) {
			c.state = value;
		},
		setAction(action, handler) {
			if (action === ControlAction.Click) c.click = handler;
		},
		setActionInterval() {},
		setVisible() {},
		bindDictVariable() {},
		setSprites() {},
		images: [],
		setImage(type, image) {
			c.images.push([type, image]);
		},
		setPicture() {},
		setFlags() {},
		setTooltip() {},
		setVarAssoc() {},
		setStatus() {},
		// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
		makeDefault: Button.prototype.makeDefault,
		makeEscape: Button.prototype.makeEscape,
		setHotKey() {},
		hasFlags: () => false,
		getFlags: () => 0,
	};
	return c;
}

/** Records every control id the setup asks for, so an unwired scrollbar is observable. */
function fakeWindow(touched) {
	const controls = new Map();
	return {
		controls,
		getControl: (id) => {
			touched.push(id);
			if (!controls.has(id)) controls.set(id, control(id));
			return controls.get(id);
		},
		getControlFrame: () => ({ x: 0, y: 0, w: 10, h: 10 }),
		addSubviewInFrontOfView() {},
		addSubview() {},
		displayModal() {},
	};
}

function fixture() {
	const touched = [];
	const gameData = {
		loadTable: (name) => {
			if (name === "weapprof") return weapprof();
			if (name === "profs") return new Table("2DA V1.0\n0\nRATE FIRST_LEVEL\nFIGHTER 4 4");
			return null; // clasweap is BG1/IWD1-only
		},
		// ProfsRedraw's Star.SetSprites("GUIPFC", …) reads the BAM through gameData
		// (GemRB.Button_SetSprites, GUIScript.cpp:2386–2419).
		getFactoryResource: () => ({ getFrame: () => null }),
	};
	const svc = {
		gameData,
		getString: (ref) => `s:${ref}`,
		setVar() {},
	};
	// CommonTables.py:41–54 — the class tables are the module's own globals, not a bag on the
	// facade; the harness loads them the way CommonTables.Load() does at boot (r2090/FA-52).
	resetCommonTables();
	loadCommonTables({
		gameType: "bg2ee",
		hasResource: () => true,
		loadTable: (name) =>
			name === "classes"
				? new Table("2DA V1.0\n0\nMULTI\nFIGHTER *")
				: name === "clastext"
					? new Table("2DA V1.0\n0\nCLASSID\nFIGHTER 2")
					: new Table("2DA V1.0\n0\nPROFICIENCY UNUSABLE\n* 0"),
	});
	const pc = { getStat: (stat) => (stat === 232 ? 2 : stat === 34 ? 1 : 0) }; // IE_CLASS, IE_LEVEL
	return { touched, gameData, svc, pc };
}

function run(f, opts = {}, win = fakeWindow(f.touched)) {
	return setupProfsWindow(
		f.pc,
		LUPROFS_TYPE_LEVELUP,
		win,
		() => {},
		[1],
		[2],
		0,
		opts.scroll ?? true,
		opts.offset ?? 8,
		f.svc,
	);
}

test("the default offset is 8: the first four weapprof rows are skipped (:73)", () => {
	const f = fixture();
	const sel = run(f);

	assert.equal(sel.rows.length, 4, "12 rows − 8");
	assert.equal(sel.rows[0].profID, 38, "row 8 of the table, not row 0");
	assert.equal(sel.rows.at(-1).profID, 41);
});

test("profTableOffset 0 reads the whole table — the non-EE caller's law", () => {
	const f = fixture();
	const sel = run(f, { offset: 0 });

	assert.equal(sel.rows.length, 12);
	assert.equal(sel.rows[0].profID, 30, "row 0 of the table");
});

test("scroll=false never touches the scrollbar control (:86–160)", () => {
	const off = fixture();
	run(off, { scroll: false });
	assert.equal(
		off.touched.includes(108),
		false,
		"control 108 (the level-up bar) is not even looked up",
	);

	const on = fixture();
	run(on, { scroll: true });
	assert.equal(on.touched.includes(108), true, "…and it is, when scroll is on");
});

test("DCClass's profs window branches on IsBG2OrEE — which is BG2 families only (:462–471)", () => {
	const argsFor = (gameType) => {
		const calls = [];
		dcOpenProfsWindowIn(
			{
				pc: {},
				className: "THIEF",
				newClassId: 0,
				svc: {
					gameType,
					getString: (r) => `s:${r}`,
					loadWindow: () => fakeWindow([]),
					gameData: {
						loadTable: () => ({ queryFieldSigned: () => 22 }),
					},
				},
			},
			{ setup: (...a) => (calls.push(a), null) },
		);
		return calls[0];
	};

	const ee = argsFor("bg2ee");
	assert.equal(ee[7], true, "EE keeps the scrollbar");
	assert.equal(ee[8], 8, "EE keeps the offset");
	assert.equal(ee[9].gameType, "bg2ee", "the services object stays last");

	// GameCheck.py:39–40 — `IsBG2OrEE` is literally `GameType in ["bg2", "bg2ee"]`, confusing
	// name and all: classic BG2 keeps the defaults, not the `False, 0` branch.
	const classic = argsFor("bg2");
	assert.equal(classic[7], true, "classic BG2 also keeps the scrollbar");
	assert.equal(classic[8], 8, "classic BG2 also keeps the offset");

	// The else branch is for the other games (IWD, PST, BG1).
	const other = argsFor("bg1");
	assert.equal(other[7], false, "BG1 passes False");
	assert.equal(other[8], 0, "BG1 passes 0");
	assert.equal(other[9].gameType, "bg1");
});

test("ProfsRedraw gives every star GUIPFC's frame in all four states, via Button_SetSprites (:365)", () => {
	const f = fixture();
	const asked = [];
	// GemRB.Button_SetSprites (GUIScript.cpp:2386–2419) resolves the BAM once and copies
	// the same frame into Unpressed/Pressed/Selected/Disabled.
	f.gameData.getFactoryResource = (ref, type, silent) => {
		asked.push([ref, type, silent]);
		return { getFrame: (cycle, frame) => ({ cycle, frame }) };
	};
	const win = fakeWindow(f.touched);
	run(f, { offset: 0 }, win);

	// One Button_SetSprites call per star button, each resolving the BAM itself.
	assert.ok(asked.length > 0, "the star BAM was resolved");
	for (const call of asked) assert.deepEqual(call, ["GUIPFC", 0x3e8 /* IE_BAM_CLASS_ID */, false]);
	const stars = [...win.controls.values()].filter((c) => c.images.length);
	assert.ok(stars.length > 0, "the star buttons were reached");
	for (const star of stars) {
		assert.equal(star.images.length, 4, "one frame per button state (:365)");
		for (const [type, image] of star.images) {
			assert.deepEqual(image, { cycle: 0, frame: 0 }, 'SetSprites("GUIPFC", 0,0,0,0,0)');
			assert.ok(type >= 0 && type <= 3, `button image slot ${type}`);
		}
	}
});

// LUProfsSelection.py:96–146,249–282,315–373,399–449.
function classicPicker(gameType) {
	const f = fixture();
	const win = fakeWindow(f.touched);
	const offset = gameType === "bg1" ? IE.IE_PROFICIENCYBASTARDSWORD : 0;
	const names = Array.from({ length: 15 }, (_, i) => "ROW" + i);
	const ids = gameType === "bg1" ? 0 : IE.IE_PROFICIENCYBASTARDSWORD;
	const tables = {
		weapprof: new Table(
			[
				"2DA V1.0",
				"0",
				"ID NAME DESC",
				...names.map((name, i) => name + " " + (ids + i) + " " + (1000 + i) + " " + (2000 + i)),
			].join("\n"),
		),
		clasweap: new Table(
			[
				"2DA V1.0",
				"0",
				names.slice().reverse().join(" "),
				"FIGHTER " +
					names
						.map((_, i) => ([0, 7, 8, 14].includes(i) ? 4 : 0))
						.reverse()
						.join(" "),
			].join("\n"),
		),
		profsmax: new Table("2DA V1.0\n0\nFIRST_LEVEL OTHER_LEVELS\nFIGHTER 2 3"),
	};
	const load = f.gameData.loadTable;
	f.gameData.loadTable = (name) => tables[name] ?? load(name);
	const stats = new Map([
		[IE.IE_CLASS, 2],
		[IE.IE_LEVEL, 1],
		[IE.IE_PROFICIENCYBASTARDSWORD, 1],
	]);
	const pc = {
		getStat: (stat) => stats.get(stat) ?? 0,
		setBase: (stat, value) => stats.set(stat, value),
		createDerivedStats() {},
	};
	const svc = { ...f.svc, gameType, loadWindow: () => win, getVar: () => null, setNextScript() {} };
	const setup = (type) =>
		setupProfsWindow(pc, type, win, () => {}, [1, 0, 0], [16, 0, 0], 0, false, 0, svc);
	return { pc, win, svc, setup, stats, offset };
}

test("BG1 reads and saves relative proficiency IDs, respects class limits and uses the eighth row", () => {
	const { win, pc, setup, offset, stats } = classicPicker("bg1");
	const picker = setup(LUPROFS_TYPE_LEVELUP);
	assert.equal(picker.rows[0].current, 1);
	assert.equal(picker.pointsLeft, 4);
	assert.equal(win.getControl(3).state, ButtonState.DISABLED);
	win.getControl(24).click();
	assert.equal(win.getControl(42).text, "s:2007");
	win.getControl(15).click();
	assert.equal(picker.rows[7].current, 1);
	for (let i = 0; i < 3; i++) win.getControl(1).click();
	assert.equal(picker.rows[0].current, 3);
	assert.equal(picker.pointsLeft, 1);
	picker.save(pc);
	assert.equal(stats.get(offset), 3);
	assert.equal(stats.get(offset + 7), 1);
	assert.equal(stats.has(0), false);
});

test("BG1 chargen starts at row zero with the first-level cap and no scrollbar", () => {
	const { win, pc, svc } = classicPicker("bg1");
	win.focus = () => {};
	const { selection } = openProfsWindow(pc, svc);
	assert.equal(selection.rows[0].profID, IE.IE_PROFICIENCYBASTARDSWORD);
	assert.ok(!win.controls.has(78));
	for (let i = 0; i < 3; i++) win.getControl(11).click();
	assert.equal(selection.rows[0].current, 2);
	assert.equal(selection.pointsLeft, 2);
});

for (const [type, plus, label, star, area] of [
	[LUPROFS_TYPE_LEVELUP, 150, 108, 115, 42],
	[LUPROFS_TYPE_DUALCLASS, 78, 126, 92, 74],
]) {
	test(`IWD proficiency second column paints and binds the same rows (type ${type})`, () => {
		const { win, setup } = classicPicker("how");
		const picker = setup(type);
		assert.equal(win.getControl(0x10000000 + label).text, "s:1008");
		assert.equal(
			win.getControl(0x10000000 + label + (type === LUPROFS_TYPE_LEVELUP ? 6 : 12)).text,
			"s:1014",
		);
		assert.ok(win.controls.has(star + 34));
		assert.equal(win.getControl(plus + 2).state, ButtonState.DISABLED);
		win.getControl(plus + 12).click();
		assert.equal(win.getControl(area).text, "s:2014");
		assert.equal(picker.rows[14].current, 1);
		win.getControl(plus + 13).click();
		assert.equal(picker.rows[14].current, 0);
		assert.equal(picker.pointsLeft, 4);
	});
}

test("BG1 dual-class save moves previous ranks to the high bits", () => {
	const { win, pc, setup, stats, offset } = classicPicker("bg1");
	const picker = setup(LUPROFS_TYPE_DUALCLASS);
	assert.equal(win.getControl(74).text, "s:9588");
	assert.ok(!win.controls.has(66));
	win.getControl(50).click();
	picker.save(pc);
	assert.equal(stats.get(offset), 9);
	assert.equal(stats.has(0), false);
});

// DUALHINT-1 / DOTS-1 — every dual-class arm opens with 9588 (LUProfsSelection.py:125–161), and
// BG2:EE's text of it needs the five rank lines set before it is read.
test("BG2:EE's dual-class page opens with the help text and its five rank lines", () => {
	const { win, setup, svc } = classicPicker("bg2ee");
	const tokens = new Map();
	svc.SetToken = (name, value) => tokens.set(name, value);
	svc.getString = (ref) => (ref === 9588 ? `help ${tokens.get("DOTS1")}` : `s:${ref}`);
	setup(LUPROFS_TYPE_DUALCLASS);
	assert.equal(win.getControl(74).text, "help s:32116");
	assert.deepEqual([...tokens.keys()], ["DOTS1", "DOTS2", "DOTS3", "DOTS4", "DOTS5"]);
	assert.equal(tokens.get("DOTS5"), "s:32120");
	const classic = classicPicker("bg2");
	classic.svc.SetToken = () => assert.fail("classic BG2 has no such tokens");
	classic.setup(LUPROFS_TYPE_DUALCLASS);
	assert.equal(classic.win.getControl(74).text, "s:9588");
});
