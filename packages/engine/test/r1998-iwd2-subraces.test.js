// SPDX-License-Identifier: GPL-2.0-or-later
// r1998 — iwd2/SubRaces.py (GUICG54): the page `Race.py:68` hands over to. Its laws are the
// `PURE_RACE` row-name (not a flag), the `{PURE}_{SUBRACE<n>}` naming of the racetext rows,
// and the fact that an absent subrace keeps its button in place, emptied and disabled.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	backPress,
	getDoneButton,
	getRaceWindow,
	getSubRacesTable,
	getTextAreaControl,
	nextPress,
	onLoad,
	resetSubRacesState,
	subRacePress,
} from "../src/GUIScripts/iwd2/SubRaces.js";

/** The strrefs the page draws, plus the racetext cells it resolves. */
const STR = {
	15416: "Back",
	36789: "Done",
	300: "Elf",
	301: "Wild Elf",
	101: "Elves are long-lived.",
	102: "Wild elves live apart.",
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

/**
 * `racetext` with an elf that has one subrace (wild elf, id 4) and a human that has none;
 * `subraces` names the pure row and its single subrace, as the game's table does.
 */
function installTables() {
	resetCommonTables();
	const tables = new Map([
		[
			"racetext",
			new Table(
				"2DA V1.0\n*\nNAME ID DESCSTR UPPERCASE\n" +
					"ELF ELF 2 101 300\nELF_WILD ELF_WILD 4 102 301\nHUMAN HUMAN 1 100 302",
			),
		],
		[
			"subraces",
			new Table(
				"2DA V1.0\n*\nPURE_RACE SUBRACE1 SUBRACE2 SUBRACE3\nELF ELF WILD 0 0\nHUMAN 0 0 0 0",
			),
		],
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
		text: "",
		state: undefined,
		flags: 0,
		hotkey: null,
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
		click() {
			c.actions.get(ControlAction.Click)?.();
		},
	};
	return c;
}

function scene({ vars = {}, slot = 1, tables = new Map() } = {}) {
	const log = { next: [], vars: [], loaded: [], closed: [], focused: [] };
	const dictionary = new Map(Object.entries({ Slot: slot, ...vars }));
	const win = {
		id: 54,
		pack: "GUICG",
		controls: new Map(),
		proxy: undefined,
		closed: false,
		getControl(cid) {
			if (!this.controls.has(cid)) this.controls.set(cid, control(cid));
			return this.controls.get(cid);
		},
		setEventProxy(p) {
			this.proxy = p;
			return this;
		},
		close() {
			this.closed = true;
			log.closed.push("GUICG:54");
		},
		focus() {
			log.focused.push("GUICG:54");
		},
		Frame() {
			return { x: 0, y: 0, w: 640, h: 480 };
		},
	};
	const svc = {
		gameType: "iwd2",
		log,
		win,
		getVar: (name) => dictionary.get(name) ?? null,
		GetVar: (name) => dictionary.get(name) ?? null,
		SetVar: (name, value) => {
			dictionary.set(name, value);
			log.vars.push([name, value]);
		},
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		LoadTable: (name) => tables.get(String(name).toLowerCase()) ?? null,
		LoadWindow: (id, pack) => {
			log.loaded.push([id, pack]);
			return win;
		},
		SetNextScript: (name) => log.next.push(name),
	};
	return svc;
}

test("SubRaces.py:17–75 — the pure race plus its named subraces, absent ones emptied", () => {
	resetSubRacesState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 2 } }); // the ELF row of the race page
	const errors = [];
	const writer = {
		writeLogMessage(m) {
			// CharOverview's frame is the overview's own law (r1975); this page only asks it
			// to place the window.
			if (m.level <= LogLevel.ERROR && (m.owner ?? "") === "SubRaces") errors.push(m.message);
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		onLoad(svc);
	} finally {
		removeLogWriter(writer);
	}
	assert.deepEqual(errors, []);
	assert.equal(getRaceWindow(), svc.win);
	assert.deepEqual(svc.log.loaded, [[54, "GUICG"]], ":21 — GUICG window 54");
	assert.equal(getSubRacesTable(), tables.get("subraces"));

	// :26–28 — the pure race and its three subrace buttons are all radiobuttons.
	for (let id = 1; id <= 4; id++) {
		assert.equal(
			svc.win.getControl(id).flags & ButtonFlags.RADIOBUTTON,
			ButtonFlags.RADIOBUTTON,
			`:${id} is a radiobutton`,
		);
	}

	// :32–38 — control 1 is the pure race itself: ELF, id 2.
	const pure = svc.win.getControl(1);
	assert.equal(pure.text, "Elf", ":33 — racetext ELF/UPPERCASE");
	assert.equal(pure.state, ButtonState.ENABLED);
	assert.deepEqual(pure.varAssoc, [["Race", 2]], ":38 — Race is the racetext ID");
	assert.ok(pure.actions.get(ControlAction.Click));

	// :51–57 — SUBRACE1 is WILD, so the button reads racetext's ELF_WILD row.
	const wild = svc.win.getControl(2);
	assert.equal(wild.text, "Wild Elf", ":52–53 — {PURE}_{SUBRACE1}");
	assert.equal(wild.state, ButtonState.ENABLED);
	assert.deepEqual(wild.varAssoc, [["Race", 4]]);
	assert.ok(wild.actions.get(ControlAction.Click));

	// :46–49 — SUBRACE2/3 are empty cells: the buttons stay, disabled and emptied.
	for (const id of [3, 4]) {
		const button = svc.win.getControl(id);
		assert.equal(button.state, ButtonState.DISABLED, `:${id} disabled`);
		assert.equal(
			button.flags & ButtonFlags.NO_IMAGE,
			ButtonFlags.NO_IMAGE,
			`:${id} loses its image`,
		);
		assert.equal(button.text, "", `:${id} loses its label`);
		assert.deepEqual(button.varAssoc, [], `:${id} binds nothing`);
		assert.equal(button.actions.get(ControlAction.Click), undefined);
	}

	// :59–73 — the frame: Done always live here, Back one step back.
	assert.equal(svc.win.getControl(0).text, "Done");
	assert.equal(
		svc.win.getControl(0).state,
		ButtonState.ENABLED,
		":65 — the page always has a choice",
	);
	assert.deepEqual(svc.win.getControl(0).hotkey, { key: GEM_KEY.RETURN, mod: 0, glob: false });
	assert.equal(svc.win.getControl(8).text, "Back");
	assert.deepEqual(svc.win.getControl(8).hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false });
	assert.equal(
		svc.win.getControl(6).text,
		"Elves are long-lived.",
		":69 — DESCSTR of the race row",
	);
	assert.equal(svc.win.proxy, svc.win.getControl(6), ":70");
	assert.deepEqual(svc.log.focused, ["GUICG:54"]);
});

test("SubRaces.py:77–81 — a pick describes the subrace, not the base race", () => {
	resetSubRacesState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 2 } });
	onLoad(svc);

	svc.win.getControl(2).click(); // wild elf: the press handler, then the button's binding
	svc.SetVar("Race", 4); // what bindDictVariable writes on a real press
	subRacePress(svc);
	assert.equal(getTextAreaControl().text, "Wild elves live apart.", ":80 — DESCSTR of ELF_WILD");

	svc.SetVar("Race", 2);
	subRacePress(svc);
	assert.equal(
		getTextAreaControl().text,
		"Elves are long-lived.",
		"the pure row is still describable",
	);
});

test("SubRaces.py:83–89 — Back scraps both race values and returns to Race", () => {
	resetSubRacesState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 2, Race: 4 } });
	onLoad(svc);
	backPress(svc);
	assert.deepEqual(
		svc.log.vars,
		[
			["Race", 0],
			["BaseRace", 0],
		],
		":87–88 — both values are scrapped",
	);
	assert.deepEqual(svc.log.next, ["Race"]);
	assert.equal(svc.win.closed, true);
});

test("SubRaces.py:91–95 — Done goes on to the class page", () => {
	resetSubRacesState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 2 } });
	onLoad(svc);
	nextPress(svc);
	assert.deepEqual(svc.log.next, ["CharGen3"], ":94 — class");
	assert.equal(svc.win.closed, true);
});

test("SubRaces.py:17–75 — a missing table or race row is refused and named", () => {
	resetSubRacesState();
	const tables = installTables();
	tables.delete("subraces");
	const svc = scene({ tables, vars: { BaseRace: 2 } });
	const lines = captureLogs(() => {
		assert.equal(onLoad(svc), null);
	});
	assert.ok(
		lines.some((line) => line.owner === "SubRaces" && /subraces\.2da/.test(line.message)),
		"the missing table is logged (rule 12)",
	);

	resetSubRacesState();
	installTables();
	const stale = scene({ tables: installTables(), vars: { BaseRace: 99 } });
	const staleLines = captureLogs(() => {
		assert.equal(onLoad(stale), null);
	});
	assert.ok(
		staleLines.some((line) => line.owner === "SubRaces" && /base race 99/.test(line.message)),
		"an unknown base race is logged and the window closed",
	);
	assert.equal(stale.win.closed, true);
});
