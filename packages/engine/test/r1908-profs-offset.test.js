// r1908 — `SetupProfsWindow`'s two missing parameters (LUProfsSelection.py:51,73): `scroll`
// (the `if (scroll)` guards only decide whether ProfsScrollBar exists) and `profTableOffset`
// (the first weapprof row). Upstream's non-EE callers pass `False, 0`, and the port used to
// ignore both: it always wired the scrollbar and always started at row 8.
// The weapprof/Classes/ClassText/KitList tables are real `Table` objects over synthetic 2DA, so
// the row math is the engine's own.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { dcOpenProfsWindowIn } from "../src/GUIScripts/DualClass.js";
import { LUPROFS_TYPE_LEVELUP, setupProfsWindow } from "../src/GUIScripts/LUProfsSelection.js";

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
		setText() {},
		setState() {},
		setAction() {},
		setActionInterval() {},
		setVisible() {},
		bindDictVariable() {},
		setSprites() {},
		setPicture() {},
		setFlags() {},
		setTooltip() {},
		setVarAssoc() {},
		setStatus() {},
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
		getControl: (id) => {
			touched.push(id);
			if (!controls.has(id)) controls.set(id, control(id));
			return controls.get(id);
		},
		getControlFrame: () => ({ x: 0, y: 0, w: 10, h: 10 }),
		addSubviewInFrontOfView() {},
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
	};
	const svc = {
		gameData,
		getString: (ref) => `s:${ref}`,
		setVar() {},
		getAnimationFactory: () => null,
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

function run(f, opts = {}) {
	return setupProfsWindow(
		f.pc,
		LUPROFS_TYPE_LEVELUP,
		fakeWindow(f.touched),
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
