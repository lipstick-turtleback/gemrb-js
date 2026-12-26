// SPDX-License-Identifier: GPL-2.0-or-later
// r1997 — the first three pages of IWD2's chargen chain: iwd2/Gender.py (GUICG1),
// iwd2/Race.py (GUICG2) and iwd2/Alignment.py (GUICG3). The laws pinned here are the ones
// that only IWD2 has: two radio pairs reading one `Gender` variable, a race page whose
// `BaseRace` value is `RACETEXT`'s `ID` column (not the row index) and whose subrace
// branch closes the window, and an alignment page whose live buttons are decided by the
// class row of `ALIGNMNT`.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { WindowPosition } from "../src/core/GUI/Window.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	backPress as alignBackPress,
	alignmentPress,
	nextPress as alignNextPress,
	onLoad as alignOnLoad,
	getDoneButton as getAlignDone,
	getAlignmentWindow,
	getTextAreaControl as getAlignText,
	resetAlignmentState,
} from "../src/GUIScripts/iwd2/Alignment.js";
import {
	clickedFemale,
	clickedMale,
	backPress as genderBackPress,
	nextPress as genderNextPress,
	onLoad as genderOnLoad,
	getDoneButton as getGenderDone,
	getTextAreaControl as getGenderText,
	resetGenderState,
} from "../src/GUIScripts/iwd2/Gender.js";
import {
	getDoneButton as getRaceDone,
	getTextAreaControl as getRaceText,
	getSubRacesTable,
	backPress as raceBackPress,
	nextPress as raceNextPress,
	onLoad as raceOnLoad,
	racePress,
	resetRaceState,
} from "../src/GUIScripts/iwd2/Race.js";

/** The strrefs the three pages draw. */
const STR = {
	15416: "Back",
	36789: "Done",
	17236: "Choose your gender.",
	1050: "Male",
	1051: "Female",
	13083: "Males are stronger.",
	13084: "Females are wiser.",
	17237: "Choose your race.",
	9602: "Choose your alignment.",
	200: "Lawful Good",
	201: "Neutral",
	202: "Chaotic Evil",
	250: "LG description",
	251: "N description",
	252: "CE description",
	100: "Humans are adaptable.",
	101: "Elves are long-lived.",
};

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

/** The three pages' own log lines only — CharOverview's frame refusal is its own law. */
function moduleErrors(lines) {
	return lines.filter(
		(line) => line.level <= LogLevel.ERROR && ["Gender", "Race", "Alignment"].includes(line.owner),
	);
}

/**
 * The common tables the pages read. `racetext` rows: 0 human (pure), 1 elf (has subraces),
 * 2 dwarf (pure). `alignmnt` allows a fighter every alignment but a paladin only its three
 * lawful good ones — enough to tell the two branches apart.
 */
function installTables() {
	resetCommonTables();
	const tables = new Map([
		["classes", new Table("2DA V1.0\n*\nCLASS CLASSID\nFIGHTER 0 1\nPALADIN 0 2")],
		[
			"racetext",
			new Table(
				"2DA V1.0\n*\nNAME ID DESCSTR\nHUMAN HUMAN 1 100\nELF ELF 2 101\nDWARF DWARF 3 102",
			),
		],
		["subraces", new Table("2DA V1.0\n*\nPURE_RACE\nHUMAN 0\nELF 1\nDWARF 0")],
		[
			"aligns",
			new Table(
				"2DA V1.0\n*\nNAME DESC BRIEF IDS COL\n" +
					"LAWFUL_GOOD 200 250 0 17 LG\nNEUTRAL 201 251 0 18 N\nCHAOTIC_EVIL 202 252 0 19 CE",
			),
		],
		["alignmnt", new Table("2DA V1.0\n*\nLG N CE\nFIGHTER 1 1 1\nPALADIN 1 0 0")],
	]);
	loadCommonTables({
		loadTable: (name) => tables.get(name) ?? null,
		hasResource: (name) => tables.has(name),
		gameType: "iwd2",
	});
	return tables;
}

function control(id) {
	const c = {
		controlId: id,
		frame: { x: 10, y: 20, w: 100, h: 20 },
		text: "",
		state: undefined,
		flags: 0,
		hotkey: null,
		picture: undefined,
		actions: new Map(),
		varAssoc: [],
		setText(t) {
			c.text = String(t);
			return c;
		},
		setState(s) {
			c.state = s;
			return c;
		},
		setFlags(v, op) {
			c.flags = op === 1 ? c.flags & ~v : (c.flags | v) >>> 0;
			return c;
		},
		setHotKey(key, mod, glob) {
			c.hotkey = { key, mod, glob };
			return c;
		},
		makeDefault() {
			return c.setHotKey(GEM_KEY.RETURN, 0, false);
		},
		makeEscape() {
			return c.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		setAction(kind, fn) {
			c.actions.set(kind, fn);
			return c;
		},
		bindDictVariable(name, value) {
			c.varAssoc.push([name, value]);
			return c;
		},
		Frame() {
			return c.frame;
		},
		// View.setFrame — what upstream's Window.SetPos is (GUIClasses.py:118–122)
		setFrame(r) {
			c.pos = { x: r.x, y: r.y };
			return c;
		},
		click() {
			c.actions.get(ControlAction.Click)?.();
		},
	};
	return c;
}

/** A GUICG pack scene: any window id, every control stubbed, and the facade IWD2 uses. */
function scene({ vars = {}, slot = 1, tables = new Map() } = {}) {
	const log = { next: [], stats: [], loaded: [], vars: [], closed: [], focused: [] };
	const dictionary = new Map(Object.entries({ Slot: slot, ...vars }));
	const windows = new Map();
	const windowFor = (id, pack, pos) => {
		const key = `${pack}:${id}`;
		if (!windows.has(key)) {
			const controls = new Map();
			windows.set(key, {
				id,
				pack,
				pos,
				controls,
				proxy: undefined,
				closed: false,
				control(cid) {
					if (!controls.has(cid)) controls.set(cid, control(cid));
					return controls.get(cid);
				},
				getControl(cid) {
					return this.control(cid);
				},
				setEventProxy(p) {
					this.proxy = p;
					return this;
				},
				close() {
					this.closed = true;
					log.closed.push(key);
				},
				focus() {
					log.focused.push(key);
				},
				Frame() {
					return { x: 0, y: 0, w: 640, h: 480 };
				},
			});
		}
		return windows.get(key);
	};
	const svc = {
		gameType: "iwd2",
		log,
		getVar: (name) => dictionary.get(name) ?? null,
		setVar: (name, value) => {
			dictionary.set(name, value);
			log.vars.push([name, value]);
		},
		getString: (ref) => STR[ref] ?? `str${ref}`,
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetVar: (name) => dictionary.get(name) ?? null,
		SetVar: (name, value) => svc.setVar(name, value),
		// The engine's resource lookup is case-insensitive; the pages use the game's spelling.
		LoadTable: (name) => tables.get(String(name).toLowerCase()) ?? null,
		LoadWindow: (id, pack, pos) => {
			log.loaded.push([id, pack, pos]);
			return windowFor(id, pack, pos);
		},
		SetNextScript: (name) => log.next.push(name),
		SetPlayerStat: (globalId, stat, value) => log.stats.push([globalId, stat, value]),
		window: (id, pack = "GUICG") => windows.get(`${pack}:${id}`) ?? null,
	};
	return svc;
}

function freshPages() {
	resetGenderState();
	resetRaceState();
	resetAlignmentState();
}

test("Gender.py:15–58 — GUICG 1 carries two radio pairs bound to one Gender variable", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables });
	const errors = moduleErrors(
		captureLogs(() => {
			genderOnLoad(svc);
		}),
	);
	assert.deepEqual(errors, []);
	assert.deepEqual(svc.log.loaded, [[1, "GUICG", WindowPosition.Bottom | WindowPosition.Centered]]);
	const win = svc.window(1);

	const done = win.getControl(0);
	assert.equal(done.text, "Done");
	assert.equal(done.state, ButtonState.DISABLED, ":56 — Done starts disabled");
	assert.deepEqual(done.hotkey, { key: GEM_KEY.RETURN, mod: 0, glob: false });
	assert.equal(win.getControl(6).text, "Back");
	assert.deepEqual(win.getControl(6).hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false });
	assert.equal(win.getControl(5).text, "Choose your gender.", ":30 — the description blurb");

	// :32–39 — the icon pair, and :42–53 the labelled pair: both radio, both bound to Gender.
	for (const [id, bound, text] of [
		[7, 1, undefined],
		[8, 2, undefined],
		[2, 1, "Male"],
		[3, 2, "Female"],
	]) {
		const button = win.getControl(id);
		assert.equal(button.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, `:${id} radio`);
		assert.deepEqual(button.varAssoc, [["Gender", bound]], `:${id} -> Gender ${bound}`);
		if (text) assert.equal(button.text, text);
		assert.ok(button.actions.get(ControlAction.Click), `:${id} has a press handler`);
	}
	assert.deepEqual(svc.log.focused, ["GUICG:1"], ":57 — the window takes the focus");
});

test("Gender.py:60–68 — either pair writes the same description and unlocks Done", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables });
	genderOnLoad(svc);
	const win = svc.window(1);

	win.getControl(7).click(ControlAction.Click);
	assert.equal(getGenderText().text, "Males are stronger.");
	assert.equal(getGenderDone().state, ButtonState.ENABLED);

	win.getControl(3).click(ControlAction.Click);
	assert.equal(getGenderText().text, "Females are wiser.");
	assert.equal(getGenderDone().state, ButtonState.ENABLED);
});

test("Gender.py:77–84 — Done writes IE_SEX from the dictionary and goes to the portrait", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Gender: 2, Slot: 3 } });
	genderOnLoad(svc);
	genderNextPress(svc);
	assert.deepEqual(svc.log.stats, [[3, IE.IE_SEX, 2]], ":82 — SetPlayerStat(Slot, IE_SEX, Gender)");
	assert.deepEqual(svc.log.next, ["GUIPortraitCommon"], ":83 — appearance");
	assert.equal(svc.window(1).closed, true);
});

test("Gender.py:70–75 — Back scraps the gender value and returns to CharGen", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Gender: 1 } });
	genderOnLoad(svc);
	genderBackPress(svc);
	assert.deepEqual(svc.log.vars, [["Gender", 0]], ":74 — scrapping the gender value");
	assert.deepEqual(svc.log.next, ["CharGen"]);
	assert.equal(svc.window(1).closed, true);
});

test("Race.py:17–54 — seven buttons filled from RACETEXT, one BaseRace id each", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables });
	const errors = moduleErrors(
		captureLogs(() => {
			raceOnLoad(svc);
		}),
	);
	assert.deepEqual(errors, []);
	const win = svc.window(8);
	assert.equal(getSubRacesTable(), tables.get("subraces"), ":24 — subraces.2da");

	// :26–36 — every race button is enabled, radio, labelled with NAME and bound to the ID.
	for (const [i, [label, id]] of [
		["HUMAN", 1],
		["ELF", 2],
		["DWARF", 3],
	].entries()) {
		const button = win.getControl(i + 2);
		assert.equal(button.text, label, `:${i + 2} label from NAME`);
		assert.equal(button.state, ButtonState.ENABLED);
		assert.equal(button.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON);
		assert.deepEqual(button.varAssoc, [["BaseRace", id]], `:${i + 2} -> BaseRace ${id}`);
		assert.ok(button.actions.get(ControlAction.Click));
	}
	assert.equal(win.getControl(0).text, "Done");
	assert.equal(win.getControl(0).state, ButtonState.DISABLED, ":44 — Done starts disabled");
	assert.equal(win.getControl(11).text, "Back");
	assert.equal(win.getControl(9).text, "Choose your race.");
	assert.equal(win.proxy, win.getControl(9), ":49 — the description area owns the wheel");
	assert.deepEqual(svc.log.focused, ["GUICG:8"]);
});

test("Race.py:56–69 — a pure race describes itself and unlocks Done", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Slot: 2 } });
	raceOnLoad(svc);
	const win = svc.window(8);

	svc.setVar("BaseRace", 1); // the HUMAN row
	racePress(svc);
	assert.equal(svc.getVar("Race"), 1, ":59 — Race mirrors BaseRace");
	assert.equal(getRaceText().text, "Humans are adaptable.", ":63 — DESCSTR of the row");
	assert.equal(getRaceDone().state, ButtonState.ENABLED);
	assert.equal(win.closed, false, "a pure race stays on the page");
	assert.deepEqual(svc.log.next, []);
});

test("Race.py:56–69 — a race with subraces closes the window and hands over", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Slot: 2 } });
	raceOnLoad(svc);
	const win = svc.window(8);

	svc.setVar("BaseRace", 2); // the ELF row: subraces.2da says PURE_RACE 1
	racePress(svc);
	assert.deepEqual(svc.log.next, ["SubRaces"], ":68 — the subrace page takes over");
	assert.equal(win.closed, true);
	assert.equal(getRaceDone().state, ButtonState.DISABLED, "Done was never unlocked");
	assert.deepEqual(
		svc.log.vars,
		[
			["BaseRace", 2], // the test stands in for the click that binds BaseRace
			["Race", 2],
		],
		":59 — Race mirrors BaseRace, and nothing else is written",
	);
});

test("Race.py:71–82 — Back scraps BaseRace, Done goes on to the class page", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1 } });
	raceOnLoad(svc);
	raceBackPress(svc);
	assert.deepEqual(svc.log.vars, [["BaseRace", 0]], ":75 — scrapping the race value");
	assert.deepEqual(svc.log.next, ["CharGen2"]);

	const svc2 = scene({ tables });
	raceOnLoad(svc2);
	raceNextPress(svc2);
	assert.deepEqual(svc2.log.next, ["CharGen3"], ":81 — class");
});

test("Alignment.py:16–53 — ALIGNMNT decides which of the nine buttons is live", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Class: 2 } }); // Class 2 - 1 = row 1: PALADIN
	const errors = moduleErrors(
		captureLogs(() => {
			alignOnLoad(svc);
		}),
	);
	assert.deepEqual(errors, []);
	const win = svc.window(3);
	assert.equal(getAlignmentWindow(), win);

	// :26–35 — all nine start disabled and labelled from ALIGNS column 0.
	const labels = ["Lawful Good", "Neutral", "Chaotic Evil"];
	for (let i = 0; i < 3; i++) {
		const button = win.getControl(i + 2);
		assert.equal(button.text, labels[i], `:${i + 2} label from aligns column 0`);
		assert.equal(button.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON);
	}
	// PALADIN's row allows only LG, so only the first button is enabled and bound to i+1.
	assert.equal(win.getControl(2).state, ButtonState.ENABLED);
	assert.deepEqual(win.getControl(2).varAssoc, [["Alignment", 1]], ":35 — Alignment is 1-based");
	assert.ok(win.getControl(2).actions.get(ControlAction.Click));
	for (const [id, label] of [
		[3, "Neutral"],
		[4, "Chaotic Evil"],
	]) {
		assert.equal(win.getControl(id).state, ButtonState.DISABLED, `${label} is not allowed`);
		assert.deepEqual(win.getControl(id).varAssoc, []);
		assert.equal(win.getControl(id).actions.get(ControlAction.Click), undefined);
	}
	assert.equal(win.getControl(0).text, "Done");
	assert.equal(win.getControl(0).state, ButtonState.DISABLED, ":51 — Done starts disabled");
	assert.equal(win.getControl(13).text, "Back");
	assert.equal(win.getControl(11).text, "Choose your alignment.");
	assert.equal(win.proxy, win.getControl(11), ":47");

	// A fighter's row allows every alignment.
	freshPages();
	const fighter = scene({ tables: installTables(), vars: { Class: 1 } });
	alignOnLoad(fighter);
	const fighterWin = fighter.window(3);
	for (let i = 0; i < 3; i++) {
		assert.equal(fighterWin.getControl(i + 2).state, ButtonState.ENABLED);
		assert.deepEqual(fighterWin.getControl(i + 2).varAssoc, [["Alignment", i + 1]]);
	}
});

test("Alignment.py:55–59 — a press describes the alignment and unlocks Done", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Class: 2, Alignment: 1 } });
	alignOnLoad(svc);
	svc.window(3).getControl(2).click(ControlAction.Click);
	assert.equal(getAlignText().text, "LG description", ":57 — aligns column 1");
	assert.equal(getAlignDone().state, ButtonState.ENABLED);
});

test("Alignment.py:70–78 — Done writes the IDS value, Back clears the stat", () => {
	freshPages();
	const tables = installTables();
	const svc = scene({ tables, vars: { Class: 2, Alignment: 1, Slot: 4 } });
	alignOnLoad(svc);
	alignNextPress(svc);
	assert.deepEqual(
		svc.log.stats,
		[[4, IE.IE_ALIGNMENT, 17]],
		":77 — SetPlayerStat(Slot, IE_ALIGNMENT, aligns[Alignment - 1][3])",
	);
	assert.deepEqual(svc.log.next, ["CharGen5"], ":73 — appearance");
	assert.equal(svc.window(3).closed, true);

	freshPages();
	const back = scene({ tables: installTables(), vars: { Class: 2, Alignment: 1, Slot: 4 } });
	alignOnLoad(back);
	alignBackPress(back);
	assert.deepEqual(back.log.stats, [[4, IE.IE_ALIGNMENT, 0]], ":67");
	assert.deepEqual(back.log.vars, [["Alignment", -1]], ":65 — scrapping the alignment value");
	assert.deepEqual(back.log.next, ["CharGen4"]);
});
