// SPDX-License-Identifier: GPL-2.0-or-later
// r2039 — PST's record sheet (`GUIScripts/pst/GUIREC.py`), slice 1 of the file:
// the window globals, InitRecordsWindow/UpdateRecordsWindow (GUIREC.py:59–243), the nine
// help handlers (:249–364), GetCharacterHeader (:366–422), GetNextLevelExp (:425–435) and
// GetStatOverview (:438–598). The information/biography windows and the level-up chain are
// slice 2, so their two entry points must still refuse *loudly* (rule 12).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonImage, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlType } from "../src/core/GUI/Control.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	getAvatarHeader,
	getCharacterHeader,
	getLevelUpState,
	getNextLevelExp,
	getRecordsWindow,
	getStatOverview,
	getStatsOverview,
	getStatTable,
	initRecordsWindow,
	onRecordsButtonLeave,
	onRecordsHelpAlignment,
	onRecordsHelpArmorClass,
	onRecordsHelpCharisma,
	onRecordsHelpConstitution,
	onRecordsHelpDexterity,
	onRecordsHelpFaction,
	onRecordsHelpHitPoints,
	onRecordsHelpIntelligence,
	onRecordsHelpStat,
	onRecordsHelpStrength,
	onRecordsHelpWisdom,
	openInformationWindow,
	openLevelUpWindow,
	openRecordsWindow,
	resetRecordsWindow,
	setLevelUpState,
	toggleRecordsWindow,
	updateRecordsWindow,
} from "../src/GUIScripts/pst/GUIREC.js";

/** The record sheet's control ids (GUIREC.py:67–106, :132–237). */
const CID = Object.freeze({
	HELP: 0,
	PORTRAIT: 2,
	ALIGNMENT: 5,
	FACTION: 6,
	INFO: 7,
	REFORM: 8,
	LEVELUP: 9,
	NAME: 0x1000000a,
	AC: 0x1000000b,
	HP: 0x1000000c,
	HP_MAX: 0x1000000d,
	FIRST_STAT: 0x1000000e,
	RACE: 0x10000014,
	SEX: 0x10000015,
	CLASS: 0x10000016,
	FIRST_STAT_BUTTON: 31,
	AC_BUTTON: 37,
	HP_BUTTON: 38,
});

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

/**
 * A 2DA stand-in covering every lookup the port makes: rows and columns resolve by name or
 * index, like the engine's own Table (`GetValue`/`GetRowName`/`GetRowIndex`).
 */
function makeTable(cols, rows) {
	const byName = new Map(rows.map(([name], i) => [String(name), i]));
	const byNameUpper = new Map(rows.map(([name], i) => [String(name).toUpperCase(), i]));
	const cells = rows.map(([, cell]) => cell ?? {});
	const colIndex = new Map(cols.map((col, i) => [String(col), i]));
	const rowOf = (row) => {
		if (typeof row === "number") return row >= 0 && row < rows.length ? row : -1;
		const key = String(row);
		return byName.get(key) ?? byNameUpper.get(key.toUpperCase()) ?? -1;
	};
	const colOf = (col) => {
		if (typeof col === "number") return col >= 0 && col < cols.length ? col : -1;
		return colIndex.get(String(col)) ?? -1;
	};
	const field = (row, col) => {
		const r = rowOf(row);
		const c = colOf(col);
		if (r < 0 || c < 0) return null;
		const value = cells[r][cols[c]];
		// Table::QueryField answers text, like the real 2DA table (CHU-63).
		return value === undefined ? null : String(value);
	};
	return {
		getRowCount: () => rows.length,
		getRowName: (row) => rows[rowOf(row)]?.[0] ?? "",
		getRowIndex: (name) => rowOf(name),
		getColumnIndex: (name) => colOf(name),
		getColumnName: (i) => cols[i] ?? "",
		queryField: field,
		queryFieldSigned: (row, col) => Number(field(row, col) ?? 0) || 0,
		queryDefault: () => "*",
		findTableValue(col, value) {
			const c = colOf(col);
			if (c < 0) return -1;
			return cells.findIndex((cell) => (cell[cols[c]] ?? null) === value);
		},
	};
}

/** PST's four class rows, indexed the way `IE_CLASS - 1` reads them (:369). */
const CLASS_ROWS = [
	["FIGHTER", 1],
	["MAGE", 2],
	["CLERIC", 3],
	["THIEF", 4],
];

/** The `hpconbon`/`dexmod` tables are read by stat value; fill 26 rows of them. */
function statRows(size, cell) {
	return Array.from({ length: size }, (_, i) => [`${i}`, cell(i)]);
}

/** Every table the sheet reads, with `fighterMulti` opening the multiclass branch. */
function makeTables({ fighterMulti = "*" } = {}) {
	const races = Array.from({ length: 60 }, (_, i) => [`RACE${i}`, { NAME: 3000 + i }]);
	races[0] = ["HUMAN", { NAME: 3000 }];
	races[44] = ["MORTE", { NAME: 3044 }];
	races[50] = ["RESTLESS_SPIRIT", { NAME: 3050 }];
	races[59] = ["GHOST", { NAME: 3059 }];
	const aligns = Array.from({ length: 9 }, (_, i) => [`ALIGN${i}`, { DESC_REF: 7000 + i }]);
	return {
		// CommonTables.Load (CommonTables.py:17–57)
		classes: makeTable(
			["ID", "MULTI"],
			CLASS_ROWS.map(([name, id]) => [
				name,
				{ ID: id, MULTI: name === "FIGHTER" ? fighterMulti : "*" },
			]),
		),
		clastext: makeTable(
			["CLASSID", "LOWER"],
			// PST's clastext LOWER is a strref (unhardcoded/pst/clastext.2da) (CHU-63).
			CLASS_ROWS.map(([name, id]) => [name, { CLASSID: id, LOWER: 9000 + id }]),
		),
		clskills: makeTable(
			["FIGHTER", "MAGE", "CLERIC", "THIEF"],
			[
				["OPEN_LOCKS", { THIEF: 1 }],
				["STEALTH", { THIEF: 1 }],
				["FIND_TRAPS", { THIEF: 1 }],
				["PICK_POCKETS", { THIEF: 1 }],
			],
		),
		racetext: makeTable(["NAME"], races),
		racedata: makeTable(["A"], []),
		xplevel: makeTable(
			["1", "2", "3", "4", "5", "6", "20", "21"],
			[
				[
					"FIGHTER",
					{ 1: 0, 2: 2000, 3: 4000, 4: 6000, 5: 8000, 6: 10000, 20: 1500000, 21: 2000000 },
				],
				["MAGE", { 1: 0, 2: 2500, 3: 5000, 4: 7500, 5: 10000, 6: 12500, 20: 1600000, 21: 2100000 }],
				["CLERIC", { 1: 0, 2: 1500, 3: 3000, 4: 4500, 5: 6000, 6: 7500, 20: 1400000, 21: 1900000 }],
				["THIEF", { 1: 0, 2: 1250, 3: 2500, 4: 3750, 5: 5000, 6: 6250, 20: 1300000, 21: 1800000 }],
			],
		),
		strmod: makeTable(
			["TOHIT", "DMG"],
			statRows(26, (i) => ({ TOHIT: i === 18 ? 1 : 0, DMG: i === 18 ? 2 : 0 })),
		),
		strmodex: makeTable(
			["TOHIT", "DMG"],
			statRows(101, () => ({ TOHIT: 0, DMG: 0 })),
		),
		spldisp: makeTable(["A"], []),
		itemtype: makeTable(["A"], []),
		ability: makeTable(["A"], []),
		// gs.GameData tables the sheet loads directly
		genders: makeTable(
			[0],
			[
				["MALE", { 0: 3100 }],
				["FEMALE", { 0: 3101 }],
			],
		),
		aligns: makeTable(["DESC_REF"], aligns),
		factions: makeTable(
			[0, 1],
			[
				["NONE", { 0: 5000, 1: 0 }],
				["ALLY", { 0: 5001, 1: 1 }],
			],
		),
		pdolls: makeTable(
			["STATS"],
			[
				["0x00", { STATS: "MPORTRA" }],
				["0x01", { STATS: "MPORTRA1" }],
			],
		),
		dexmod: makeTable(
			["A", "B", "AC"],
			statRows(26, (i) => ({ AC: i > 15 ? -2 : 0 })),
		),
		hpconbon: makeTable(
			["X", "BONUS"],
			statRows(26, (i) => ({ BONUS: i > 14 ? 2 : 0 })),
		),
		states: makeTable(
			["NAME_REF"],
			[
				["0", { NAME_REF: 6000 }],
				["1", { NAME_REF: 6001 }],
			],
		),
		lvl21pls: makeTable(
			["XPGAP"],
			[
				["FIGHTER", { XPGAP: 250000 }],
				["MAGE", { XPGAP: 260000 }],
				["THIEF", { XPGAP: 240000 }],
				["CLERIC", { XPGAP: 230000 }],
			],
		),
		abcomm: makeTable(
			["STR", "DEX", "INT", "WIS", "CON", "CHR"],
			[
				["18", { STR: 5004, DEX: 5005, INT: 5006, WIS: 5007, CON: 5008, CHR: 5009 }],
				["10", { STR: 5014, DEX: 5015, INT: 5016, WIS: 5017, CON: 5018, CHR: 5019 }],
				["16", { STR: 5024, DEX: 5025, INT: 5026, WIS: 5027, CON: 5018, CHR: 5029 }],
				["9", { STR: 5034, DEX: 5035, INT: 5036, WIS: 5037, CON: 5038, CHR: 5019 }],
			],
		),
	};
}

/** The TLK: one row carries the `{}` slots `OnRecordsHelpStat` formats (:288–305 test). */
function makeString(ref) {
	if (ref === 5004) return "To hit {0}, damage {1}";
	return `STR:${ref}`;
}

function makePc(stats = {}, base = {}) {
	const values = new Map();
	const bases = new Map();
	for (const [id, value] of Object.entries(stats)) values.set(Number(id), value);
	for (const [id, value] of Object.entries(base)) bases.set(Number(id), value);
	const pc = {
		values,
		bases,
		getStat(id) {
			return this.values.get(id) ?? 0;
		},
		getBase(id) {
			return this.bases.has(id) ? this.bases.get(id) : this.getStat(id);
		},
		getLongName: () => "TNO",
		getAbilityBonus: () => 0,
		spellbook: { getMemorizableSpellsCount: () => 0 },
	};
	return pc;
}

function makeSvc({ pc = makePc(), canLevelUp = false, tables = makeTables(), spells = null } = {}) {
	const lookups = (name) => tables[String(name).toLowerCase()] ?? null;
	const gs = {
		gameData: {
			loadTable: lookups,
			// Button_SetSprites' BAM lookup; a frame records what it was cut from.
			getFactoryResource: (resref) => ({
				getFrame: (frame, cycle) => ({ resref, frame, cycle }),
			}),
		},
		getString: makeString,
	};
	const svc = {
		gameType: "pst",
		gs,
		gameData: gs.gameData,
		tables,
		lookups,
		stringRefs: [],
		images: [],
		canLevelUpCalls: [],
		combatCalls: [],
		getString: makeString,
		loadTable: lookups,
		// only clastext is optional-but-present; the rest of CommonTables is required
		hasResource: (name) => String(name).toLowerCase() === "clastext",
		gameGetSelectedPCSingle: () => pc,
		canLevelUp: (actor) => {
			svc.canLevelUpCalls.push(actor);
			return canLevelUp; // LUCommon.CanLevelUp returns a bool (LUCommon.py:80)
		},
		GetCombatDetails: (actor, which) => {
			svc.combatCalls.push([actor, which]);
			return { APR: pc.apr ?? 3, ToHitStats: [] };
		},
		getImage: (ref) => {
			svc.images.push(ref);
			return { ref };
		},
		// the real svc's loadSymbol (an IDS adapter); GetValue(int) answers the symbol name
		loadSymbol: (name) => (name === "ALIGN" ? { getValue: (align) => `ALIGN${align - 14}` } : null),
		getTokenDictionary: () => new Map(),
	};
	if (spells) pc.spellbook = spells;
	return svc;
}

function makeControl(id, kind = "label") {
	const ctl = {
		id,
		flags: 0,
		state: ButtonState.UNPRESSED,
		text: "",
		tooltip: "",
		colors: [],
		sprites: [],
		actions: {},
		picture: null,
		appends: [],
	};
	ctl.ControlType = kind === "button" ? ControlType.BUTTON : ControlType.LABEL;
	ctl.setFlags = (flags, op) => {
		if (op === BitOp.OR) ctl.flags |= flags;
		else if (op === BitOp.NAND) ctl.flags &= ~flags;
		else ctl.flags = flags;
	};
	ctl.setAction = (action, fn) => {
		ctl.actions[action] = fn;
	};
	ctl.setText = (text) => {
		ctl.text = text;
	};
	ctl.appendText = (text) => {
		ctl.appends.push(text);
		ctl.text += text;
	};
	ctl.setTooltip = (text) => {
		ctl.tooltip = text;
	};
	ctl.setState = (state) => {
		ctl.state = state;
	};
	// No setSprites here: Button_SetSprites is a binding that fills the four images.
	ctl.setImage = (slot, image) => {
		if (slot === ButtonImage.None) ctl.sprites = [""];
		else if (slot === ButtonImage.Unpressed)
			ctl.sprites = image ? [image.resref, image.cycle, image.frame] : [];
	};
	ctl.setPicture = (picture) => {
		ctl.picture = picture;
	};
	ctl.setColors = (color) => {
		ctl.colors = [color];
	};
	ctl.setTextColor = (color) => {
		ctl.colors = [color];
	};
	ctl.assignScriptingRef = () => {};
	ctl.removeScriptingRef = () => {};
	return ctl;
}

/** The controls the record sheet authors (all of :67–106 and :132–237). */
function makeWindow() {
	const controls = new Map();
	const add = (id, kind) => {
		const ctl = makeControl(id, kind);
		controls.set(id, ctl);
		return ctl;
	};
	for (let i = 0; i < 6; i++) add(CID.FIRST_STAT + i);
	for (let i = 0; i < 6; i++) add(CID.FIRST_STAT_BUTTON + i, "button");
	for (const id of [CID.HELP, CID.NAME, CID.AC, CID.HP, CID.HP_MAX, CID.RACE, CID.SEX, CID.CLASS])
		add(id);
	for (const id of [CID.PORTRAIT, CID.ALIGNMENT, CID.FACTION, CID.INFO, CID.REFORM, CID.LEVELUP])
		add(id, "button");
	add(CID.AC_BUTTON, "button");
	add(CID.HP_BUTTON, "button");
	return {
		controls,
		getControl: (id) => controls.get(id) ?? null,
	};
}

/** Load the shared tables for one fixture and return the window it paints into. */
function setup(options = {}) {
	resetRecordsWindow();
	resetCommonTables();
	const svc = makeSvc(options);
	loadCommonTables(svc);
	const window = makeWindow();
	initRecordsWindow(svc, window);
	return { svc, window };
}

test("InitRecordsWindow wires the three buttons and all nine help hotspots", () => {
	const { svc, window } = setup();
	assert.equal(window.getControl(CID.INFO).text, "STR:4245");
	assert.equal(window.getControl(CID.REFORM).text, "STR:4244");
	assert.equal(window.getControl(CID.LEVELUP).text, "STR:4246");
	assert.equal(getRecordsWindow(), window);
	assert.equal(getStatTable(), svc.tables.abcomm);

	for (let i = 0; i < 6; i++) {
		const button = window.getControl(CID.FIRST_STAT_BUTTON + i);
		assert.equal(button.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
		assert.equal(button.state, ButtonState.LOCKED);
		assert.deepEqual(button.sprites, [""]);
		assert.equal(typeof button.actions[ControlAction.HoverBegin], "function");
		assert.equal(typeof button.actions[ControlAction.HoverEnd], "function");
	}
	for (const id of [CID.AC_BUTTON, CID.HP_BUTTON]) {
		const button = window.getControl(id);
		assert.equal(button.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
		assert.equal(button.state, ButtonState.LOCKED);
		assert.equal(typeof button.actions[ControlAction.HoverBegin], "function");
	}
});

test("InitRecordsWindow logs a missing abcomm table (GUIREC.py:64)", () => {
	const tables = makeTables();
	delete tables.abcomm;
	const svc = makeSvc({ tables });
	resetRecordsWindow();
	resetCommonTables();
	const window = makeWindow();
	const lines = captureLogs(() => initRecordsWindow(svc, window));
	assert.equal(getStatTable(), null);
	assert.ok(
		lines.some((line) => line.includes("abcomm.2da is missing")),
		lines.join("\n"),
	);
});

test("UpdateRecordsWindow enables Level Up only from CanLevelUp (:125–129)", () => {
	const off = setup();
	updateRecordsWindow(off.svc, off.window);
	assert.equal(off.window.getControl(CID.LEVELUP).state, ButtonState.DISABLED);
	assert.deepEqual(off.svc.canLevelUpCalls, [off.svc.gameGetSelectedPCSingle()]);

	const on = setup({ canLevelUp: true });
	updateRecordsWindow(on.svc, on.window);
	assert.equal(on.window.getControl(CID.LEVELUP).state, ButtonState.ENABLED);
});

test("UpdateRecordsWindow paints the name and the STATS portrait (:132–139)", () => {
	const pc = makePc({ [IE.IE_ANIMATION_ID]: 1 });
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	assert.equal(window.getControl(CID.NAME).text, "TNO");

	const portrait = window.getControl(CID.PORTRAIT);
	assert.equal(portrait.state, ButtonState.LOCKED);
	assert.equal(portrait.flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
	assert.equal(portrait.flags & ButtonFlags.PICTURE, ButtonFlags.PICTURE);
	// GetActorPortrait resolves the Pdolls STATS cell, then SetPicture loads that resref.
	assert.deepEqual(svc.images, ["MPORTRA1"]);
	assert.deepEqual(portrait.picture, { ref: "MPORTRA1" });
});

test("UpdateRecordsWindow prints AC and both HP values with their strref tooltips (:142–154)", () => {
	const pc = makePc({
		[IE.IE_ARMORCLASS]: 4,
		[IE.IE_HITPOINTS]: 30,
		[IE.IE_MAXHITPOINTS]: 45,
	});
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	assert.equal(window.getControl(CID.AC).text, "4");
	assert.equal(window.getControl(CID.AC).tooltip, "STR:4197");
	assert.equal(window.getControl(CID.HP).text, "30");
	assert.equal(window.getControl(CID.HP).tooltip, "STR:4198");
	assert.equal(window.getControl(CID.HP_MAX).text, "45");
	assert.equal(window.getControl(CID.HP_MAX).tooltip, "STR:4199");
});

test("UpdateRecordsWindow prints 18/xx from STREXTRA and reddens modified stats (:157–174)", () => {
	const pc = makePc(
		{
			[IE.IE_STR]: 18,
			[IE.IE_STREXTRA]: 51,
			[IE.IE_INT]: 10,
			[IE.IE_WIS]: 10,
			[IE.IE_DEX]: 15,
			[IE.IE_CON]: 16,
			[IE.IE_CHR]: 9,
		},
		{ [IE.IE_INT]: 12 },
	);
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);

	const label = (i) => window.getControl(CID.FIRST_STAT + i);
	assert.equal(label(0).text, "18/51"); // %02d, :163–166
	assert.equal(label(0).colors[0].r, 255);
	assert.equal(label(1).text, "10");
	assert.equal(label(1).colors[0].r, 255); // modified (base 12)
	assert.equal(label(1).colors[0].g, 0);
	assert.equal(label(2).text, "10");
	assert.equal(label(2).colors[0].r, 255); // unmodified
	assert.equal(label(2).colors[0].g, 255);
	assert.equal(label(4).text, "16");
});

test("UpdateRecordsWindow reads race from SPECIES with the Vhailor/Morte saves (:178–195)", () => {
	const vhailor = makePc({ [IE.IE_SPECIES]: 0, [IE.IE_SPECIFIC]: 3, [IE.IE_RACE]: 1 });
	let fixture = setup({ pc: vhailor });
	updateRecordsWindow(fixture.svc, fixture.window);
	assert.equal(fixture.window.getControl(CID.RACE).text, "STR:3050"); // RESTLESS_SPIRIT

	const morte = makePc({ [IE.IE_SPECIES]: 0, [IE.IE_SPECIFIC]: 9, [IE.IE_RACE]: 1 });
	fixture = setup({ pc: morte });
	updateRecordsWindow(fixture.svc, fixture.window);
	assert.equal(fixture.window.getControl(CID.RACE).text, "STR:3044"); // MORTE

	const plain = makePc({ [IE.IE_SPECIES]: 0, [IE.IE_SPECIFIC]: 1, [IE.IE_RACE]: 45 });
	fixture = setup({ pc: plain });
	updateRecordsWindow(fixture.svc, fixture.window);
	assert.equal(fixture.window.getControl(CID.RACE).text, "STR:3044"); // RACE - 1

	const normal = makePc({ [IE.IE_SPECIES]: 60 });
	fixture = setup({ pc: normal });
	updateRecordsWindow(fixture.svc, fixture.window);
	assert.equal(fixture.window.getControl(CID.RACE).text, "STR:3059"); // GHOST
});

test("UpdateRecordsWindow reads sex from GENDERS and the class's LOWER cell (:197–209)", () => {
	const pc = makePc({ [IE.IE_SEX]: 2, [IE.IE_CLASS]: 2 });
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	// :198 — GENDERS is read with GTV_STR, so upstream prints the cell text as is: the
	// strref digits. An upstream quirk, kept verbatim (CHU-63 note; r1935 precedent).
	assert.equal(window.getControl(CID.SEX).text, "3101"); // FEMALE
	assert.equal(window.getControl(CID.CLASS).text, "STR:9002", ":206 — the LOWER strref resolves");
});

test("UpdateRecordsWindow frames the alignment sprite and resolves ALIGNS (:211–224)", () => {
	const pc = makePc({ [IE.IE_ALIGNMENT]: 18 });
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	const button = window.getControl(CID.ALIGNMENT);
	// (3 * 18 // 16 + 18 % 16) - 4 = 3 + 2 - 4 = 1
	assert.deepEqual(button.sprites, ["STALIGN", 0, 1], "resref, cycle 0, frame 1");
	assert.equal(button.state, ButtonState.LOCKED);
	assert.equal(typeof button.actions[ControlAction.HoverBegin], "function");

	button.actions[ControlAction.HoverBegin]();
	assert.equal(window.getControl(CID.HELP).text, "STR:20105\n\nSTR:7004"); // align 18 -> symbol 4
});

test("UpdateRecordsWindow frames the faction sprite and resolves FACTIONS (:227–237)", () => {
	const pc = makePc({ [IE.IE_FACTION]: 1 });
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	const button = window.getControl(CID.FACTION);
	assert.deepEqual(button.sprites, ["STFCTION", 0, 1], "resref, cycle 0, frame 1");
	assert.equal(button.state, ButtonState.LOCKED);

	button.actions[ControlAction.HoverBegin]();
	assert.equal(window.getControl(CID.HELP).text, "STR:20106\n\nSTR:5001");
});

test("the help area shows the overview and every hotspot replaces it (:239–260)", () => {
	const pc = makePc({ [IE.IE_CLASS]: 1, [IE.IE_LEVEL]: 3, [IE.IE_XP]: 4000, [IE.IE_STATE_ID]: 1 });
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	const help = window.getControl(CID.HELP);
	assert.equal(help.text, getStatsOverview());
	assert.ok(help.text.includes("STR:59856")); // Character state
	assert.ok(help.text.includes("STR:6001")); // states.NAME_REF

	onRecordsHelpArmorClass(svc);
	assert.equal(help.text, "STR:18493");
	onRecordsHelpHitPoints(svc);
	assert.equal(help.text, "STR:18494");
	onRecordsButtonLeave(svc);
	assert.equal(help.text, getStatsOverview());
});

test("OnRecordsHelpStat appends the abcomm row with its two bonuses formatted (:281–286)", () => {
	const pc = makePc({ [IE.IE_STR]: 18, [IE.IE_STREXTRA]: 0 });
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	onRecordsHelpStrength(svc);
	const help = window.getControl(CID.HELP);
	assert.equal(help.text, "STR:18489\n\nTo hit 1, damage 2");

	// -1 is the plain-text form: nothing is appended (:282–284)
	onRecordsHelpStat(svc, -1, 0, "plain");
	assert.equal(help.text, "plain");
});

test("the other five stat hotspots compute their own bonus columns (:307–364)", () => {
	const pc = makePc({
		[IE.IE_DEX]: 18,
		[IE.IE_INT]: 10,
		[IE.IE_WIS]: 10,
		[IE.IE_CON]: 16,
		[IE.IE_CHR]: 9,
	});
	const { svc, window } = setup({ pc });
	updateRecordsWindow(svc, window);
	const help = window.getControl(CID.HELP);

	onRecordsHelpDexterity(svc);
	assert.equal(help.text, "STR:18487\n\nSTR:5005");
	onRecordsHelpIntelligence(svc);
	assert.equal(help.text, "STR:18488\n\nSTR:5016");
	onRecordsHelpWisdom(svc);
	assert.equal(help.text, "STR:18490\n\nSTR:5017");
	onRecordsHelpConstitution(svc);
	assert.equal(help.text, "STR:18491\n\nSTR:5018");
	onRecordsHelpCharisma(svc);
	assert.equal(help.text, "STR:1903\n\nSTR:5019");
});

test("GetCharacterHeader reads TNO's level/XP pair from his current class (:373–390)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 2, // the Nameless One
		[IE.IE_CLASS]: 2, // MAGE
		[IE.IE_LEVEL]: 1,
		[IE.IE_LEVEL2]: 5,
		[IE.IE_LEVEL3]: 2,
		[IE.IE_XP]: 10,
		[IE.IE_XP_MAGE]: 25000,
		[IE.IE_XP_THIEF]: 20,
	});
	const { svc } = setup({ pc });
	const header = getCharacterHeader(svc, pc);
	assert.equal(header.PrimClass, "STR:9002", ":421 GTV_REF");
	assert.equal(header.SecoClass, "*");
	assert.equal(header.PrimLevel, 5);
	assert.equal(header.SecoLevel, 0);
	assert.equal(header.XP, 25000);
	assert.equal(header.PrimNextLevXP, 12500); // xplevel MAGE row 6
	assert.equal(header.SecoNextLevXP, 0);
});

test("GetCharacterHeader halves a multiclass pair's XP and lowercases both rows (:391–421)", () => {
	const pc = makePc({
		[IE.IE_SPECIFIC]: 1,
		[IE.IE_CLASS]: 1, // FIGHTER
		[IE.IE_LEVEL]: 4,
		[IE.IE_LEVEL2]: 2,
		[IE.IE_XP]: 9000,
	});
	const { svc } = setup({ pc, tables: makeTables({ fighterMulti: "9" }) });
	const header = getCharacterHeader(svc, pc);
	assert.equal(header.PrimClass, "STR:9001");
	assert.equal(header.SecoClass, "STR:9004"); // MULTI 9 -> the THIEF row
	assert.equal(header.PrimLevel, 4);
	assert.equal(header.SecoLevel, 2);
	assert.equal(header.XP, 4500);
	assert.equal(header.PrimNextLevXP, 8000); // fighter level 5
	assert.equal(header.SecoNextLevXP, 2500); // thief level 3
});

test("GetNextLevelExp extrapolates past level 20 from LVL21PLS (:425–435)", () => {
	const { svc } = setup();
	assert.equal(getNextLevelExp(svc, 1, "FIGHTER"), 2000);
	assert.equal(getNextLevelExp(svc, 19, "FIGHTER"), 1500000);
	// level 20: lev20 (1500000) + (20 - 19) * XPGAP (250000)
	assert.equal(getNextLevelExp(svc, 20, "FIGHTER"), 1750000);
	assert.equal(getNextLevelExp(svc, 22, "FIGHTER"), 2250000);
});

test("GetStatOverview prints the class block, APR halves and the thief-only backstab (:438–598)", () => {
	const pc = makePc({
		[IE.IE_CLASS]: 1,
		[IE.IE_LEVEL]: 3,
		[IE.IE_XP]: 4000,
		[IE.IE_STATE_ID]: 0,
		[IE.IE_ARMORCLASS]: 4,
		[IE.IE_ACSLASHINGMOD]: -2,
		[IE.IE_RESISTFIRE]: 25,
		[IE.IE_TOHIT]: 10,
		[IE.IE_LORE]: 20,
		[IE.IE_LOCKPICKING]: 40,
		[IE.IE_FREESLOTS]: 2,
		[IE.IE_PROFICIENCYBASTARDSWORD]: 1,
	});
	const { svc, window: sheet } = setup({ pc });
	updateRecordsWindow(svc, sheet);
	const text = getStatOverview(svc, pc);

	assert.ok(text.includes("STR:9001"), text); // the class row (:447)
	assert.ok(text.includes("STR:48156: 3")); // level
	assert.ok(text.includes("STR:19673: 4000")); // XP
	assert.ok(text.includes("STR:19674: 6000")); // next level
	assert.ok(text.includes("STR:6000")); // states row
	assert.ok(text.includes("STR:67209: 25%")); // RESISTFIRE through the "%" form
	assert.ok(text.includes("STR:67204: +2")); // -1 * ACSLASHINGMOD through the "p" form
	assert.ok(text.includes("STR:4209: 1\u00bd")); // APR 3 -> "1½" (:524–527)
	assert.ok(text.includes("STR:4208: 10")); // THAC0 via the "s" stat row
	assert.ok(!text.includes("STR:4211")); // a fighter gets no Open Locks row at all (:634)
	assert.ok(!text.includes("STR:4219")); // backstab only for a thief class
	assert.ok(!text.includes("STR:55011")); // free slots only for TNO
	assert.ok(text.endsWith("[p] [/p]"), text); // PST skips the [p] wrapper (:682–689)
});

test("GetStatOverview adds the free-slot row for TNO and the bonus-spell block for a cleric", () => {
	const fighter = makePc({
		[IE.IE_SPECIFIC]: 2, // TNO
		[IE.IE_CLASS]: 2, // MAGE
		[IE.IE_LEVEL2]: 5,
		[IE.IE_XP_MAGE]: 25000,
		[IE.IE_FREESLOTS]: 3,
	});
	const { svc } = setup({ pc: fighter });
	const text = getStatOverview(svc, fighter);
	assert.ok(text.includes("STR:55011: 3"), text); // free slots, only for TNO
	assert.ok(!text.includes("STR:4238")); // no cleric block

	const cleric = makePc({
		[IE.IE_CLASS]: 3,
		[IE.IE_LEVEL]: 4,
		[IE.IE_XP]: 4500,
	});
	const spells = {
		// priest slots: 3 base + 1 bonus at every level (0 = first level)
		getMemorizableSpellsCount: (type, _level, bonus = false) => (type !== 0 ? 0 : bonus ? 4 : 3),
	};
	const second = setup({ pc: cleric, spells });
	const clericText = getStatOverview(second.svc, cleric);
	assert.ok(clericText.includes("STR:4238"), clericText); // Magical Defense Adjustment
	assert.ok(clericText.includes("STR:4239: +1"), clericText); // the bonus slot
});

test("the level-up press opens the page (GUIREC:4), and without its window it says so (rule 12)", () => {
	const { svc, window } = setup();
	// the harness has no GUIREC:4, so the press reaches the page and the page refuses by name
	const lines = captureLogs(() => {
		window.getControl(CID.LEVELUP).actions[ControlAction.Click]();
	});
	assert.ok(
		lines.some((line) => line.includes("GUIREC:4 is unavailable")),
		lines.join("\n"),
	);
	const direct = captureLogs(() => openLevelUpWindow(svc));
	assert.equal(direct.length, 1);
});

test("the loaders hand the module state to the next slice and reset drops it", () => {
	assert.equal(typeof toggleRecordsWindow, "function");
	assert.equal(typeof openRecordsWindow, "function");
	setLevelUpState({
		levelDiff: [1, 0, 0],
		level: [7, 3, 1],
		classes: 1,
		numClasses: 2,
		newCharacteristicPts: 4,
	});
	const state = getLevelUpState();
	assert.deepEqual(state.levelDiff, [1, 0, 0]);
	assert.deepEqual(state.level, [7, 3, 1]);
	assert.equal(state.newCharacteristicPts, 4);
	assert.equal(state.levelUpWindow, null);

	resetRecordsWindow();
	assert.equal(getRecordsWindow(), null);
	assert.equal(getStatTable(), null);
	assert.equal(getStatsOverview(), null);
	assert.deepEqual(getAvatarHeader(), {
		PrimClass: "",
		SecoClass: "",
		PrimLevel: 0,
		SecoLevel: 0,
		XP: 0,
		PrimNextLevXP: 0,
		SecoNextLevXP: 0,
	});
	// r2042 grew the state with the accept half's fields (AcceptedLevelUp's module globals,
	// pst/GUIREC.py:33–44): the pin lists the whole shape so a silent addition fails here first.
	assert.deepEqual(getLevelUpState(), {
		levelDiff: [],
		level: [],
		classes: 0,
		numClasses: 0,
		newCharacteristicPts: 0,
		levelUpWindow: null,
		informationWindow: null,
		biographyWindow: null,
		savThrows: [0, 0, 0, 0, 0],
		hpGained: 0,
		conHPBon: 0,
		thac0Updated: false,
		thac0: 0,
		weapProfType: -1,
		currWeapProf: 0,
		weapProfGained: 0,
		numOfPrimLevUp: 0,
		numOfSecoLevUp: 0,
		skills: null,
		spells: null,
	});
});
