// SPDX-License-Identifier: GPL-2.0-or-later
// r2122 pins: FM-1 — the action bar reads the one `GetUsableMemorizedSpells`, and the
// spell it casts is the one `SpellPressed` decodes.
//
// The action bar used to carry a private copy that diverged three ways (found-issues
// FM-1): `NonHostile` was hard-wired to 0 instead of
// `!(Flags & SF_HOSTILE) && !ContainsDamageOpcode()` (GUIScript.cpp:8397); the index was
// the raw `spellinfo` position instead of the `+ 1000 * (1 << BookType)` encoding
// `SpellPressed` decodes (Spellbook.py:313, ActionsWindow.py:1142–1144); and its lookup
// matched `(type, level, resref)` against the vector while `GetSpelldataIndex` uses
// `FindSpellInfo`'s per-type offset (Spellbook.cpp:979–998). With a gap in the vector
// the three agree by accident only while every row sits at its level's first slot.
//
// This test builds exactly that gap: a priest row between two mage rows, so the raw
// position (2) and the per-type index (1) differ, and asserts the encoded value decodes
// back to the per-type index.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SPL_FLAGS } from "@gemrb-js/formats/core/Spell.js";
import { Spellbook } from "../src/core/Spellbook.js";
import { getUsableMemorizedSpells } from "../src/GUIScripts/Spellbook.js";

/**
 * A real spellbook whose `spellinfo` vector has a priest row sitting between two mage
 * rows — the shape that separates a per-type index from a raw one.
 */
function gappedBook() {
	const book = new Spellbook();
	// FindSpellInfo only generates the vector when it is empty, so a hand-built one is the
	// whole model here (Spellbook.cpp:981).
	book.spellinfo = [
		{ type: 0, level: 1, spellName: "SPWI101" },
		{ type: 1, level: 1, spellName: "SPPR101" },
		{ type: 0, level: 3, spellName: "SPWI303" },
	];
	book.spells[0] = [
		{ level: 1, knownSpells: [], memorizedSpells: [{ SpellResRef: "SPWI101", Flags: 1 }] },
	];
	book.spells[0][3] = {
		level: 3,
		knownSpells: [],
		memorizedSpells: [{ SpellResRef: "SPWI303", Flags: 1 }],
	};
	return book;
}

/** A `gs` whose SPL cache answers one spell per resref. */
function gameScript(spells) {
	return { gameData: { getSpell: (ref) => spells[ref.toLowerCase()] ?? null } };
}

const SPELLS = {
	spwi101: {
		SpellLevel: 1,
		SpellType: 1,
		SpellName: 2001,
		Flags: 0,
		containsDamageOpcode: () => false,
	},
	spwi303: {
		SpellLevel: 3,
		SpellType: 1,
		SpellName: 2003,
		Flags: 0,
		containsDamageOpcode: () => false,
	},
};

test("a gapped spellinfo vector yields the per-type index, encoded the way SpellPressed decodes", () => {
	const book = gappedBook();
	const actor = { spellbook: book };
	const list = getUsableMemorizedSpells(gameScript(SPELLS), actor, 0);
	assert.deepEqual(
		list.map((spell) => spell.SpellResRef),
		["spwi101", "spwi303"],
	);
	// SPWI303 is the third row of the vector but the second mage row (the priest row
	// increments FindSpellInfo's offset), so SpellIndex = 1 + 1000 * 1.
	assert.equal(list[1].SpellIndex, 1001);
	// The decode SpellPressed performs (ActionsWindow.py:1142–1144).
	assert.equal(Math.floor(list[1].SpellIndex / 1000), 1, "type = 1 << 0, the mage bit");
	assert.equal(list[1].SpellIndex % 1000, 1, "per-type index, not the raw vector slot 2");
	// The raw position would have been wrong, which is what the old lookup produced.
	assert.notEqual(list[1].SpellIndex % 1000, 2);
	assert.equal(list[0].SpellIndex, 1000);
});

test("NonHostile is the oracle's two-part test, not a constant", () => {
	const book = gappedBook();
	const actor = { spellbook: book };
	const hostile = {
		...SPELLS,
		spwi101: { ...SPELLS.spwi101, Flags: SPL_FLAGS.HOSTILE },
	};
	assert.equal(getUsableMemorizedSpells(gameScript(hostile), actor, 0)[0].NonHostile, 0);
	const damaging = {
		...SPELLS,
		spwi101: { ...SPELLS.spwi101, containsDamageOpcode: () => true },
	};
	assert.equal(getUsableMemorizedSpells(gameScript(damaging), actor, 0)[0].NonHostile, 0);
	assert.equal(getUsableMemorizedSpells(gameScript(SPELLS), actor, 0)[0].NonHostile, 1);
});

test("the action bar keeps no second spell-list law", () => {
	const source = ["ActionsWindow", "actions/spells"]
		.map((name) => readFileSync(new URL(`../src/GUIScripts/${name}.js`, import.meta.url), "utf8"))
		.join("\n");
	assert.doesNotMatch(
		source,
		/function getUsableMemorizedSpells\(/u,
		"the private copy is gone — the canonical list is the single home",
	);
	assert.doesNotMatch(
		source,
		/function spellDataIndex\(/u,
		"and so is its (type, level, resref) scan",
	);
	assert.match(
		source,
		/import \{[^}]*getUsableMemorizedSpells[^}]*\} from "(?:\.\.?\/)+(?:core\/)?Spellbook\.js";/u,
		"the canonical list is imported (possibly merged with the module's other imports)",
	);
	assert.match(source, /getUsableMemorizedSpells\(gs, pc, t\)\.map\(toActionBarSpell\)/u);
	// The painter hands `spellPressed` the encoded value, never a bare raw index.
	assert.match(source, /spellPressed\(pc, spell\.encoded\)/u);
	assert.doesNotMatch(source, /spellPressed\(pc, spell\.type,/u);
});
