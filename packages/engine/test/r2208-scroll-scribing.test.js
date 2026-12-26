// SPDX-License-Identifier: GPL-2.0-or-later
// r2208 — scroll scribing asks the intmod table, not `Actor::GetAbilityBonus`
// (R20-MAGIC-01, audit: docs/engine/archive/audits/audit-review-2026-12-08/02-magic.md).
//
// Spellbook.py:722/:729 call `GemRB.GetAbilityBonus (IE_INT, column, dumbness)`, the GUIScript
// binding (GUIScript.cpp:10373–10415 → Interface::GetIntelligenceBonus → `intmod[column*(MaximumAbility+1)
// + value]`). The port called `pc.getAbilityBonus(IE_INT, column, intelligence)` instead — that is
// `Actor::GetAbilityBonus` (Actor.cpp:10382–10390), the AD&D `stat/2 - 5` modifier, which ignores the
// third argument. It answered -5 (column 1) and -4 (column 2) for every intelligence, so
// `known >= -4` was always true and every scroll reported "spellbook full" at every difficulty:
// a BG2 mage could not scribe at all.
//
// Real intmod rows (GameData.getIntelligenceBonus on BG2:EE): INT 18 → column 1 = 11, column 2 = 18;
// INT 16 → 10/16; INT 9 → 5/9.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { LSR_FULL, LSR_KNOWN, LSR_LEVEL } from "../src/core/Spellbook.js";
import { cannotLearnSlotSpell } from "../src/GUIScripts/Spellbook.js";

/** The intmod columns for a given INT, as Interface::GetIntelligenceBonus reads them. */
const INTMOD = {
	9: { 1: 5, 2: 9 },
	16: { 1: 10, 2: 16 },
	18: { 1: 11, 2: 18 },
};

/**
 * A mage whose `getAbilityBonus` is the Actor law the bug used, and a facade that carries both the
 * binding (GetAbilityBonus) and the table (gameData.getIntelligenceBonus).
 */
function makeMage({ int = 18, known = 0 } = {}) {
	const pc = {
		getStat: (stat) => (stat === IE.IE_INT ? int : 0),
		spellbook: { getKnownSpellsCount: () => known, getKnownSpell: () => null },
		// Actor::GetAbilityBonus — must never be consulted by the spellbook law.
		getAbilityBonus: () => {
			throw new Error(
				"cannotLearnSlotSpell must not read Actor::GetAbilityBonus (Actor.cpp:10382)",
			);
		},
	};
	const svc = {
		gs: { getVar: () => 0 },
		getSpell: () => ({ SpellLevel: 2 }),
		GetAbilityBonus: (stat, column, value) => {
			assert.equal(stat, IE.IE_INT);
			return INTMOD[value][column];
		},
		gameData: {
			getIntelligenceBonus: (column, value) => INTMOD[value][column],
		},
	};
	return { pc, svc };
}

test("a level-2 scroll is learnable with an empty book at INT 18", () => {
	const { pc, svc } = makeMage({ int: 18, known: 0 });
	assert.equal(cannotLearnSlotSpell(svc, pc, "SPWI212"), 0);
});

test("the book is full only at the intmod limit for that level", () => {
	const atLimit = makeMage({ int: 18, known: 18 }); // column 2, INT 18 → 18
	assert.equal(cannotLearnSlotSpell(atLimit.svc, atLimit.pc, "SPWI212"), LSR_FULL);
	const belowLimit = makeMage({ int: 18, known: 17 });
	assert.equal(cannotLearnSlotSpell(belowLimit.svc, belowLimit.pc, "SPWI212"), 0);
});

test("a low intelligence fills up sooner (INT 9 → 9 known level-2 slots)", () => {
	const { pc, svc } = makeMage({ int: 9, known: 9 });
	assert.equal(cannotLearnSlotSpell(svc, pc, "SPWI212"), LSR_FULL);
	const room = makeMage({ int: 9, known: 8 });
	assert.equal(cannotLearnSlotSpell(room.svc, room.pc, "SPWI212"), 0);
});

test("core+ difficulty checks the level against column 1 (INT 18 → can cast level 11)", () => {
	const hard = (int) => {
		const { pc, svc } = makeMage({ int, known: 0 });
		svc.gs.getVar = (name) => (name === "Difficulty Level" ? 3 : 0);
		return cannotLearnSlotSpell(svc, pc, "SPWI212");
	};
	// INT 18 column 1 = 11 ≥ level 2, so the difficulty gate passes on to the full check (0).
	assert.equal(hard(18), 0);
	// A level-2 spell against column 1's floor: INT 3 → 0 (intmod column 1 row 3 is 0), 2 > 0 → LSR_LEVEL.
	const pc = {
		getStat: () => 3,
		spellbook: { getKnownSpellsCount: () => 0, getKnownSpell: () => null },
		getAbilityBonus: () => {
			throw new Error("must not read Actor::GetAbilityBonus");
		},
	};
	const svc = {
		gs: { getVar: () => 3 },
		getSpell: () => ({ SpellLevel: 2 }),
		GetAbilityBonus: (_stat, column) => (column === 1 ? 0 : 0),
	};
	assert.equal(cannotLearnSlotSpell(svc, pc, "SPWI212"), LSR_LEVEL);
});

test("a known spell short-circuits before any bonus lookup", () => {
	const pc = {
		getStat: () => 18,
		spellbook: { getKnownSpellsCount: () => 0, getKnownSpell: () => null },
		getAbilityBonus: () => {
			throw new Error("must not read Actor::GetAbilityBonus");
		},
	};
	const svc = {
		gs: { getVar: () => 0 },
		getSpell: () => ({ SpellLevel: 2 }),
		GetAbilityBonus: () => {
			throw new Error("a known spell must not consult the table");
		},
	};
	// Drive the module's own hasSpell() (getKnownSpellsCount/getKnownSpell) with a book that
	// already holds the scroll.
	pc.spellbook = {
		getKnownSpellsCount: (_type, level) => (level === 1 ? 1 : 0),
		getKnownSpell: (_type, level, i) =>
			level === 1 && i === 0 ? { SpellResRef: "SPWI212" } : null,
	};
	assert.equal(cannotLearnSlotSpell(svc, pc, "SPWI212"), LSR_KNOWN);
});
