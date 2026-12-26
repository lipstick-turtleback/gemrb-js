// SPDX-License-Identifier: GPL-2.0-or-later
// r1670 — wave-10 GUISA-18: BG1 / IWD2 mage chargen learns first, then memorises.
//
// Oracle: GUIScripts/LUSpellSelection.py — OpenSpellsWindow lists the *learnable* spells for
// every level (:186–192, known ones deleted), and SpellsDonePress (:246–305) learns the page,
// advances to the next level with picks left (:270–286) and only then, for BG1 / an IWD2
// wizard, flips `Memorization = 1`, sets `SpellsSelectPointsLeft[0] = 1 + BonusPoints[0]` and
// calls ShowKnownSpells() (:288–305, :331–348) to spend that pick on a memorisation of a spell
// the actor just learned. The port used to pick one of the two lists at open time, so a
// BG1/IWD2 chargen mage never learned anything.
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { WindowScriptingRef } from "../src/core/GUI/GUIScriptInterface.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { openSpellsWindow } from "../src/GUIScripts/LUSpellSelection.js";
import { Actor, CREKnownSpell } from "../src/index.js";

const STR = {
	17250: "Select spells",
	17189: "Memorise spells",
	11973: "Done",
	10345: "Level SPELLLEVEL",
};

/** Capture the engine's own log lines (rule 12) for the steps a stub cannot show. */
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

const table = (rows) => ({
	queryFieldSigned: (row, col) => rows?.[String(row)]?.[String(col)] ?? 0,
	queryField: (row, col) => String(rows?.[String(row)]?.[String(col)] ?? ""),
	getRowCount: () => Object.keys(rows ?? {}).length,
});

function control(id, log) {
	const c = {
		controlId: id,
		text: "",
		disabled: null,
		handler: null,
		state: null,
		setText(t) {
			c.text = String(t);
			return c;
		},
		setDisabled(v) {
			c.disabled = Boolean(v);
			return c;
		},
		setAction(action, fn) {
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
		setBorder() {
			return c;
		},
		setImage() {
			return c;
		},
		setPicture() {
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

const spellData = {
	SPWI101: { Name: "SPWI101", PrimaryType: 5, ExclusionSchool: 0, SpellLevel: 1, SpellName: 1001 },
	SPWI102: { Name: "SPWI102", PrimaryType: 0, ExclusionSchool: 0, SpellLevel: 1, SpellName: 1002 },
	SPWI103: { Name: "SPWI103", PrimaryType: 6, ExclusionSchool: 0, SpellLevel: 1, SpellName: 1003 },
};

/** A chargen spell-picker scene for one game family. */
function scene({ gameType = "bg1", known = [], kit = 0x4000 } = {}) {
	const log = { states: [], memorized: [], closed: false };
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) controls.set(id, control(id, log));
		return controls.get(id);
	};
	const win = {
		frame: { x: 0, y: 0, w: 300, h: 300 },
		setFrameOrigin() {},
		getControl: (id) => get(id),
		addSubview() {},
		close() {
			log.closed = true;
		},
		focus() {},
		displayModal() {},
	};
	// GUICG is where the picker anchors itself (`getWindow(0, "GUICG")`, :115–121).
	ScriptEngine.registerScriptingRef(
		new WindowScriptingRef({ frame: { x: 0, y: 0, w: 800, h: 600 } }, 0, "GUICG"),
	);
	const vars = new Map();
	const svc = {
		gameType,
		setVar: (name, value) => vars.set(name, value),
		gameData: {
			loadTable: (name) => {
				const ref = String(name).toUpperCase();
				// SPLWIZKN: a new level-1 mage learns one spell (row 1 = level)
				if (ref === "SPLWIZKN") return table({ 1: { 1: 1 }, 2: { 1: 2 } });
				// Chargen opens at the actor level with diff = level (GUICG7.js:52), so row 1 must
				// grant the level-1 slot the picker gates on.
				if (ref === "MXSPLWIZ") return table({ 1: { 1: 1 }, 2: { 1: 3 } });
				if (ref === "SPELLS") return table({ MAGE: { 1: 3 } });
				return null;
			},
			getSpell: (ref) => spellData[String(ref).toUpperCase()] ?? null,
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
		},
		getString: (ref) => STR[ref] ?? `#${ref}`,
		getTokenDictionary: () => new Map(),
		loadWindow: () => win,
		setNextScript: (name) => (log.nextScript = name),
	};
	const pc = new Actor({ gameData: svc.gameData });
	for (const ref of known)
		pc.spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_WIZARD));
	const learned = [];
	// LearnSpell really learns: the book gains the spell, so the memorisation pass can find
	// it again through HasSpell (:412).
	pc.learnSpell = (ref) => {
		learned.push(String(ref).toUpperCase());
		pc.spellbook.addKnownSpell(new CREKnownSpell(ref, 0, IE_SPELL_TYPE_WIZARD));
		return 0; // LSR_OK
	};
	pc.spellbook.memorizeSpell = (spell, trigger) => {
		log.memorized.push([spell?.Name ?? spell?.SpellResRef ?? "?", trigger]);
		return true;
	};
	return { svc, win, get, log, pc, learned, vars, kit };
}

test("r1670: BG1 chargen learns the pick, then enters the memorisation pass (:246–305)", () => {
	const { svc, get, log, learned, pc } = scene({ gameType: "bg1" });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 1, 1, 0x4000, svc, {
		chargen: true,
		recommend: false,
	});
	assert.ok(win, "the picker opened");
	assert.equal(get(0x1000001b).text, "1", "one learn pick (SPLWIZKN row 1)");

	// Pick SPWI101: chargen buttons start at control 2.
	get(2).handler();
	assert.equal(get(0x1000001b).text, "0", "the learn pick is spent");
	get(0).handler(); // Done
	assert.deepEqual(learned, ["SPWI101"], "the pick is learned before any memorisation");

	// The memorisation pass: points = 1 + BonusPoints[0], level-1 list refreshed (:288–305).
	assert.equal(log.closed, false, "the window stays open for the memorisation pass");
	assert.equal(get(0x1000001b).text, "1", "one memorisation pick for a generalist");
	assert.equal(get(0x10000000).text, "Memorise spells", "the title switches (:336–338)");
	// ShowKnownSpells lists the whole level-1 list again (:331–336) but only the spells the
	// learn pass put in `SpellBook` are enabled — SPWI101 here, not SPWI102/103 (:343–349).
	assert.equal(typeof get(2).handler, "function", "the learned spell stays pickable");
	assert.equal(get(3).handler, null, "a never-learned spell is unpressable (:343–349)");
	assert.equal(get(4).handler, null, "and so is the next one");

	// The point goes to the learned spell; upstream's "unknown spell memorises nothing"
	// branch (:253–256) is unreachable now that such a button cannot be pressed.
	get(2).handler();
	assert.equal(get(0x1000001b).text, "0", "the memorisation point is spent");
	get(0).handler();
	assert.equal(log.memorized.length, 1, "the learned spell memorises");
	assert.equal(log.closed, true);

	// A second run picks the spell that WAS learned and memorises it.
	const again = scene({ gameType: "bg1" });
	const second = openSpellsWindow(again.pc, "MXSPLWIZ", 1, 1, 0x4000, again.svc, {
		chargen: true,
		recommend: false,
	});
	assert.ok(second);
	again.get(2).handler(); // learn SPWI101
	again.get(0).handler();
	again.get(2).handler(); // memorise SPWI101
	const lines = captureLogs(() => again.get(0).handler());
	assert.equal(again.log.memorized.length, 1, "the learned spell memorises");
	// :87–89 — bg1 does NOT set a next script: it closes the picker and calls its own
	// CharGenCommon.next(), which the port has not ported, so the gap is logged (rule 12).
	assert.equal(again.log.closed, true);
	assert.equal(again.log.nextScript, undefined);
	assert.ok(
		lines.some((l) => l.message.includes("CharGenCommon.next is not ported")),
		`got ${JSON.stringify(lines)}`,
	);
});

test("r1670: BG2:EE chargen closes after the learn pass — no memorisation (:288)", () => {
	const { svc, get, log, learned, pc } = scene({ gameType: "bg2ee" });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 1, 1, 0x4000, svc, {
		chargen: true,
		recommend: false,
	});
	assert.ok(win);
	get(2).handler();
	get(0).handler();
	assert.deepEqual(learned, ["SPWI101"]);
	assert.equal(log.memorized.length, 0, "BG2:EE has no chargen memorisation pass");
	assert.equal(log.closed, true);
	assert.equal(log.nextScript, "GUICG6");
});

test("r1670: a specialist's memorisation budget is 1 + BonusPoints[0] (:292–300)", () => {
	// kit 0x8000 (a specialist, not GENERALIST_KIT) earns the extra pick per level (:181–185),
	// and the memorisation allotment reads that same bonus.
	const { svc, get, pc } = scene({ gameType: "bg1" });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 1, 1, 0x8000, svc, {
		chargen: true,
		recommend: false,
	});
	assert.ok(win);
	// The learn page already granted the bonus pick (:181–185), so spending it takes two.
	assert.equal(get(0x1000001b).text, "2");
	get(2).handler();
	get(3).handler();
	get(0).handler();
	assert.equal(get(0x1000001b).text, "2", "1 + one specialist bonus");
});

test("r1670: the memorisation pass is not entered while a learn pick is outstanding", () => {
	const { svc, get, log, learned, pc } = scene({ gameType: "bg1" });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 1, 1, 0x4000, svc, {
		chargen: true,
		recommend: false,
	});
	assert.ok(win);
	get(0).handler(); // Done with the pick unspent
	assert.equal(learned.length, 0, "nothing learned yet");
	assert.equal(log.memorized.length, 0, "and no memorisation either");
	assert.equal(log.closed, false);
});
