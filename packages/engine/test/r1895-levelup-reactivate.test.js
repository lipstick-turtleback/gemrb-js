// r1895 — `ReactivateBaseClass` (LevelUp.py:515–602), the priest-spell half that the
// r1689 pins left uncovered: the 7-level slot loop indexes the priest table by **names**
// (`GetValue(str(Level[1]), str(i + 1), GTV_INT)`), and each level also re-learns what the
// base class could cast there — gated on two injected Spellbook seams whose absence must
// be logged, not swallowed (rule 12).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { reactivateBaseClass } from "../src/core/LevelUp.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "LevelUp") lines.push([msg.level, msg.message]);
	},
	flush() {},
});
// Logging.cpp:28–36 — no Logger exists until ToggleLogging creates one.
toggleLogging(true);
const taken = () => lines.splice(0, lines.length);

/** A 2DA stand-in: `cell(row, col)` answers both index and name lookups. */
function twoDa(rowCount, cell) {
	return {
		getRowCount: () => rowCount,
		getRowIndex: (name) => Number(name) - 1 || 0,
		getColumnIndex: (name) => Number(name) - 1,
		queryField: (row, col) => cell(row, col),
		queryFieldSigned: (row, col) => cell(row, col),
	};
}

/**
 * `actor`/`gameData` for the spell half of ReactivateBaseClass: no proficiencies to
 * restore, a THAC0/save table that never beats the actor, and a base class that casts.
 */
function harness({ cleric = "clrspell", druid = "*", mage = "*" } = {}) {
	const setSlots = [];
	const book = {
		getMemorizableSpellsCount: () => 0,
		setMemorizableSpellsCount: (count, type, level) => setSlots.push([count, type, level]),
	};
	const actor = {
		getStat: () => 0,
		getBase: () => 20,
		setBase: () => {},
		setBaseNoPCF: () => {},
		getName: () => "CHARNAME",
		spellbook: book,
		ToHit: { SetBase: () => {} },
	};
	// Priest tables are indexed by level NAME then spell-level NAME; 3/2/1 at levels 1–3.
	const priestSlots = twoDa(20, (row, col) => (Number(row) === 5 ? 4 - Number(col) : 0));
	const gameData = {
		loadTable: (name) => {
			if (name === "weapprof") return twoDa(0, () => 0);
			if (name === "thac0") return twoDa(20, () => 20);
			if (name === "classes")
				return { queryField: (_row, col) => (col === "SAVE" ? "savethrow" : "*") };
			if (name === "savethrow") return twoDa(20, () => 20);
			if (name === "clskills")
				return {
					queryField: (_row, col) =>
						col === "MAGESPELL" ? mage : col === "CLERICSPELL" ? cleric : druid,
				};
			if (name === "clrspell" || name === "druidspell") return priestSlots;
			return null;
		},
	};
	return { actor, gameData, setSlots };
}

test("the priest slot loop indexes the table by level NAME and sets only improvements", () => {
	const h = harness();
	const calls = [];
	const learned = [];
	const result = reactivateBaseClass(
		h.actor,
		h.gameData,
		null,
		{ name: "CLERIC", level: 5 },
		{
			isBG2OrEE: false,
			getPriestSpellTable: (ref) => {
				calls.push(["getPriestSpellTable", ref]);
				return ref;
			},
			getClassFlag: (ref) => {
				calls.push(["getClassFlag", ref]);
				return 0x10;
			},
			learnPriestSpells: (actor, level, mask) => learned.push([actor === h.actor, level, mask]),
		},
	);
	assert.deepEqual(result, { name: "CLERIC", level: 5 });
	// CLERICSPELL wins over DRUIDSPELL, and only 3 levels have slots (3/2/1).
	// The class flag is asked for once per spell level that has slots (the loop calls it).
	assert.deepEqual(calls, [
		["getPriestSpellTable", "clrspell"],
		["getClassFlag", "clrspell"],
		["getClassFlag", "clrspell"],
		["getClassFlag", "clrspell"],
	]);
	assert.deepEqual(
		h.setSlots.map(([count, type, level]) => [count, type, level]).slice(0, 3),
		[
			[3, IE_SPELL_TYPE_PRIEST, 0],
			[2, IE_SPELL_TYPE_PRIEST, 1],
			[1, IE_SPELL_TYPE_PRIEST, 2],
		],
		"the slot counts of levels 1–3",
	);
	assert.deepEqual(learned, [
		[true, 1, 0x10],
		[true, 2, 0x10],
		[true, 3, 0x10],
	]);
});

test("a druid base class uses DRUIDSPELL through GetPriestSpellTable (:580–584)", () => {
	const h = harness({ cleric: "*", druid: "druidspell" });
	const calls = [];
	reactivateBaseClass(
		h.actor,
		h.gameData,
		null,
		{ name: "RANGER", level: 5 },
		{
			getPriestSpellTable: (ref) => {
				calls.push(["getPriestSpellTable", ref]);
				return ref;
			},
			getClassFlag: (ref) => calls.push(["getClassFlag", ref]),
			learnPriestSpells: () => {},
		},
	);
	assert.deepEqual(calls, [
		["getPriestSpellTable", "druidspell"],
		["getClassFlag", "druidspell"],
		["getClassFlag", "druidspell"],
		["getClassFlag", "druidspell"],
	]);
});

test("without the re-learn seams the slots still come back and the gap is logged (rule 12)", () => {
	const h = harness();
	taken();
	reactivateBaseClass(
		h.actor,
		h.gameData,
		null,
		{ name: "CLERIC", level: 5 },
		{
			getPriestSpellTable: (ref) => ref,
		},
	);
	assert.ok(h.setSlots.length >= 3, "the slot counts are restored anyway");
	const logged = taken().find(([, text]) => /no LearnPriestSpells\/GetClassFlag seam/.test(text));
	assert.ok(logged, "the missing seams are reported");
	assert.equal(logged[0], LogLevel.ERROR);
});

test("a mage base class never asks for the priest seams (:569–579)", () => {
	const h = harness({ mage: "magespell" });
	const calls = [];
	const mageSlots = twoDa(20, (row, col) => (col === 0 ? 4 : 0));
	const gameData = {
		loadTable: (name) => (name === "magespell" ? mageSlots : h.gameData.loadTable(name)),
	};
	reactivateBaseClass(
		h.actor,
		gameData,
		null,
		{ name: "MAGE", level: 5 },
		{
			getPriestSpellTable: () => calls.push("priest"),
			getClassFlag: () => calls.push("flag"),
			learnPriestSpells: () => calls.push("learn"),
		},
	);
	assert.deepEqual(calls, [], "no priest seam is touched");
	assert.deepEqual(h.setSlots, [[4, IE_SPELL_TYPE_WIZARD, 0]], "level-1 mage slots, level 0");
});

test("the reactivation needs a class name (:340)", () => {
	assert.equal(reactivateBaseClass({}, {}, null, null, {}), null);
	assert.equal(reactivateBaseClass({}, {}, null, { name: "" }, {}), null);
});
