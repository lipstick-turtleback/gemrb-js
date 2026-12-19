// SPDX-License-Identifier: GPL-2.0-or-later
// QSLOT50-4 (r2182): GemRB.SetupQuickSpell stores the book type through
// static_cast<ieByte> (GUIScript.cpp:10826). IWD2's `1 << IE_IWD2_SPELL_SONG` is 256,
// which upstream stores as 0; the port kept 256 in the quick-slot byte.
import assert from "node:assert/strict";
import test from "node:test";
import { setupQuickSpell } from "../src/plugins/GUIScript/GUIScript.js";

test("QSLOT50-4: SetupQuickSpell narrows the book type to a byte (GUIScript.cpp:10826)", () => {
	const actor = {
		PCStats: { QuickSpells: [], QuickSpellBookType: [] },
		spellbook: { getSpellInfo: () => ({ spellName: "SPIN101", Target: 1 }) },
	};
	assert.equal(setupQuickSpell({}, actor, 0, 0, 256), 1);
	assert.equal(actor.PCStats.QuickSpellBookType[0], 0);
	setupQuickSpell({}, actor, 1, 0, 2);
	assert.equal(actor.PCStats.QuickSpellBookType[1], 2);
});
