// SPDX-License-Identifier: GPL-2.0-or-later
// r1991 — iwd2/Skills.py: the skill-point window (GUICG6 in chargen, GUIREC:55 on a level-up).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import {
	backPress,
	getSkillState,
	justPress,
	leftPress,
	nextPress,
	openSkillsWindow,
	resetSkillState,
	rightPress,
	scrollBarPress,
} from "../src/GUIScripts/iwd2/Skills.js";

/* ---------------------------------------------------------------- fixtures */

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

function table(columns, rowsByName) {
	const names = Object.keys(rowsByName);
	const stub = {
		columns,
		getRowCount: () => names.length,
		getColumnCount: () => columns.length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => names.indexOf(String(name)),
		getColumnIndex: (name) => columns.indexOf(String(name)),
		queryField: (row, col) => {
			const key = typeof row === "number" ? names[row] : String(row);
			const values = rowsByName[key];
			if (!values) return "";
			const name = typeof col === "number" ? columns[col] : String(col);
			const value = values[name];
			return value === undefined ? "" : String(value);
		},
		queryFieldSigned: (row, col) => Number(stub.queryField(row, col)) || 0,
		queryFieldUnsigned: (row, col) => Number(stub.queryField(row, col)) >>> 0,
		findTableValue: (col, value, start = 0) => {
			for (let i = start; i < names.length; i++) {
				if (String(rowsByName[names[i]][col]) === String(value)) return i;
			}
			return -1;
		},
	};
	return stub;
}

/** The description/bonus strrefs the window resolves through GetString. */
const STR = { 36789: "Done", 15416: "Back", 17248: "Skills help" };
for (let i = 0; i < 8; i++) {
	STR[3000 + i] = `Skill${i}`; // the name column
	STR[4000 + i] = `Skill${i} description`; // the description column
}

/**
 * The four skill rows the fixtures exercise. `Skill0` costs 1 and starts at 2, `Skill1` costs 2,
 * `Skill2` has no cost column (untrainable by this class), `Skill3` costs 1 and is at its floor.
 */
function skillBag({ rows = 4, costTable = true } = {}) {
	const skills = {};
	const skilcost = {};
	const skillsta = {};
	for (let i = 0; i < rows; i++) {
		// 0 = unused, 1 = name strref, 2 = description strref, 3 = HUMAN's bonus column (SKILL_COLUMN+1)
		skills[`SKILL${i}`] = { 0: 0, 1: 3000 + i, 2: 4000 + i, 3: 1 };
		skilcost[`SKILL${i}`] = { 0: i === 2 ? 0 : i === 1 ? 2 : 1 };
		skillsta[`SKILL${i}`] = { 0: 100 + i };
	}
	return {
		skillpts: table(["0", "1"], { BASE: { 0: 2, 1: 3 } }),
		racskill: table(["BONUS", "LEVEL1_BONUS"], { HUMAN: { BONUS: 1, LEVEL1_BONUS: 2 } }),
		skills: table(["0", "1", "2", "3"], skills),
		skilcost: costTable ? table(["0", "1"], skilcost) : null,
		skillsta: table(["0", "1"], skillsta),
	};
}

function installTables() {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => {
			if (name === "classes") {
				return table(["CLASS", "CLASSID"], { FIGHTER: { CLASS: 7, CLASSID: 4 } });
			}
			if (name === "clskills") return table(["HATERACE"], { FIGHTER: { HATERACE: "*" } });
			if (name === "racetext") {
				return table(["ID", "SKILL_COLUMN"], { HUMAN: { ID: 5, SKILL_COLUMN: 2 } });
			}
			return table(["X"], { ROW: { X: 0 } });
		},
	});
	return getCommonTables();
}

function control(id) {
	return {
		id,
		text: undefined,
		color: undefined,
		state: undefined,
		varAssoc: null,
		actions: new Map(),
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setActionInterval(ms) {
			this.interval = ms;
		},
		makeDefault() {},
		makeEscape() {},
		removed: false,
		removeFromSuperview() {
			this.removed = true;
		},
		clearScriptingRefs() {},
	};
}

function win() {
	const controls = new Map();
	return {
		controls,
		getControl: (id) => {
			if (!controls.has(id)) controls.set(id, control(id));
			return controls.get(id);
		},
		closed: 0,
		proxy: null,
		focusCount: 0,
		close() {
			this.closed++;
		},
		setEventProxy(proxy) {
			this.proxy = proxy;
		},
		focus() {
			this.focusCount++;
		},
	};
}

/** A facade with the dictionary, the window packs, the five tables and the actor. */
function fakeSvc({ windows = {}, vars = {}, base = {}, skills = skillBag() } = {}) {
	const varMap = new Map(Object.entries(vars));
	const writes = [];
	const tokens = new Map();
	const actor = {
		Tag: "PC",
		getStat: (stat) => base[stat] ?? 0,
		getBase: (stat) => base[stat] ?? 0,
	};
	const svc = {
		actor,
		writes,
		tokens,
		varMap,
		scripts: [],
		modal: null,
		skills,
		game: { findPC: (id) => (id === 1 ? actor : null) },
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, value) => varMap.set(name, value),
		SetToken: (name, value) => tokens.set(name, value),
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		GetPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		getPlayerStat: (who, stat, b = 0) => (b ? (base[stat] ?? 0) : (base[stat] ?? 0)),
		SetPlayerStat: (who, stat, value) => writes.push([stat, value]),
		GameGetSelectedPCSingle: () => actor,
		LoadWindow: (id, pack) => windows[`${pack}:${id}`] ?? null,
		LoadTable: (name) => svc.skills[name] ?? null,
		SetNextScript: (name) => svc.scripts.push(name),
		Control_SetText: (ctrl, text) => {
			if (!ctrl) return;
			ctrl.text = typeof text === "number" ? (STR[text] ?? `str${text}`) : String(text ?? "");
		},
		Control_SetColor: (ctrl, color) => {
			if (ctrl) ctrl.color = color;
		},
		Control_SetAction: (ctrl, fn, type = ControlAction.Click) => ctrl?.setAction(type, fn),
		Control_SetVarAssoc: (ctrl, name, value, min, max) => {
			if (ctrl) ctrl.varAssoc = [name, value, min, max];
		},
		Button_SetState: (ctrl, state) => {
			if (ctrl) ctrl.state = state;
		},
		Window_ShowModal: (_win, shadow) => {
			svc.modal = shadow;
		},
	};
	return svc;
}

/** The level-up mode: class column 0, one level gained, INT 14, four class levels, 3 spare points. */
function levelUpSvc(over = {}) {
	const { base: overBase, ...rest } = over;
	const window = win();
	const svc = fakeSvc({
		windows: { "GUIREC:55": window },
		vars: { LUClass: 0, LevelDiff: 1 },
		...rest,
		base: {
			[IE.IE_CLASSLEVELSUM]: 4,
			[IE.IE_INT]: 14,
			[IE.IE_UNUSED_SKILLPTS]: 3,
			[IE.IE_RACE]: 5,
			...overBase,
		},
	});
	svc.window = window;
	return svc;
}

/** The chargen mode: BaseClass 1 (1-based → column 0), level 1, INT 14, 3 spare points. */
function chargenSvc(over = {}) {
	const { base: overBase, ...rest } = over;
	const window = win();
	const svc = fakeSvc({
		windows: { "GUICG:6": window },
		vars: { Slot: 1, BaseClass: 1 },
		...rest,
		base: {
			[IE.IE_INT]: 14,
			[IE.IE_UNUSED_SKILLPTS]: 3,
			[IE.IE_RACE]: 5,
			...overBase,
		},
	});
	svc.window = window;
	return svc;
}

/* --------------------------------------------------------------- the rows */

test("Skills.py:168–179 — a press publishes the row index into the Skill variable", () => {
	// the window binds every button to "Skill"; Button::DoToggle (Button.cpp:592–595) is what writes
	// the dictionary on a press, which is why the handlers can read GetVar ("Skill")
	setGuiDictionary(new Map());
	const button = new Button(new Region(0, 0, 30, 30));
	button.bindDictVariable("Skill", 4);
	const seen = [];
	button.setAction(ControlAction.Click, () => seen.push(getGuiDictionary().get("Skill")));
	button.doToggle();
	button.performAction(ControlAction.Click);
	assert.equal(getGuiDictionary().get("Skill"), 4);
	assert.deepEqual(seen, [4], "the handler sees the pressed row");
});

test("Skills.py:99–213 — the level-up window builds on GUIREC:55 with nine rows", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc();
	const window = openSkillsWindow(svc, 0);

	assert.equal(window, svc.window);
	const state = getSkillState();
	assert.equal(state.buttonCount, 9, ":164");
	assert.equal(state.charGen, 0);
	// :187 — a level-up has no Back button
	assert.equal(window.getControl(105).removed, true);
	// :189–192 — done, default
	assert.equal(window.getControl(0).text, "Done");
	assert.equal(window.getControl(92).text, "Skills help", ":194–195");
	// :197–203 — the scrollbar owns TopIndex, is the event proxy and there is nothing to scroll (LASTROW-1)
	assert.equal(window.proxy, window.getControl(104));
	assert.equal(typeof window.getControl(104).actions.get(ControlAction.ValueChange), "function");
	assert.deepEqual(window.getControl(104).varAssoc, ["TopIndex", 0, 0, 0]);
	assert.equal(svc.varMap.get("TopIndex"), 0);
	// :209 — modally
	assert.equal(svc.modal, 1);
	assert.equal(window.focusCount, 0);
	// :157 — the pool is published as the "number" token
	assert.equal(svc.tokens.get("number"), "8");
});

test("Skills.py:121–141 — the level-up pool: base + INT bonus, race bonus, the spare stat", () => {
	// skillpts[0][0] = 2, INT 14 → +2 × 1 level = 4; race HUMAN +1 × 1 = 5; level 4+1 = 5 so no
	// level-1 bonus; IE_UNUSED_SKILLPTS 3 → 8
	installTables();
	resetSkillState();
	const svc = levelUpSvc();
	openSkillsWindow(svc, 0);
	assert.equal(getSkillState().pointsLeft, 8);
	assert.equal(getSkillState().level, 5, ":117 — class level sum + LevelDiff");
	assert.equal(getSkillState().classColumn, 0, ":119");
	// two levels at once: twice 2 + 2, twice the human's 1, and the 3 spare points (SKILLPTS-1)
	resetSkillState();
	openSkillsWindow(levelUpSvc({ vars: { LUClass: 0, LevelDiff: 2 } }), 0);
	assert.equal(getSkillState().pointsLeft, 13);
});

test("Skills.py:126–133 — the one-point floor applies before the chargen ×4", () => {
	// skillpts 0 and INT 3 (bonus −2) → −2, floored to 1, then ×4 and ×1; no race bonus, no spare
	installTables();
	resetSkillState();
	const window = win();
	const svc = chargenSvc({
		windows: { "GUICG:6": window },
		vars: { Slot: 1, BaseClass: 1 },
		base: { [IE.IE_INT]: 3, [IE.IE_RACE]: 5, [IE.IE_UNUSED_SKILLPTS]: 0 },
		skills: {
			...skillBag(),
			skillpts: table(["0"], { BASE: { 0: 0 } }),
			racskill: table(["BONUS", "LEVEL1_BONUS"], { HUMAN: { BONUS: 0, LEVEL1_BONUS: 0 } }),
		},
	});
	openSkillsWindow(svc, 1, 1);
	assert.equal(getSkillState().pointsLeft, 4, "(0 − 2 → 1) × 4");
});

test("Skills.py:121–139 — the chargen pool: ×4, the race bonus and the level-1 bonus", () => {
	// (2 + 2) × 4 × 1 = 16, + race 1 = 17, level 1 → + 2 = 19, + 3 spare = 22
	installTables();
	resetSkillState();
	const svc = chargenSvc();
	openSkillsWindow(svc, 1, 1);
	assert.equal(getSkillState().pointsLeft, 22);
	assert.equal(getSkillState().buttonCount, 10, ":160 — ten rows in chargen");
	assert.equal(svc.window.focusCount, 1, ":211 focus instead of a modal");
	assert.equal(svc.modal, null);
});

test("Skills.py:150–157 — chargen zeroes each stat, then reads the base as the floor", () => {
	installTables();
	resetSkillState();
	const svc = chargenSvc({
		base: { [IE.IE_INT]: 14, [IE.IE_RACE]: 5, 100: 0, 101: 3, 102: 4, 103: 5 },
	});
	openSkillsWindow(svc, 1, 1);

	// four rows → four stats zeroed, in `skillsta` order (:154)
	assert.deepEqual(
		svc.writes.filter(([stat]) => stat >= 100 && stat < 104),
		[
			[100, 0],
			[101, 0],
			[102, 0],
			[103, 0],
		],
	);
	// :155–156 — the floor is the base stat, and the row variable carries it
	assert.deepEqual(getSkillState().statLowerLimit.slice(0, 4), [0, 3, 4, 5]);
	assert.equal(svc.varMap.get("Skill 1"), 3);
	assert.equal(svc.varMap.get("Skill 3"), 5);
});

test("Skills.py:150–155 — a level-up never zeroes the stats", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({ base: { [IE.IE_INT]: 14, [IE.IE_RACE]: 5, 100: 2 } });
	openSkillsWindow(svc, 0);
	assert.equal(svc.writes.length, 0, "no writes at open");
	assert.equal(getSkillState().statLowerLimit[0], 2);
});

test("Skills.py:26–84 — RedrawSkills paints names, costs and values; the buttons gate", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc();
	const window = openSkillsWindow(svc, 0);

	// :50–51 — a trainable row shows \"name (cost)\"
	assert.equal(window.getControl(0x10000001).text, "Skill0 (1)");
	assert.equal(window.getControl(0x10000002).text, "Skill1 (2)");
	// :57–59 — a row with no cost keeps its bare name
	assert.equal(window.getControl(0x10000003).text, "Skill2");
	// :61–73 — no cost disables the pair; the rest start enabled (the pool is not empty)
	assert.equal(window.getControl(0x10000003).color.r, 150, ":59 grey");
	assert.equal(window.getControl(18).state, ButtonState.DISABLED, "row 2's raise");
	assert.equal(window.getControl(19).state, ButtonState.DISABLED, "row 2's lower");
	// :68, :70 — row 0 is at its floor: it can rise, it cannot fall
	assert.equal(window.getControl(14).state, ButtonState.ENABLED);
	assert.equal(window.getControl(15).state, ButtonState.DISABLED);
	// :75–82 — the value, white at the floor
	assert.equal(window.getControl(0x10000069).text, "0");
	assert.equal(window.getControl(0x10000069).color.r, 255);
	// :30–34 — the pool label
	assert.equal(window.getControl(0x1000000c).text, "8");
	assert.equal(window.getControl(0x1000000c).color.r, 255, ":31 white in a level-up");
	assert.equal(window.getControl(0).state, ButtonState.ENABLED);
});

test("Skills.py:37–38, :68 — maxSkill is Level + 3 and it is compared against ActPoint × Cost", () => {
	installTables();
	resetSkillState();
	// level 4 + 1 = 5 → maxSkill 8; a skill at 4 with cost 2 is at the cap
	const svc = levelUpSvc({ base: { [IE.IE_INT]: 14, [IE.IE_RACE]: 5, 101: 4 } });
	const window = openSkillsWindow(svc, 0);
	svc.SetVar("Skill 1", 4);
	window.getControl(2).actions.get(ControlAction.Click); // the row exists
	svc.SetVar("Skill", 1);
	leftPress(svc);
	assert.equal(svc.varMap.get("Skill 1"), 4, "4 × 2 = 8 is the cap");
	assert.equal(getSkillState().pointsLeft, 8, "and nothing was spent");
});

test("Skills.py:77–78 — a raised row turns cyan and its plus button locks at the floor", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({ base: { [IE.IE_INT]: 14, [IE.IE_RACE]: 5, 100: 2 } });
	const window = openSkillsWindow(svc, 0);
	assert.equal(window.getControl(0x10000069).color.r, 255, "at the floor: white");
	svc.SetVar("Skill", 0);
	leftPress(svc);
	assert.equal(svc.varMap.get("Skill 0"), 3);
	assert.equal(window.getControl(0x10000069).color.r, 0, ":77 cyan");
	assert.equal(window.getControl(0x10000069).color.g, 255);
	assert.equal(window.getControl(15).state, ButtonState.ENABLED, "above the floor now");
});

test("Skills.py:220–235 — RightPress refunds a point and stops at the floor", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({ base: { [IE.IE_INT]: 14, [IE.IE_RACE]: 5, 100: 2, 101: 3 } });
	const window = openSkillsWindow(svc, 0);

	svc.SetVar("Skill", 0);
	rightPress(svc);
	assert.equal(svc.varMap.get("Skill 0"), 2, "the floor holds");
	assert.equal(getSkillState().pointsLeft, 8, "no refund below the floor");

	leftPress(svc); // 2 → 3
	assert.equal(getSkillState().pointsLeft, 7);
	rightPress(svc); // 3 → 2, refund 1
	assert.equal(svc.varMap.get("Skill 0"), 2);
	assert.equal(getSkillState().pointsLeft, 8);
	assert.equal(window.getControl(0).state, ButtonState.ENABLED);
});

test("Skills.py:237–255 — LeftPress stops at an empty pool and shows the description", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({
		// one row only, and a pool that cannot afford the second point
		base: { [IE.IE_INT]: 3, [IE.IE_RACE]: 5, [IE.IE_UNUSED_SKILLPTS]: 0 },
		skills: {
			...skillBag({ rows: 1 }),
			skillpts: table(["0"], { BASE: { 0: 1 } }),
			racskill: table(["BONUS", "LEVEL1_BONUS"], { HUMAN: { BONUS: 0, LEVEL1_BONUS: 0 } }),
		},
	});
	const window = openSkillsWindow(svc, 0);
	const pool = getSkillState().pointsLeft;
	assert.equal(pool, 1, "1 − 2 floors to 1");

	svc.SetVar("Skill", 0);
	leftPress(svc); // 0 → 1, pool 0
	assert.equal(svc.varMap.get("Skill 0"), 1);
	assert.equal(getSkillState().pointsLeft, 0);
	assert.equal(window.getControl(92).text, "Skill0 description", ":245");
	assert.equal(window.getControl(14).state, ButtonState.DISABLED, ":68 — the pool is empty");
	leftPress(svc); // no pool
	assert.equal(svc.varMap.get("Skill 0"), 1);
});

test("Skills.py:215–218 — JustPress shows the row's description strref", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc();
	openSkillsWindow(svc, 0);
	svc.SetVar("Skill", 2);
	justPress(svc);
	assert.equal(getSkillState().textArea.text, "Skill2 description");
});

test("Skills.py:85–93 — the scrollbar accepts only a top index that leaves a full page", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({ skills: skillBag({ rows: 16 }) });
	openSkillsWindow(svc, 0); // nine rows

	svc.SetVar("TopIndex", 7); // 7 + 9 = 16: the last full page
	scrollBarPress(svc);
	assert.equal(getSkillState().topIndex, 7);

	const lines = captureLogs(() => {
		svc.SetVar("TopIndex", 8); // 8 + 9 = 17 > 16
		scrollBarPress(svc);
	});
	assert.equal(getSkillState().topIndex, 7, "refused");
	assert.ok(
		lines.some(
			(l) => l.level === LogLevel.WARNING && l.message.includes("would leave the 16 skill rows"),
		),
		`got ${JSON.stringify(lines)}`,
	);
});

test("Skills.py:256–267 — BackPress zeroes the variables and the stats, closes and returns a page", () => {
	installTables();
	resetSkillState();
	const svc = chargenSvc();
	const window = openSkillsWindow(svc, 1, 1);
	svc.SetVar("Skill 0", 4);

	backPress(svc);
	assert.equal(window.closed, 1);
	assert.deepEqual(svc.scripts, ["CharGen6"]);
	assert.equal(svc.varMap.get("Skill 0"), 0);
	assert.deepEqual(
		svc.writes.filter(([stat]) => stat >= 100 && stat < 104),
		[
			[100, 0],
			[101, 0],
			[102, 0],
			[103, 0],
			[100, 0],
			[101, 0],
			[102, 0],
			[103, 0],
		],
		"the open's own zeroing and the back press's",
	);
});

test("Skills.py:268–299 — NextPress in chargen adds the race column and goes to Feats", () => {
	installTables();
	resetSkillState();
	const svc = chargenSvc();
	const window = openSkillsWindow(svc, 1, 1);
	svc.SetVar("Skill 0", 2);
	svc.SetVar("Skill 1", 1);

	const lines = captureLogs(() => nextPress(svc));
	assert.equal(window.closed, 1);
	assert.deepEqual(svc.scripts, ["Feats"], ":295");
	// :272–277 — SKILL_COLUMN is 2 for HUMAN, and the table has one less intro column → column 3
	assert.deepEqual(
		svc.writes.filter(([stat]) => stat >= 100 && stat < 104),
		[
			[100, 0],
			[101, 0],
			[102, 0],
			[103, 0],
			[100, 3],
			[101, 2],
			[102, 1],
			[103, 1],
		],
		"the four zeroes, then every row plus its racial bonus",
	);
	assert.ok(
		lines.every((l) => l.level !== LogLevel.ERROR),
		`got ${JSON.stringify(lines)}`,
	);
});

test("Skills.py:288–299 — NextPress in a level-up stores the pool and opens the feats window", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc();
	const window = openSkillsWindow(svc, 0);
	svc.SetVar("Skill 0", 2);

	const lines = captureLogs(() => nextPress(svc));
	assert.equal(window.closed, 1);
	assert.deepEqual(
		svc.writes.filter(([stat]) => stat >= 100 && stat < 104),
		[
			[100, 2],
			[101, 0],
			[102, 0],
			[103, 0],
		],
		"no racial bonus outside chargen (:280)",
	);
	assert.ok(
		svc.writes.some(([stat, value]) => stat === IE.IE_UNUSED_SKILLPTS && value === 8),
		":297 — the unspent pool goes back to the stat",
	);
	// :298–299 — the chain hands over to iwd2/Feats.py, whose own stub misses its tables (r1992)
	assert.ok(
		lines.some((l) => l.message.includes("feats is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
});

test("Skills.py:99–108 — the missing tables are reported, not thrown", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({ skills: {} }); // nothing loads
	const lines = captureLogs(() => openSkillsWindow(svc, 0));
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && l.message.includes("skillpts is missing")),
		`got ${JSON.stringify(lines)}`,
	);

	resetSkillState();
	const svc2 = levelUpSvc();
	svc2.skills = { ...skillBag(), skilcost: null };
	const lines2 = captureLogs(() => openSkillsWindow(svc2, 0));
	assert.ok(
		lines2.some((l) => l.level === LogLevel.ERROR && l.message.includes("skilcost is missing")),
		`got ${JSON.stringify(lines2)}`,
	);
});

test("Skills.py:23, :150–155 — a skills table longer than the sixteen-entry array is reported", () => {
	installTables();
	resetSkillState();
	const svc = levelUpSvc({ skills: skillBag({ rows: 20 }) });
	const lines = captureLogs(() => openSkillsWindow(svc, 0));
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR && l.message.includes("the limit array holds 16")),
		`got ${JSON.stringify(lines)}`,
	);
	assert.equal(getSkillState().statLowerLimit.length, 16, "the array stays sixteen long");
	assert.equal(svc.varMap.get("Skill 15"), 0);
	assert.equal(svc.varMap.get("Skill 16"), undefined, "the seventeenth row is not touched");
});
