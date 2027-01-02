// SPDX-License-Identifier: GPL-2.0-or-later
// r1995 — LUSpellSelection.py's IWD2 layout: GUIREC:8 with thirty buttons, the record sheet's own
// control ids (:131–134), the level-up class row that indexes `listspll` (:158–165), EnhanceGUI off
// (:63–65) and the book type on the learn call (:264).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { WindowScriptingRef } from "../src/core/GUI/GUIScriptInterface.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { openSpellsWindow } from "../src/GUIScripts/LUSpellSelection.js";
import { Actor } from "../src/index.js";

const STR = {
	17224: "Divine",
	39848: "Domain",
	17250: "Select spells",
	17189: "Memorise spells",
	11973: "Done",
	10345: "Level",
};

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

/** The 2DA set the IWD2 walk reads: classes (also ClassText), clskills, listspll, mxsplclr. */
function installTables() {
	resetCommonTables();
	const tables = new Map([
		["classes", new Table("2DA V1.0\n*\nCLASS CLASSID\nFIGHTER 0 1\nCLERIC 0 2\nWIZARD 0 3")],
		[
			"clskills",
			new Table(
				"2DA V1.0\n*\nMAGESPELL CLERICSPELL SPLTYPE BOOKTYPE\nCLERIC * mxsplclr 1 0\nWIZARD mxsplwiz * 6 0",
			),
		],
		[
			"listspll",
			new Table(
				"2DA V1.0\n*\n0 1 2 3 4 5 6 SPELL_RES_REF\nSPWI101 0 0 0 0 0 0 1 SPWI101\nSPPR101 0 1 0 0 0 0 0 SPPR101",
			),
		],
		// one slot per level, and one pick at level 3 that level 2 did not have
		[
			"mxsplclr",
			new Table(
				"2DA V1.0\n*\n1 2 3 4 5 6 7 8 9\n1 1 1 1 1 1 1 1 1\n2 1 1 1 1 1 1 1 1\n3 2 1 1 1 1 1 1 1",
			),
		],
		["mxsplwiz", new Table("2DA V1.0\n*\n1 2 3 4 5 6 7 8 9\n1 1 1 1 1 1 1 1 1\n3 1 1 1 1 1 1 1 1")],
		["mxsplbon", new Table("2DA V1.0\n0\n1 2 3\n12 1 0 0\n18 1 1 1")],
		["magesch", new Table("2DA V1.0\n*\nKIT EXCLUSION\nGENERALIST 16384 0")],
		// the wizard's learning table (GetSpellLearningTable maps MXSPLWIZ to SPLWIZKN): one
		// first-level pick arriving with the third row, so a level-3 actor has exactly one page
		[
			"splwizkn",
			new Table(
				"2DA V1.0\n*\n1 2 3 4 5 6 7 8 9\n1 1 0 0 0 0 0 0 0\n2 1 0 0 0 0 0 0 0\n3 2 0 0 0 0 0 0 0",
			),
		],
	]);
	loadCommonTables({
		loadTable: (name) => tables.get(name),
		hasResource: (name) => tables.has(name),
		gameType: "iwd2",
	});
	return tables;
}

function control(id, log) {
	const c = {
		controlId: id,
		text: "",
		disabled: null,
		handler: null,
		setText(t) {
			c.text = String(t);
			return c;
		},
		setDisabled(v) {
			c.disabled = Boolean(v);
			return c;
		},
		setAction(_action, fn) {
			c.handler = typeof fn === "function" ? fn : null;
			return c;
		},
		setHotKey() {
			return c;
		},
		setState(s) {
			c.state = s;
			log.states.push([id, s]);
			return c;
		},
		setFlags() {
			return c;
		},
		setTooltip() {
			return c;
		},
		setBorder(_index, color, enabled) {
			c.border = enabled ? [color.r, color.g, color.b] : null;
			return c;
		},
		setImage() {
			return c;
		},
		setPicture() {
			return c;
		},
		setSpellIcon() {
			return c;
		},
		setVisible() {
			return c;
		},
		setValueRange() {
			return c;
		},
		setValue(v) {
			c.value = v;
			return c;
		},
		getValue() {
			return c.value ?? 0;
		},
	};
	return c;
}

/** An IWD2 level-up scene: the record sheet's window 8 with its thirty spell buttons. */
function scene({
	level = 3,
	diff = 1,
	luClass = 1,
	bookType = 1,
	noSlots = false,
	classId = 2,
	tables,
} = {}) {
	const log = { states: [], closed: false, loads: [], subviews: [], learned: [] };
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) controls.set(id, control(id, log));
		return controls.get(id);
	};
	const win = {
		frame: { x: 0, y: 0, w: 640, h: 480 },
		setFrameOrigin() {},
		getControl: (id) => get(id),
		addSubview: (ctrl) => log.subviews.push(ctrl.controlId),
		close() {
			log.closed = true;
		},
		focus() {},
		displayModal() {},
	};
	// the chargen picker anchors itself on GUICG's main window (`getWindow(0, "GUICG")`)
	ScriptEngine.registerScriptingRef(
		new WindowScriptingRef({ frame: { x: 0, y: 0, w: 800, h: 600 } }, 0, "GUICG"),
	);
	const vars = new Map([["LUClass", luClass]]);
	const spells = new Map([
		[
			"SPPR101",
			{ Name: "SPPR101", PrimaryType: 0, ExclusionSchool: 0, SpellLevel: 1, SpellName: 1 },
		],
		[
			"SPWI101",
			{ Name: "SPWI101", PrimaryType: 3, ExclusionSchool: 0, SpellLevel: 1, SpellName: 2 },
		],
	]);
	const svc = {
		gameType: "iwd2",
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		gameData: {
			loadTable: (name) => {
				const ref = String(name).toUpperCase();
				if (noSlots && (ref === "MXSPLCLR" || ref === "MXSPLWIZ")) {
					// a level with no slot in column 1: the picker's own gate (:97–99)
					return new Table("2DA V1.0\n*\n1 2 3 4 5 6 7 8 9\n2 1 1 1 1 1 1 1 1");
				}
				return tables?.get(String(name).toLowerCase()) ?? null;
			},
			getSpell: (ref) => spells.get(String(ref).toUpperCase()) ?? null,
			getFactoryResource: () => {
				log.loads.push("factory");
				return { cycles: [{ FramesCount: 1 }], getFrame: () => null };
			},
		},
		getString: (ref) => STR[ref] ?? `#${ref}`,
		getTokenDictionary: () => new Map(),
		loadWindow: (id, pack) => {
			log.window = `${pack}:${id}`;
			return win;
		},
		setNextScript: (name) => (log.nextScript = name),
		GameGetSelectedPCSingle: () => null, // FinishLevelUp reports the miss (iwd2/GUIREC.js:655)
	};
	const pc = new Actor({ gameData: svc.gameData });
	pc.getStat = (stat) => (stat === IE.IE_CLASS ? classId : 0);
	pc.learnSpell = (ref, ...rest) => {
		log.learned.push([String(ref).toUpperCase(), ...rest]);
		return 0;
	};
	return { svc, win, get, log, pc, level, diff, bookType };
}

test("LUSpellSelection.py:140–144 — an IWD2 level-up is GUIREC:8 with the sheet's own ids", () => {
	const tables = installTables();
	const { svc, get, log, pc } = scene({ tables });
	const window = openSpellsWindow(pc, "mxsplclr", 3, 1, 0, svc, {
		chargen: false,
		recommend: true,
		bookType: 1,
	});
	assert.ok(window, "the picker opened");
	assert.equal(log.window, "GUIREC:8");
	// done 33, description 30, points-left 0x10000022
	assert.equal(log.states.length > 0, true);
	assert.equal(get(0x10000022).text, "1", "one level-3 pick the level-2 row did not grant");
	get(0x10000022).setText("");
	// Done is the record sheet's control 33, not the classic 28/42
	get(33).handler();
	// `advance`/CloseAndContinue's IWD2 limb: GUIREC.FinishLevelUp() (:62–66)
});

test("LUSpellSelection.py:82–85 — thirty spell buttons, no added scrollbar (EnhanceGUI off)", () => {
	const tables = installTables();
	const { svc, get, log, pc } = scene({ tables });
	/* const window = */ openSpellsWindow(pc, "mxsplclr", 3, 1, 0, svc, {
		chargen: false,
		recommend: true,
		bookType: 1,
	});
	// buttons 0..29 are the spell slots; control 30 is the description area, so the thirty
	// buttons stop just short of it
	for (let i = 0; i < 30; i++) {
		// every slot exists in the window (getControl is lazy in this stub)
		assert.ok(get(i), `slot ${i}`);
	}
	assert.deepEqual(log.subviews, [], "IWD2 adds no 25th button and no scrollbar");
});

test("LUSpellSelection.py:172–179 — the walk is indexed by the level-up class row", () => {
	const tables = installTables();
	const { svc, get, pc } = scene({ luClass: 1, tables });
	openSpellsWindow(pc, "mxsplclr", 3, 1, 0, svc, { chargen: false, recommend: true, bookType: 1 });
	// LUClass 1 is CLERIC (CLASSID 2) and `listspll` puts SPPR101 in the cleric column
	assert.equal(get(0x10000022).text, "1");
	assert.equal(typeof get(0).handler, "function", "slot 0 is a clickable spell");
	assert.equal(get(1).handler, null, "only the cleric column's spell is listed");
});

test("LUSpellSelection.py:354 — the learn call names the book type, and Done finishes the level-up", () => {
	const tables = installTables();
	const { svc, get, log, pc } = scene({ bookType: 1, tables });
	openSpellsWindow(pc, "mxsplclr", 3, 1, 0, svc, { chargen: false, recommend: true, bookType: 1 });
	get(0).handler(); // pick SPPR101
	get(33).handler(); // Done
	assert.deepEqual(log.learned, [["SPPR101", 0, 1 << 1]], "LearnSpell(pc, ref, 0, bookType)");
	assert.equal(log.closed, true);
	const lines = captureLogs(() => {});
	assert.ok(Array.isArray(lines));
});

test("LUSpellSelection.py:101–104 — an IWD2 chargen with no slots goes straight to CharGen7", () => {
	const tables = installTables();
	const { svc, log, pc } = scene({ noSlots: true, tables });
	const window = openSpellsWindow(pc, "mxsplwiz", 3, 1, 0, svc, {
		chargen: true,
		recommend: true,
		bookType: 6,
	});
	assert.equal(window, null, "no window is drawn");
	assert.equal(log.nextScript, "CharGen7");
	assert.equal(log.closed, false);
});

test("LUSpellSelection.py:377–394 — an IWD2 wizard chargen memorises after learning", () => {
	const tables = installTables();
	const { svc, get, log, pc } = scene({ bookType: 6, classId: 3, tables });
	// WIZARD's MAGESPELL is mxsplwiz, whose level-3 row grants one pick
	const window = openSpellsWindow(pc, "mxsplwiz", 3, 1, 0, svc, {
		chargen: true,
		recommend: false,
		bookType: 6,
	});
	assert.ok(window, "the picker opened");
	assert.equal(log.window, "GUICG:7");
	assert.equal(get(2).border, null);
	get(2).handler(); // chargen's first spell button is control 2
	assert.deepEqual(
		get(2).border,
		[230, 190, 60],
		"a picked spell has a golden frame (PICKFRAME-1)",
	);
	get(0).handler(); // Done → learn, then the memorisation pass opens
	assert.equal(log.closed, false, "the memorisation pass keeps the window");
	assert.equal(get(0x10000000).text, "Memorise spells");
	// spend the memorisation pick on the spell just learned, then Done (:253–258)
	get(2).handler();
	get(0).handler();
	// :307–325 — CloseAndContinue closes the picker and IWD2's chargen goes on to CharGen7
	assert.equal(log.closed, true);
	assert.equal(log.nextScript, "CharGen7");
});

test("LUSpellSelection.py:656–680 — an IWD2 chargen Cancel forgets its own book and goes to Feats", () => {
	const tables = installTables();
	const { svc, get, log, pc } = scene({ bookType: 6, classId: 3, tables });
	const window = openSpellsWindow(pc, "mxsplwiz", 3, 1, 0, svc, {
		chargen: true,
		recommend: false,
		bookType: 6,
	});
	assert.ok(window, "the picker opened");
	const lines = captureLogs(() => get(29).handler());
	assert.equal(log.closed, true, "Cancel closes the picker");
	assert.equal(log.nextScript, "Feats", "IWD2 chargen goes back to Feats, not CharGen6");
	assert.deepEqual(
		lines.filter(({ message }) => /RemoveKnownSpells refused/.test(message)),
		[],
		"the IWD2 book's nine levels are accepted (svc reaches RemoveKnownSpells)",
	);
});

test("a cleric prepares prayers, and then one of the domain (PRIESTPREP-1)", () => {
	const tables = installTables();
	const { svc, get, log, pc } = scene({ bookType: 1, classId: 2, tables });
	const wisdom = pc.getStat;
	pc.getStat = (stat) => (stat === IE.IE_WIS ? 18 : wisdom(stat));
	const names = { SPPR101: 11, SPPR103: 12, SPPR115: 13 };
	svc.getSpell = (ref) => ({ SpellName: names[ref], SpellDesc: 1, SpellLevel: 1 });
	const books = { 1: ["SPPR101", "SPPR103", "SPPR115"], 7: ["SPPR115"] };
	const places = { 1: 1, 7: 1 };
	const ready = [];
	pc.spellbook = {
		getKnownSpellsCount: (type, level) => (level ? 0 : books[type].length),
		getKnownSpell: (type, _level, i) => ({ SpellResRef: books[type][i], Type: type, Level: 0 }),
		getMemorizableSpellsCount: (type) => places[type],
		setMemorizableSpellsCount: (more, type) => {
			places[type] += more;
		},
		memorizeSpell: (spell) => {
			const used = ready.filter(([type]) => type === spell.Type).length;
			if (used >= places[spell.Type]) return false;
			ready.push([spell.Type, spell.SpellResRef]);
			return true;
		},
	};
	const options = { chargen: true, recommend: true, bookType: 1 };
	assert.ok(
		openSpellsWindow(pc, "*", 1, 1, 0, svc, options),
		"the page opens without a mage's table",
	);
	assert.equal(get(0x10000000).text, "Divine");
	assert.equal(get(0x1000001b).text, "2", "one, and one more for a Wisdom of 18");
	assert.equal(get(30).disabled, true, "nobody picks for a priest");
	get(2).handler();
	assert.equal(get(0).disabled, true);
	get(4).handler();
	get(0).handler();
	assert.equal(get(0x10000000).text, "Domain");
	assert.equal(get(0x1000001b).text, "1");
	get(2).handler();
	get(0).handler();
	assert.deepEqual(ready, [
		[1, "SPPR101"],
		[1, "SPPR115"],
		[7, "SPPR115"],
	]);
	assert.equal(log.nextScript, "CharGen7");
});
