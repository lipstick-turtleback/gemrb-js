// SPDX-License-Identifier: GPL-2.0-or-later
// r1978 — iwd2/CharGen.py … CharGen8.py: the eight chargen step pages. Each page is a couple
// of stat writes plus CharOverview.UpdateOverview(n); this file pins both the writes and the
// step each page lights in the overview.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/* ------------------------------------------------------------------ tables */

/** A 2DA stand-in; rows by name (or index), columns by name (or index). */
function table(rows) {
	const names = Object.keys(rows);
	const cols = [
		...new Set(names.flatMap((n) => Object.keys(rows[n]).filter((k) => Number.isNaN(Number(k))))),
	];
	return {
		getRowCount: () => names.length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => {
			const i = names.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		getColumnIndex: (name) => {
			const i = cols.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		queryField: (row, col) => {
			const key = typeof row === "number" ? (names[row] ?? row) : row;
			const cell = rows[key];
			if (cell === undefined) return "";
			const name = typeof col === "number" ? cols[col] : col;
			const value = (name !== undefined ? cell[name] : undefined) ?? cell[col] ?? cell[String(col)];
			return value === undefined ? "" : value;
		},
		findTableValue: () => -1,
	};
}

const empty = () => table({});

function installTables(overrides = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => overrides[name] ?? empty(),
	});
	return getCommonTables();
}

/* -------------------------------------------------------------------- stubs */

function control(id) {
	return {
		id,
		text: null,
		state: undefined,
		actions: new Map(),
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setAction(k, fn) {
			this.actions.set(k, fn);
		},
		// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
		makeDefault: Button.prototype.makeDefault,
		makeEscape: Button.prototype.makeEscape,
		setHotKey() {},
		setFlags() {},
		setPicture() {},
		appendText() {},
		clear() {},
		Frame: () => ({ x: 0, y: 0, w: 10, h: 10 }),
	};
}

/** The GUICG 0 frame the overview builds (step buttons 0–7, persistent 8/11/13/15/16). */
function frameWindow() {
	const controls = new Map();
	for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 15, 16]) {
		controls.set(id, control(id));
	}
	return {
		controls,
		focused: false,
		proxy: undefined,
		getControl: (id) => controls.get(id) ?? null,
		focus() {
			this.focused = true;
		},
		close() {},
		setEventProxy(p) {
			this.proxy = p;
		},
		Frame: () => ({ x: 0, y: 0, w: 800, h: 600 }),
	};
}

function spySvc({ vars = {}, pc = null } = {}) {
	const calls = [];
	const varMap = new Map(Object.entries({ Slot: 1, ...vars }));
	const win = frameWindow();
	const startWin = {
		disabled: null,
		setDisabled(v) {
			this.disabled = v;
		},
	};
	const svc = {
		// the real binding (GUIScript.cpp:1379–1395), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		Control_SetText: (ctrl, text) => PY_BINDINGS.Control_SetText(svc, ctrl, text),
		calls,
		win,
		startWin,
		game: { findPC: (slot) => (Number(slot) === 1 ? pc : null) },
		hasFeature: () => false,
		getVar: (name) => varMap.get(name) ?? null,
		GetVar: (name) => varMap.get(name) ?? null,
		setVar: (name, v) => varMap.set(name, v),
		getString: (ref) => `str${ref}`,
		GetString: (ref) => `str${ref}`,
		GetToken: () => null,
		loadTable: () => null,
		LoadTable: () => null,
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return win;
		},
		getView: (name) => (name === "STARTWIN" ? startWin : null),
		GetView: (name) => (name === "STARTWIN" ? startWin : null),
		setNextScript: (name) => calls.push(["setNextScript", name]),
		getPlayerStat: () => 0,
		GetPlayerStat: () => 0,
		setPlayerStat: (who, stat, value, pcf) => {
			calls.push(["SetPlayerStat", who, stat, value, pcf]);
			return 1;
		},
	};
	svc.SetPlayerStat = (who, stat, value, pcf = true) =>
		calls.push(["SetPlayerStat", who, stat, value, pcf]);
	svc.SetVar = (name, v) => varMap.set(name, v);
	svc.SetToken = (name, v) => calls.push(["SetToken", name, v]);
	svc.CreatePlayer = (ref, slot) => calls.push(["CreatePlayer", ref, slot]);
	return svc;
}

/** The step button that UpdateOverview lights for step `n` is control `n - 1`. */
function litStep(svc) {
	return svc.win.controls.size === 0
		? -1
		: [...svc.win.controls.values()].findIndex((c) => c.state === ButtonState.ENABLED);
}

/* -------------------------------------------------------------------- tests */

test("r1978 the eight chargen pages are iwd2's, not bg2's", () => {
	for (const name of [
		"CharGen",
		"CharGen2",
		"CharGen3",
		"CharGen4",
		"CharGen5",
		"CharGen6",
		"CharGen7",
		"CharGen8",
	]) {
		const iwd2 = resolveGuiScriptModule("iwd2", name);
		const bg2 = resolveGuiScriptModule("bg2", name);
		assert.equal(typeof iwd2.onLoad, "function", `${name} resolves to an iwd2 module`);
		assert.notEqual(iwd2, bg2, `${name}: the iwd2 page is its own file`);
	}
});

test("r1978 CharGen builds charbase in the chargen slot and disables STARTWIN (CharGen.py:8–16)", () => {
	const svc = spySvc({ vars: { Slot: 3, HatedRace: 7, Class: 9 } });
	resolveGuiScriptModule("iwd2", "CharGen").onLoad(svc);
	const clearName = svc.calls.some(
		(c) => c[0] === "SetToken" && c[1] === "CHARNAME" && c[2] === "",
	);
	assert.ok(clearName, "the name of the hero before is gone (FRESHHERO-1)");
	assert.deepEqual([svc.getVar("HatedRace"), svc.getVar("Class")], [0, 0], "and the other choices");
	assert.deepEqual(
		svc.calls[0],
		["CreatePlayer", "charbase", 3 | 0x8000],
		":11 — the slot is under construction",
	);
	assert.equal(svc.startWin.disabled, true, ":13 — SetDisabled(True)");
	assert.equal(litStep(svc), 0, ":14 — step 1");
});

test("r1978 CharGen2 writes the gender into IE_SEX (CharGen2.py:9–13)", () => {
	const svc = spySvc({ vars: { Gender: 1 } });
	resolveGuiScriptModule("iwd2", "CharGen2").onLoad(svc);
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "SetPlayerStat"),
		["SetPlayerStat", 1, IE.IE_SEX, 1, true],
		':11 SetPlayerStat(MyChar, IE_SEX, GetVar("Gender"))',
	);
	assert.equal(litStep(svc), 1, ":12 — step 2");
});

test("r1978 CharGen3 splits the race from the subrace (CharGen3.py:9–19)", () => {
	// picking the base race leaves the subrace at 0
	const plain = spySvc({ vars: { BaseRace: 5, Race: 5 } });
	resolveGuiScriptModule("iwd2", "CharGen3").onLoad(plain);
	const writes = plain.calls.filter((c) => c[0] === "SetPlayerStat").map((c) => [c[2], c[3]]);
	assert.deepEqual(
		writes,
		[
			[IE.IE_RACE, 5],
			[IE.IE_SUBRACE, 0],
		],
		':18–19 — "no subrace"',
	);

	// a subrace keeps its base race and stores only the low byte
	const sub = spySvc({ vars: { BaseRace: 5, Race: 0x0106 } });
	resolveGuiScriptModule("iwd2", "CharGen3").onLoad(sub);
	const subWrites = sub.calls.filter((c) => c[0] === "SetPlayerStat").map((c) => [c[2], c[3]]);
	assert.deepEqual(
		subWrites,
		[
			[IE.IE_RACE, 5],
			[IE.IE_SUBRACE, 0x06],
		],
		":20 — race & 255",
	);
	assert.equal(litStep(sub), 2, ":21 — step 3");
});

test("r1978 CharGen4 writes the class, the kit id and the class levels (CharGen4.py:16–37)", () => {
	installTables({ classes: table({ FIGHTER: { CLASSID: 2 }, CAVALIER: { CLASSID: 13 } }) });
	const svc = spySvc({ vars: { BaseClass: 5, Class: 2 } });
	resolveGuiScriptModule("iwd2", "CharGen4").onLoad(svc);
	const writes = svc.calls.filter((c) => c[0] === "SetPlayerStat");
	assert.deepEqual(writes[0], ["SetPlayerStat", 1, IE.IE_CLASS, 5, true], ":20");
	// row 5 (0-based) is CAVALIER → CLASSID 13
	assert.deepEqual(writes[1], ["SetPlayerStat", 1, IE.IE_KIT, 13, true], ":27–28");
	const levelWrites = writes.slice(2).map((c) => [c[2], c[3]]);
	assert.deepEqual(
		levelWrites.slice(0, LEVELS.length),
		LEVELS.map((stat) => [stat, 0]),
		":33–34 — every class level is zeroed",
	);
	assert.deepEqual(levelWrites.at(-1), [LEVELS[4], 1], ":35 — LEVELS[Class-1] = 1");

	// a base-class pick writes kit 0 without touching the table
	const plain = spySvc({ vars: { BaseClass: 5, Class: 5 } });
	resolveGuiScriptModule("iwd2", "CharGen4").onLoad(plain);
	assert.deepEqual(
		plain.calls.filter((c) => c[0] === "SetPlayerStat")[1],
		["SetPlayerStat", 1, IE.IE_KIT, 0, true],
		":23–24 — Kit == Class means no kit",
	);
	resetCommonTables();
});

test("r1978 CharGen6 writes every rolled ability from ability.2da (CharGen6.py:10–20)", () => {
	installTables({ ability: table({ STR: { 3: IE.IE_STR }, DEX: { 3: IE.IE_DEX } }) });
	const svc = spySvc({ vars: { "Ability 0": 18, "Ability 1": 12 } });
	resolveGuiScriptModule("iwd2", "CharGen6").onLoad(svc);
	const writes = svc.calls.filter((c) => c[0] === "SetPlayerStat").map((c) => [c[2], c[3]]);
	assert.deepEqual(
		writes,
		[
			[IE.IE_STR, 18],
			[IE.IE_DEX, 12],
		],
		":16–17 — column 3 names the stat, `Ability <i>` the value",
	);
	assert.equal(litStep(svc), 5, ":19 — step 6");
	resetCommonTables();
});

test("r1978 the three overview-only pages light their own step", () => {
	for (const [name, step] of [
		["CharGen5", 5],
		["CharGen7", 7],
		["CharGen8", 8],
	]) {
		const svc = spySvc();
		resolveGuiScriptModule("iwd2", name).onLoad(svc);
		assert.equal(litStep(svc), step - 1, `${name}: step ${step}`);
		assert.equal(
			svc.calls.some((c) => c[0] === "SetPlayerStat" || c[0] === "CreatePlayer"),
			false,
			`${name} writes no stat`,
		);
	}
});

test("every page the scripts of IWD2 name as the next one exists (NEXTPAGE-1)", () => {
	const folder = new URL("../src/GUIScripts/iwd2/", import.meta.url);
	const names = new Set();
	for (const file of readdirSync(folder)) {
		const source = readFileSync(new URL(file, folder), "utf8");
		for (const [, name] of source.matchAll(/setNextScript(?:\?\.)?\(\s*"(\w+)"/gi)) names.add(name);
		for (const [, name] of source.matchAll(/"setNextScript",\s*"(\w+)"/g)) names.add(name);
	}
	for (let step = 2; step <= 9; step++) names.add(`CharGen${step}`);
	for (const name of ["Gender", "Race", "Class", "Alignment", "Abilities", "Enemy", "Skills"])
		names.add(name);
	assert.ok(names.size > 20, `${names.size} names`);
	const missing = [...names].filter(
		(name) => typeof resolveGuiScriptModule("iwd2", name)?.onLoad !== "function",
	);
	assert.deepEqual(missing, []);
});
