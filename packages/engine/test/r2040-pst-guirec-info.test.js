// SPDX-License-Identifier: GPL-2.0-or-later
// r2040 — PST's information and biography pages (`GUIScripts/pst/GUIREC.py:600–740`).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlType } from "../src/core/GUI/Control.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	getLevelUpState,
	openBiographyWindow,
	openInformationWindow,
	resetRecordsWindow,
} from "../src/GUIScripts/pst/GUIREC.js";

const INFO = 5;
const BIOGRAPHY = 12;

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`), flush() {} };
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function makeControl(id, kind = "label") {
	const ctl = {
		id,
		text: "",
		colors: [],
		actions: {},
		state: ButtonState.UNPRESSED,
		escape: false,
	};
	ctl.ControlType = kind === "button" ? ControlType.BUTTON : ControlType.LABEL;
	ctl.setText = (text) => {
		ctl.text = text;
	};
	ctl.setAction = (action, fn) => {
		ctl.actions[action] = fn;
	};
	ctl.setColors = (color) => {
		ctl.colors = [color];
	};
	ctl.setTextColor = (color) => {
		ctl.colors = [color];
	};
	ctl.setFlags = () => {};
	ctl.makeEscape = () => {
		ctl.escape = true;
	};
	return ctl;
}

/** The controls of GUIREC:5 (information) and GUIREC:12 (biography). */
const INFO_CONTROLS = [
	0, 1, 0x10000001, 0x10000002, 0x10000003, 0x10000004, 0x10000005, 0x10000006, 0x10000007,
	0x10000008, 0x10000009, 0x1000000a, 0x1000000b, 0x1000000c, 0x1000000d, 0x1000000e, 0x1000000f,
	0x10000010, 0x10000011, 0x10000012,
];

const BIO_CONTROLS = [0, 2];

function makeWindow(id, controls = id === BIOGRAPHY ? BIO_CONTROLS : INFO_CONTROLS) {
	const map = new Map();
	for (const ctlID of controls)
		map.set(ctlID, makeControl(ctlID, ctlID === 0 || ctlID === 1 ? "button" : "label"));
	const win = {
		id,
		controls: map,
		modal: null,
		closed: 0,
		getControl: (ctlID) => map.get(ctlID) ?? null,
		displayModal: (shadow) => {
			win.modal = shadow;
		},
		close: () => {
			win.closed += 1;
		},
	};
	return win;
}

function makeString(ref) {
	if (ref === 41277) return "Day <GAMEDAYS>, hour <HOUR>"; // the token-bearing row
	if (ref === 41275) return "none";
	if (ref === 10697) return "days";
	if (ref === 10698) return "day";
	if (ref === 10699) return "and";
	if (ref === 10700) return "hours";
	if (ref === 10701) return "hour";
	return `STR:${ref}`;
}

function makeTables(
	biosRows = [
		["NAMELESS", { BIO: 9001 }],
		["MORTE", { BIO: 39423 }],
	],
) {
	const bios = {
		rows: biosRows,
		getRowName: (row) => biosRows[row]?.[0] ?? "",
		queryField(row, col) {
			for (const [name, cells] of biosRows) if (name === row) return cells[col] ?? null;
			return null;
		},
	};
	return { bios };
}

function makePc(stats = {}) {
	const values = new Map(Object.entries(stats).map(([id, value]) => [Number(id), value]));
	return {
		values,
		getStat(id) {
			return this.values.get(id) ?? 0;
		},
		getLongName: () => "TNO",
	};
}

/**
 * The facade the two pages read: `loadWindow`, `getString`, `getPCStats`, `getPartySize`,
 * `gameGetSelectedPCSingle`, and the `game`/`time` pair `SetCurrentDateTokens` needs.
 */
function makeSvc({
	pc = makePc({ [IE.IE_SPECIFIC]: 0 }),
	slotStats = [],
	pcStats = null,
	tables = makeTables(),
} = {}) {
	const tokens = new Map();
	const windows = new Map();
	const loads = [];
	const svc = {
		gameType: "pst",
		tokens,
		loads,
		windows,
		pcStatsCalls: [],
		title: "STR:100",
		getString: makeString,
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			const win = makeWindow(id);
			windows.set(id, win);
			return win;
		},
		gameGetSelectedPCSingle: () => pc,
		getPartySize: () => slotStats.length,
		getPCStats: (which) => {
			svc.pcStatsCalls.push(which);
			if (typeof which === "number") return slotStats[which - 1] ?? null;
			return pcStats;
		},
		game: {
			gameTime: 7200 * 15 * 3 + 300 * 15 * 2,
			services: { getTokenDictionary: () => tokens },
		},
		time: { defaultTicksPerSec: 15 },
		// GemRB.GetGameTime returns seconds (GUIScript.cpp:4775–4782); GemRB.SetToken writes the
		// dictionary SetCurrentDateTokens publishes GAMEDAYS/HOUR into (:3909–3922).
		GetGameTime: () => Math.trunc(7200 * 3 + 300 * 2),
		SetToken: (name, value) => tokens.set(name, String(value)),
		gs: {
			gameData: {
				loadTable: (name) => tables[String(name).toLowerCase()] ?? null,
			},
			getString: makeString,
		},
	};
	svc.game.time = svc.time;
	return svc;
}

function fresh() {
	resetRecordsWindow();
	resetCommonTables();
}

test("OpenInformationWindow loads GUIREC:5 and wires Biography and Done (:613–624)", () => {
	fresh();
	const svc = makeSvc({ pcStats: { KillsTotalXP: 100, KillsTotalCount: 2 } });
	openInformationWindow(svc);
	assert.deepEqual(svc.loads, [[INFO, "GUIREC"]]);
	const win = svc.windows.get(INFO);
	assert.equal(win.getControl(1).text, "STR:4247"); // Biography
	assert.equal(win.getControl(0).text, "STR:1403"); // Done
	assert.equal(win.getControl(0).escape, true);
	assert.equal(typeof win.getControl(0).actions[ControlAction.Click], "function");
	assert.equal(
		win.getControl(0).actions[ControlAction.Click],
		win.getControl(0).actions[ControlAction.Click],
	);
	assert.equal(getLevelUpState().informationWindow, win);
	assert.equal(win.modal, ModalShadow.Gray);
});

test("the information page fills the name, class, kill, time and favourites (:636–656)", () => {
	fresh();
	const pc = makePc({ [IE.IE_SPECIFIC]: 0, [IE.IE_TITLE1]: 0 });
	const svc = makeSvc({
		pc,
		pcStats: {
			JoinDate: 0,
			AwayTime: 0,
			KillsTotalXP: 100,
			KillsTotalCount: 2,
			BestKilledName: 8123,
			FavouriteSpell: 4567,
			FavouriteWeapon: 7654,
		},
	});
	openInformationWindow(svc);
	const win = svc.windows.get(INFO);
	assert.equal(win.getControl(0x10000001).text, "TNO");
	// GetActorClassTitle falls back to the clastext MIXED cell, 0 here → "STR:0"
	assert.equal(win.getControl(0x1000000a).text, "STR:0");
	assert.equal(win.getControl(0x10000002).text, "STR:8123");
	assert.equal(win.getControl(0x10000003).text, "Day <GAMEDAYS>, hour <HOUR>");
	assert.equal(win.getControl(0x10000004).text, "STR:4567");
	assert.equal(win.getControl(0x10000005).text, "STR:7654");
	// SetCurrentDateTokens(stat, True): 3 days and 2 hours since the join date
	assert.equal(svc.tokens.get("GAMEDAYS"), "3");
	assert.equal(svc.tokens.get("HOUR"), "2");
});

test("no kill and no favourite print the PST 'none' row and empty labels (:643–656)", () => {
	fresh();
	const svc = makeSvc({
		pcStats: {
			KillsTotalXP: 0,
			KillsTotalCount: 0,
			BestKilledName: -1,
			FavouriteSpell: -1,
			FavouriteWeapon: -1,
		},
	});
	openInformationWindow(svc);
	const win = svc.windows.get(INFO);
	assert.equal(win.getControl(0x10000002).text, "none"); // GetString(41275)
	assert.equal(win.getControl(0x10000004).text, "");
	assert.equal(win.getControl(0x10000005).text, "");
});

test("the two party shares are truncated percentages of the party totals (:658–675)", () => {
	fresh();
	const stats = {
		KillsTotalXP: 300,
		KillsTotalCount: 2,
		BestKilledName: 1,
		FavouriteSpell: -1,
		FavouriteWeapon: -1,
	};
	const svc = makeSvc({
		pcStats: stats,
		slotStats: [
			stats,
			{ KillsTotalXP: 400, KillsTotalCount: 2 },
			{ KillsTotalXP: 300, KillsTotalCount: 1 },
		],
	});
	openInformationWindow(svc);
	const win = svc.windows.get(INFO);
	// 300 / 1000 XP, 2 / 5 kills
	assert.equal(win.getControl(0x10000006).text, "30%");
	assert.equal(win.getControl(0x10000007).text, "40%");
	assert.equal(win.getControl(0x10000008).text, "300");
	assert.equal(win.getControl(0x10000009).text, "2");
	assert.deepEqual(svc.pcStatsCalls.slice(0, 3), [1, 2, 3]);
	// ... and a party with no kills answers 0% rather than dividing by zero
	fresh();
	const empty = makeSvc({ pcStats: { KillsTotalXP: 0, KillsTotalCount: 0 } });
	openInformationWindow(empty);
	assert.equal(empty.windows.get(INFO).getControl(0x10000006).text, "0%");
	assert.equal(empty.windows.get(INFO).getControl(0x10000007).text, "0%");
});

test("the eight value labels are repainted white on every open (:677–700)", () => {
	fresh();
	const svc = makeSvc({ pcStats: { KillsTotalXP: 1, KillsTotalCount: 1 } });
	openInformationWindow(svc);
	const win = svc.windows.get(INFO);
	for (let id = 0x1000000b; id <= 0x10000012; id++) {
		const label = win.getControl(id);
		assert.equal(label.colors.length, 1, `label ${id.toString(16)}`);
		assert.equal(label.colors[0].r, 255);
		assert.equal(label.colors[0].g, 255);
		assert.equal(label.colors[0].b, 255);
	}
});

test("a second press on Done closes the page (:604–611)", () => {
	fresh();
	const svc = makeSvc({ pcStats: { KillsTotalXP: 1, KillsTotalCount: 1 } });
	openInformationWindow(svc);
	const win = svc.windows.get(INFO);
	win.getControl(0).actions[ControlAction.Click](); // Done → OpenInformationWindow
	assert.equal(win.closed, 1);
	assert.equal(getLevelUpState().informationWindow, null);
});

test("OpenBiographyWindow reads the bios row of the PC's SPECIFIC (:720–738)", () => {
	fresh();
	const pc = makePc({ [IE.IE_SPECIFIC]: 1 }); // Morte
	const svc = makeSvc({ pc, tables: makeTables() });
	openInformationWindow(svc);
	svc.windows.get(INFO).getControl(1).actions[ControlAction.Click](); // Biography
	assert.deepEqual(svc.loads, [
		[INFO, "GUIREC"],
		[BIOGRAPHY, "GUIREC"],
	]);
	const bio = svc.windows.get(BIOGRAPHY);
	assert.equal(bio.getControl(0).text, "STR:39423");
	assert.equal(bio.getControl(2).text, "STR:1403");
	assert.equal(bio.getControl(2).escape, true);
	assert.equal(bio.modal, ModalShadow.Gray);
	assert.equal(getLevelUpState().biographyWindow, bio);
});

test("closing the biography restores the information page (:712–718)", () => {
	fresh();
	const svc = makeSvc({ pcStats: { KillsTotalXP: 1, KillsTotalCount: 1 } });
	openInformationWindow(svc);
	const info = svc.windows.get(INFO);
	openBiographyWindow(svc);
	const bio = svc.windows.get(BIOGRAPHY);
	openBiographyWindow(svc); // Done
	assert.equal(bio.closed, 1);
	assert.equal(getLevelUpState().biographyWindow, null);
	assert.equal(info.modal, ModalShadow.Gray);
});

test("closing the information page with a biography open closes both (:604–611)", () => {
	fresh();
	const svc = makeSvc({ pcStats: { KillsTotalXP: 1, KillsTotalCount: 1 } });
	openInformationWindow(svc);
	const info = svc.windows.get(INFO);
	openBiographyWindow(svc);
	const bio = svc.windows.get(BIOGRAPHY);
	info.getControl(0).actions[ControlAction.Click](); // Done while the biography is on top
	assert.equal(bio.closed, 1); // closed through OpenBiographyWindow
	assert.equal(info.closed, 1);
	assert.equal(getLevelUpState().informationWindow, null);
	assert.equal(getLevelUpState().biographyWindow, null);
});

test("the pages refuse loudly when their table, row, window or stats are missing (rule 12)", () => {
	fresh();
	const noStats = captureLogs(() => openInformationWindow(makeSvc({ pcStats: null })));
	assert.ok(
		noStats.some((line) => line.includes("OpenInformationWindow: no PCStats for the record")),
		noStats.join("\n"),
	);

	fresh();
	const noWindow = makeSvc({ pcStats: {} });
	noWindow.loadWindow = () => null;
	const noWindowLog = captureLogs(() => openInformationWindow(noWindow));
	assert.ok(
		noWindowLog.some((line) => line.includes("GUIREC:5 is unavailable")),
		noWindowLog.join("\n"),
	);
	fresh();
	const bioWindowLog = captureLogs(() => openBiographyWindow(noWindow));
	assert.ok(
		bioWindowLog.some((line) => line.includes("GUIREC:12 is unavailable")),
		bioWindowLog.join("\n"),
	);

	fresh();
	const noTable = makeSvc({ pc: makePc({ [IE.IE_SPECIFIC]: 3 }), tables: {} });
	openInformationWindow(noTable);
	const bioLog = captureLogs(() => openBiographyWindow(noTable));
	assert.ok(
		bioLog.some((line) => line.includes("bios.2da is missing")),
		bioLog.join("\n"),
	);
	assert.ok(
		bioLog.some((line) => line.includes("no bios row for SPECIFIC 3")),
		bioLog.join("\n"),
	);

	fresh();
	const rowless = makeSvc({
		pc: makePc({ [IE.IE_SPECIFIC]: 7 }),
		tables: makeTables([["NAMELESS", { BIO: 9001 }]]),
	});
	openInformationWindow(rowless);
	const rowLog = captureLogs(() => openBiographyWindow(rowless));
	assert.ok(
		rowLog.some((line) => line.includes("no bios row for SPECIFIC 7")),
		rowLog.join("\n"),
	);
});

test("a closing biography without an information page is a logged refusal (:716)", () => {
	fresh();
	const svc = makeSvc();
	openBiographyWindow(svc); // opens with no information page on the stack
	const lines = captureLogs(() => openBiographyWindow(svc));
	assert.ok(
		lines.some((line) => line.includes("closing without an information window")),
		lines.join("\n"),
	);
});
