// r2222 — the two spell-slot laws: the page's display delta and the facade's grant agree.
//
// `GUIScripts/LevelUp.js getNewSpells` (LevelUp.py:603–665) computes the "you gain N slots" numbers the
// level-up page shows; `core/CharGen.js setupSpellSlots` (LevelUp.py:565–591) is what actually writes
// the actor's memorizable counts on the facade path. Both read the same MXSPL tables but by different
// addressing — the page by row/column *labels* (`str(Level)`, `str(j+1)`), the core's wizard branch
// by *indices* (`level-1`, `i`) — which is exactly the shape that drifts. (r2298 MECH-1: it did
// drift. MXSPLBRD has no row "1", so the core now reads by label too; see r2298-bard-spell-slots.)
//
// Measured on retail BG2:EE: mage 9→10 and cleric 7→8 both answer the same delta on the page as the
// actor's `SlotCount` gains from `setupSpellSlots`. The **specialist mage** is the one place the two
// upstream functions differ on purpose: `GetNewSpells` adds +1 to every non-zero level (`:632–645`), so
// it cancels in the delta it displays, and `SaveNewSpells` commits that +1 — while the slot-commit block
// at `LevelUp.py:565–591`, which `setupSpellSlots` ports, writes the plain table value. Our two copies
// mirror that asymmetry; this pin records it so a later round changes it deliberately, not by accident.
//
// Spell types are `IE_SPELL_TYPE_PRIEST = 0` and `IE_SPELL_TYPE_WIZARD = 1` (Spellbook.js:44–45) — the
// first version of the probe read type 2 and "found" that a cleric gained nothing.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("the page's slot delta is what the facade grants", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const { initActorTables, setupSpellSlots } = await import("../src/core/CharGen.js");
	const { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } = await import("../src/core/Spellbook.js");
	const { getNewSpells } = await import("../src/GUIScripts/LevelUp.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	const tables = initActorTables(eng.gameData);

	assert.equal(IE_SPELL_TYPE_PRIEST, 0, "priest spells are book type 0");
	assert.equal(IE_SPELL_TYPE_WIZARD, 1, "wizard spells are book type 1");

	const slots = (pc, type, levels) => {
		let sum = 0;
		for (let l = 0; l < levels; l++) sum += pc.spellbook.getMemorizableSpellsCount(type, l, false);
		return sum;
	};
	const count = (pc) => slots(pc, IE_SPELL_TYPE_WIZARD, 9) + slots(pc, IE_SPELL_TYPE_PRIEST, 7);

	// conjurer = kitlist SPECIALIST column (7) is 1 — measured, the same test upstream makes
	const kitList = eng.gameData.loadTable("kitlist");
	const conjurer = kitList?.findTableValue?.("ROWNAME", "CONJURER") ?? -1;
	assert.ok(conjurer > 0, "CONJURER is a kitlist row");

	const cases = [
		{ label: "mage 9→10", classId: 1, name: "MAGE", level: 9, kit: 0 },
		{ label: "cleric 7→8", classId: 3, name: "CLERIC", level: 7, kit: 0 },
		{ label: "conjurer 9→10", classId: 1, name: "MAGE", level: 9, kit: conjurer },
	];
	for (const c of cases) {
		const pc = eng.createPartyMember({ classId: c.classId, level: c.level, name: "S" });
		if (c.kit) {
			pc.setBase(IE.IE_KIT, 0x4000 | c.kit);
			pc.Modified[IE.IE_KIT] = 0x4000 | c.kit;
		}
		const shown = getNewSpells(pc, [{ name: c.name, level: c.level, newLevel: c.level + 1 }], {
			gameData: eng.gameData,
		});
		const before = count(pc);
		setupSpellSlots(pc, eng.gameData, tables, [{ name: c.name, level: c.level + 1, diff: 1 }]);
		const granted = count(pc) - before;
		const pageDelta = shown.deltaW + shown.deltaD;
		assert.ok(pageDelta >= 0 && granted >= 0, `${c.label}: neither law lowers a count`);
		// the specialist's +1 sits on both the new and the old level inside getNewSpells, so the
		// *display* delta cancels it and equals the table delta the facade writes
		assert.equal(
			granted,
			pageDelta,
			`${c.label}: the page's delta (${pageDelta}) is what the facade granted (${granted})`,
		);
		assert.ok(granted > 0, `${c.label}: one level grants at least one slot`);
	}
});
