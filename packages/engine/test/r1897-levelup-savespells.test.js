// r1897 — `SaveNewSpells` (LevelUp.py:667–701), the Done press's spell commit: the wizard
// slots first (and only when that delta is positive), then the priest slots plus the
// re-learn pass — which runs only for levels the book can actually memorize, because bonus
// spells do not unlock a spell level (:684–687).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { saveNewSpells } from "../src/GUIScripts/LevelUp.js";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "LevelUp") lines.push([msg.level, msg.message]);
	},
	flush() {},
});
toggleLogging(true);
const taken = () => lines.splice(0, lines.length);

/** A spellbook that records slot writes and never already knows a spell. */
function fakeBook({ memorizable = {} } = {}) {
	const slots = {};
	const written = [];
	return {
		written,
		slots,
		setMemorizableSpellsCount(count, type, level) {
			written.push([count, type, level]);
			slots[`${type}:${level}`] = count;
		},
		getMemorizableSpellsCount: (type, level) =>
			slots[`${type}:${level}`] ?? memorizable[level] ?? 0,
		getKnownSpellsCount: () => 0,
		getKnownSpell: () => null,
	};
}

/**
 * `services` for the re-learn pass: `spells.2da` grants exactly one priest spell at level 1
 * (`SPPR101`), so every pass that runs learns exactly one ref — the count of `learnSpell`
 * calls therefore equals the number of (level × class flag) pairs that passed the gate.
 */
function harness({ book = fakeBook() } = {}) {
	const learned = [];
	const pc = {
		getStat: (stat) => (stat === IE.IE_ALIGNMENT ? 0 : 0),
		learnSpell: (ref, flags, type) => learned.push([ref, flags, type]),
		spellbook: book,
	};
	const services = {
		gameData: {
			loadTable: (name) => {
				if (name === "spells")
					return { queryFieldSigned: (row, col) => (row === "PRIEST" && col === "1" ? 1 : 0) };
				return null;
			},
		},
		getSpell: () => ({ PriestType: 0, ExclusionSchool: 0 }),
	};
	return { pc, services, learned, book };
}

const spells = (over = {}) => ({
	deltaW: 0,
	deltaD: 0,
	newW: new Array(9).fill(0),
	newD: new Array(7).fill(0),
	oldW: new Array(9).fill(0),
	oldD: new Array(7).fill(0),
	casterFlags: [],
	...over,
});

test("no new slots anywhere: nothing is written and the skip is logged (:675)", () => {
	const h = harness();
	taken();
	saveNewSpells(h.pc, spells(), h.services);
	assert.deepEqual(h.book.written, []);
	assert.deepEqual(h.learned, []);
	const line = taken().find(([, text]) => /no new spell slots to save/.test(text));
	assert.ok(line, "the early return is not silent (rule 12)");
	assert.equal(line[0], LogLevel.DEBUG);
});

test("new wizard slots are committed first, positive levels only (:669–672)", () => {
	const h = harness();
	saveNewSpells(h.pc, spells({ deltaW: 2, newW: [3, 0, 1] }), h.services);
	assert.deepEqual(h.book.written, [
		[3, IE_SPELL_TYPE_WIZARD, 0],
		[1, IE_SPELL_TYPE_WIZARD, 2],
	]);
	assert.deepEqual(h.learned, [], "a mage alone never triggers the priest re-learn");
});

test("a positive wizard delta with no divine delta stops before the priest half (:674)", () => {
	const h = harness();
	saveNewSpells(
		h.pc,
		spells({ deltaW: 1, newW: [2], deltaD: 0, casterFlags: [0x4000] }),
		h.services,
	);
	assert.deepEqual(h.book.written, [[2, IE_SPELL_TYPE_WIZARD, 0]]);
	assert.deepEqual(h.learned, [], "casterFlags alone do not open the priest half");
});

test("priest slots land, and the re-learn runs only for castable levels (:677–687)", () => {
	const h = harness();
	// Level 1 gains two slots; level 2 gains none (so its base count stays 0 and the gate
	// skips it even though a bonus spell could put a slot there).
	saveNewSpells(h.pc, spells({ deltaD: 2, newD: [2, 0], casterFlags: [0x4000] }), h.services);
	assert.deepEqual(h.book.written, [[2, IE_SPELL_TYPE_PRIEST, 0]]);
	assert.deepEqual(
		h.learned,
		[["SPPR101", 0, -1]],
		"one pass for level 1; level 2 is skipped because its base count is 0",
	);
});

test("every divine class flag gets its own re-learn pass, per level (:689–701)", () => {
	const h = harness();
	saveNewSpells(h.pc, spells({ deltaD: 3, newD: [2], casterFlags: [0x4000, 0x8000] }), h.services);
	assert.deepEqual(h.learned, [
		["SPPR101", 0, -1],
		["SPPR101", 0, -1],
	]);
	assert.equal(h.book.written.length, 1, "the slot is written once, not once per class");
});

test("an actor without a spellbook is reported, not fatal (rule 12)", () => {
	const h = harness({ book: null });
	const pc = { ...h.pc, spellbook: null };
	taken();
	saveNewSpells(pc, spells({ deltaW: 1, newW: [1] }), h.services);
	assert.deepEqual(h.learned, []);
	const warning = taken().find(([, text]) => /no spellbook on actor/.test(text));
	assert.ok(warning, "the missing spellbook is reported");
	assert.equal(warning[0], LogLevel.WARNING);
});

test("a null `spells` (no window state yet) is a no-op", () => {
	const h = harness();
	saveNewSpells(h.pc, null, h.services);
	assert.deepEqual(h.book.written, []);
	assert.deepEqual(taken(), [], "and it does not log: nothing was asked of it");
});
