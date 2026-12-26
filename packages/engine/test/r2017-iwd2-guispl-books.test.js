// SPDX-License-Identifier: GPL-2.0-or-later
// r2017 — IWD2's spellbook book model (iwd2/GUISPL.py slice 1) and the level-scoped known-spell
// listing it needs (Spellbook.py:105–119).
//
//   * BookNames (`GUISPL.py:18`) is the eight-entry strref tuple, in book-type order.
//   * GetActiveSpellBooks (`:73–74`) probes `GetMemorizableSpellsCount(pc, type, 0)` — spell type
//     and *level 0*, bonus left at its default; the test pins that argument order, because reading
//     it as (type, level = type) or dropping the bonus flag would silently change the book list.
//   * GetMemorizedSpellsCount (`:243–253`) counts stacks, and a depleted entry still counts as one.
//   * UpdateSpellBooksRow (`:111–126`) fills the four radios backwards and selects `SelectedBook`.
//   * GetKnownSpellsLevel (`Spellbook.py:105–119`) deduplicates one level by resref and tags the
//     spell with its book type.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import {
	BOOK_NAMES,
	BOOK_TYPE_COUNT,
	getActiveSpellBooks,
	getBookType,
	getMemorizedSpellsCount,
	knownSpellList,
	memorizedSpellList,
	updateSpellBooksRow,
} from "../src/GUIScripts/iwd2/GUISPL.js";
import { getKnownSpellsLevel } from "../src/GUIScripts/Spellbook.js";

/* --------------------------------------------------------------------- logging --- */

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "iwd2/GUISPL" || msg.owner === "Spellbook") {
			lines.push([msg.owner, msg.level, msg.message]);
		}
	},
	flush() {},
});
toggleLogging(true);
const taken = () => lines.splice(0, lines.length);

/* --------------------------------------------------------------------- helpers --- */

function fakeControl(id) {
	return {
		controlId: id,
		text: "",
		state: null,
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
	};
}

function fakeWindow(ids) {
	const map = new Map(ids.map((id) => [id, fakeControl(id)]));
	return { map, getControl: (id) => map.get(id) ?? null };
}

/** A pc whose spellbook answers memorisable counts per (type, level, bonus). */
function fakePC(counts = {}, { known = {}, spells = null } = {}) {
	return {
		spellbook: {
			getMemorizableSpellsCount(type, level, bonus) {
				const key = `${type}|${level}|${bonus ? 1 : 0}`;
				return counts[key] ?? 0;
			},
			getKnownSpellsCount: (type, level) => known[`${type}|${level}`]?.length ?? 0,
			getKnownSpell: (type, level, i) => known[`${type}|${level}`]?.[i] ?? null,
			getMemorizedSpellsCount: () => 0,
			getMemorizedSpell: () => null,
		},
	};
}

/* --------------------------------------------------------------------- the model --- */

test("BookNames is the eight-entry strref tuple, in book-type order (:18)", () => {
	assert.deepEqual([...BOOK_NAMES], [1083, 1079, 1080, 1078, 1077, 32, 1081, 39722]);
	assert.equal(BOOK_TYPE_COUNT, 8);
	assert.ok(Object.isFrozen(BOOK_NAMES), "the table is a constant, not window state");
});

test("GetActiveSpellBooks probes (type, level 0, bonus default) and keeps the non-zero types (:73–74)", () => {
	const calls = [];
	const pc = fakePC({ "1|0|1": 3, "3|0|1": 1, "7|0|1": 2 });
	const counting = {
		spellbook: {
			...pc.spellbook,
			getMemorizableSpellsCount(type, level, bonus) {
				calls.push([type, level, bonus]);
				return pc.spellbook.getMemorizableSpellsCount(type, level, bonus);
			},
		},
	};
	const svc = { gs: {} };
	assert.deepEqual(getActiveSpellBooks(svc, counting), [1, 3, 7]);
	assert.deepEqual(
		calls,
		Array.from({ length: 8 }, (_, type) => [type, 0, true]),
		"type i, level 0, bonus = true (GetMemorizableSpellsCount's default)",
	);
});

test("GetActiveSpellBooks names a missing PC instead of throwing (rule 12)", () => {
	taken();
	assert.deepEqual(getActiveSpellBooks({ gs: {} }, null), []);
	const error = taken().find(([, level]) => level === LogLevel.ERROR);
	assert.ok(error, "the refusal is logged at ERROR");
	assert.match(error[2], /no PC is selected/);
});

test("GetBookType maps SelectedBook onto the active books (:79–82)", () => {
	const svc = (selected) => ({ gs: {}, getVar: () => selected });
	const pc = fakePC({ "1|0|1": 3, "3|0|1": 1, "7|0|1": 2 });
	assert.equal(getBookType(svc(1), pc), 3, "the second active book, not book type 2");
	assert.equal(getBookType(svc(0), pc), 1);

	// Out of range: upstream raises IndexError; the port names it and answers null.
	taken();
	assert.equal(getBookType(svc(9), pc), null);
	const warning = taken().find(([, level]) => level === LogLevel.WARNING);
	assert.ok(warning);
	assert.match(warning[2], /SelectedBook 9 is not one of the 3 active books/);
});

test("GetMemorizedSpellsCount counts stacks, with a depleted spell still counting once (:243–253)", () => {
	const memorized = [
		{ MemoCount: 0, KnownCount: 3 }, // fully depleted: one spell
		{ MemoCount: 2, KnownCount: 2 }, // two copies left
		{ MemoCount: 1, KnownCount: 4 }, // one of four left
	];
	assert.equal(getMemorizedSpellsCount(memorized), 1 + 2 + 1, "MemoCount, floored at 1");
	assert.equal(getMemorizedSpellsCount(memorized, true), 3 + 2 + 4, "KnownCount when total");
	assert.equal(getMemorizedSpellsCount([]), 0);
	assert.equal(getMemorizedSpellsCount(null), 0);
});

/* --------------------------------------------------------------------- the radios --- */

test("UpdateSpellBooksRow enables the active books and selects SelectedBook (:111–126)", () => {
	const window = fakeWindow([88, 89, 90, 91]);
	const svc = {
		gs: {},
		getString: (ref) => `str${ref}`,
		getVar: () => 1,
		setVar() {},
	};
	updateSpellBooksRow(svc, window, [0, 2]);

	assert.equal(window.map.get(88).text, "str1083", "book type 0 → BookNames[0]");
	assert.equal(window.map.get(88).state, ButtonState.ENABLED);
	assert.equal(window.map.get(89).text, "str1080", "book type 2 → BookNames[2]");
	assert.equal(
		window.map.get(89).state,
		ButtonState.SELECTED,
		"SelectedBook 1 picks the second radio",
	);
	assert.equal(window.map.get(90).state, ButtonState.DISABLED, ":121 disabled past the end");
	assert.equal(window.map.get(90).text, "");
	assert.equal(window.map.get(91).text, "");
});

test("UpdateSpellBooksRow clears SelectedBook when the actor has no book (:124)", () => {
	const window = fakeWindow([88, 89, 90, 91]);
	const vars = new Map([["SelectedBook", 2]]);
	const svc = {
		gs: {},
		getString: (ref) => `str${ref}`,
		getVar: (name) => vars.get(name),
		setVar: (name, value) => (value === null ? vars.delete(name) : vars.set(name, value)),
	};
	updateSpellBooksRow(svc, window, []);
	assert.equal(vars.has("SelectedBook"), false, 'SetVar("SelectedBook", None)');
	assert.equal(window.map.get(88).state, ButtonState.DISABLED);
});

test("UpdateSpellBooksRow names a missing radio and keeps painting (rule 12)", () => {
	const window = fakeWindow([88, 90, 91]); // 89 is absent from the pack
	const svc = { gs: {}, getString: (ref) => `str${ref}`, getVar: () => 0, setVar() {} };
	taken();
	updateSpellBooksRow(svc, window, [0, 1]);
	const warning = taken().find(([, level]) => level === LogLevel.WARNING);
	assert.ok(warning);
	assert.match(warning[2], /control 89 is missing/);
	assert.equal(window.map.get(88).state, ButtonState.SELECTED, "the rest still paints");
	assert.equal(window.map.get(90).state, ButtonState.DISABLED);
});

/* ------------------------------------------------------------- the spell listings --- */

test("GetKnownSpellsLevel deduplicates one level and tags the book type (Spellbook.py:105–119)", () => {
	const known = {
		"4|3": [
			{ SpellResRef: "SPWI304" },
			{ SpellResRef: "SPWI304" }, // a second copy of the same spell
			{ SpellResRef: "SPWI305" },
			// `Spell0["SpellResRef"] in spellResRefs` is an exact string compare upstream, so a
			// case variant is a *different* entry there and here; the CRE stores canonical case.
			{ SpellResRef: "spwi305" },
		],
	};
	const pc = fakePC({}, { known });
	const svc = {
		getSpell: (ref) =>
			ref.toUpperCase() === "SPWI305"
				? { SpellName: "Fireball", SpellLevel: 3 }
				: { SpellName: "Haste", SpellLevel: 3 },
	};
	const list = getKnownSpellsLevel(pc, 4, 3, svc);
	assert.deepEqual(
		list.map((spell) => [spell.SpellResRef, spell.BookType, spell.SpellName]),
		[
			["SPWI304", 4, "Haste"],
			["SPWI305", 4, "Fireball"],
			["spwi305", 4, "Fireball"],
		],
		"slot order, exact-resref dedup, with the book type attached",
	);
});

test("GetKnownSpellsLevel skips a spell the game data cannot resolve (rule 12)", () => {
	const pc = fakePC(
		{},
		{ known: { "1|2": [{ SpellResRef: "SPWI201" }, { SpellResRef: "SPWI202" }] } },
	);
	taken();
	const list = getKnownSpellsLevel(pc, 1, 2, {
		getSpell: (ref) => (ref === "SPWI202" ? { SpellName: "Web" } : null),
	});
	assert.deepEqual(
		list.map((spell) => spell.SpellResRef),
		["SPWI202"],
	);
	const warning = taken().find(([, level]) => level === LogLevel.WARNING);
	assert.match(warning[2], /SPWI201 is unavailable/);
});

test("The list wrappers read the window's two columns from the shared spellbook law", () => {
	const pc = fakePC({}, { known: { "1|1": [{ SpellResRef: "SPPR101" }] } });
	const svc = {
		getSpell: () => ({ SpellName: "Bless" }),
		gameData: { getSpell: () => ({ SpellName: "Bless" }) },
	};
	assert.deepEqual(
		knownSpellList(svc, pc, 1, 1).map((spell) => spell.SpellResRef),
		["SPPR101"],
	);
	// The memorised column is empty for this pc: the wrapper still answers an array.
	assert.deepEqual(memorizedSpellList(svc, pc, 1, 1), []);
});
