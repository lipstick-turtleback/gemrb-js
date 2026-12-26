// SPDX-License-Identifier: GPL-2.0-or-later
// r2232 — CHU review pass 4 (audit-chu-windows-logic-2026-12-08.md, CHU-34..CHU-38): the IWD2
// chargen overview's text goes through the real TextArea bindings, reads the class from the
// actor, keeps upstream's row-0 alignment quirk and Python's float modifier, and sets its
// portrait through the shared Button_SetPicture.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { updateOverview } from "../src/GUIScripts/iwd2/CharOverview.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const TABLES = {
	// IWD2 reads Races and RaceData from racetext (CommonTables.py:28–31)
	racetext: "2DA V1.0\n*\n ID UPPERCASE SKILL_COLUMN\nHUMAN 1 500 0\n",
	// on IWD2 ClassText is Classes (CommonTables.py:50–51)
	classes: "2DA V1.0\n*\n CLASSID LOWER CLASS\nBARBARIAN 1 600 0\nFIGHTER 5 601 0\n",
	aligns: "2DA V1.0\n*\n VALUE NAME_REF\nLAWFUL_GOOD 17 700\nNEUTRAL_GOOD 18 701\n",
	ability: `2DA V1.0\n*\n STAT_ID CAP_REF\nSTR ${IE.IE_STR} 800\nDEX ${IE.IE_DEX} 801\nCON 38 802\nINT 39 803\nWIS 41 804\nCHR 42 805\n`,
};

/** A text area with the real class's API: setText replaces, appendText adds. */
function textArea() {
	return {
		text: "",
		setText(t) {
			this.text = String(t);
		},
		appendText(t) {
			this.text += String(t);
		},
	};
}

function button(id) {
	return {
		id,
		state: undefined,
		picture: undefined,
		flags: 0,
		setText() {},
		setState(s) {
			this.state = s;
		},
		setFlags(v) {
			this.flags = v;
		},
		setAction() {},
		setHotKey() {},
		setPicture(p) {
			this.picture = p;
		},
		makeDefault: Button.prototype.makeDefault,
		makeEscape: Button.prototype.makeEscape,
	};
}

function overviewSvc(stats, { tokens = {}, images = {} } = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		loadTable: (name) => (TABLES[name] ? new Table(TABLES[name], name.toUpperCase()) : null),
		hasResource: (name) => Boolean(TABLES[name]),
	});
	const area = textArea();
	const controls = new Map([[9, area]]);
	for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 15, 16]) controls.set(id, button(id));
	const win = {
		getControl: (id) => controls.get(id) ?? null,
		setEventProxy() {},
		focus() {},
	};
	const tokenMap = new Map(Object.entries(tokens));
	const svc = {
		gameType: "iwd2",
		getString: (ref) => `s${ref}`,
		GetString: (ref) => `s${ref}`,
		getVar: (name) => (name === "Slot" ? 1 : 0),
		GetToken: (name) => tokenMap.get(name) ?? null,
		// GemRB.GetPlayerStat with a slot id, like the real binding answers it
		GetPlayerStat: (pc, stat) => (pc === 1 ? (stats[stat] ?? 0) : 0),
		HasFeat: () => 0,
		loadTable: () => null,
		loadWindow: (id, pack) => (id === 0 && pack === "GUICG" ? win : null),
		getImage: (ref) => images[ref] ?? null,
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		Control_SetText: (ctrl, text) => PY_BINDINGS.Control_SetText(svc, ctrl, text),
	};
	return { svc, area, win };
}

const BASE = {
	[IE.IE_SEX]: 1,
	[IE.IE_RACE]: 1,
	[IE.IE_CLASS]: 5,
	[IE.IE_ALIGNMENT]: 18,
	[IE.IE_STR]: 9,
	[IE.IE_DEX]: 7,
	38: 10,
	39: 8,
	41: 18,
	42: 3,
};

test("CHU-34/37: the overview text reaches the area through the bindings, strrefs resolved", () => {
	const { svc, area } = overviewSvc(BASE, { tokens: { CHARNAME: "Hero" } });
	updateOverview(svc, 6);
	const text = area.text;
	// :139–146 — SetText(1047) is the string, not "1047"; then the name and the sex
	assert.ok(text.startsWith("s1047: Hero\ns12135: s1050\n"), text);
	// :150–152 — the race's UPPERCASE strref
	assert.ok(text.includes("s1048: s500\n"), "race line");
	// :160 — the class row comes from the actor's IE_CLASS (5 → FIGHTER → LOWER 601), not the slot
	assert.ok(text.includes("s11959: s601\n"), "class line names FIGHTER");
	// :167–172 — NEUTRAL_GOOD is row 1, so the line is shown
	assert.ok(text.includes("s11958: s701\n"), "alignment line — NAME_REF resolved (CHU-43)");
});

test("CHU-37: '%+d' % (abl / 2 - 5) — Python's float truncates, and the sign is the modifier's", () => {
	const { svc, area } = overviewSvc(BASE);
	updateOverview(svc, 6);
	const text = area.text;
	assert.ok(text.includes("s800: 9 (+0)\n"), "9 → -0.5 → +0");
	assert.ok(text.includes("s801: 7 (-1)\n"), "7 → -1.5 → -1");
	assert.ok(text.includes("s802: 10 (+0)\n"), "10 → +0");
	assert.ok(text.includes("s803: 8 (-1)\n"), "8 → -1");
	assert.ok(text.includes("s804: 18 (+4)\n"), "18 → +4");
	assert.ok(text.includes("s805: 3 (-3)\n"), "3 → -3.5 → -3");
});

test("CHU-37: `if AlignName:` skips a match on row 0 — upstream's quirk, kept", () => {
	const { svc, area } = overviewSvc({ ...BASE, [IE.IE_ALIGNMENT]: 17 });
	updateOverview(svc, 6);
	assert.ok(!area.text.includes("s11958"), "LAWFUL_GOOD is row 0, and 0 is false in Python");
});

test("CHU-36/38: the portrait goes through Button_SetPicture, and step 9's Next is PRESSED", () => {
	const fallback = { Frame: { x: 0, y: 0, w: 10, h: 10 } };
	const { svc, win } = overviewSvc(BASE, {
		tokens: { LargePortrait: "MISSING" },
		images: { NOPORTLG: fallback },
	});
	updateOverview(svc, 9);
	const portrait = win.getControl(12);
	assert.equal(portrait.picture, fallback, ":58 the resref misses, the default resolves");
	assert.equal(portrait.state, ButtonState.DISABLED, ":59");
	// :107 `State = 1` is IE_GUI_BUTTON_PRESSED (GUIDefines.py:117), not States[1]
	assert.equal(win.getControl(8).state, ButtonState.PRESSED);
	resetCommonTables();
});
