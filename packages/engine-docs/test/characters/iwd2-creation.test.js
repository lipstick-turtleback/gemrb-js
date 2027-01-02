// SPDX-License-Identifier: GPL-2.0-or-later
// characters/iwd2-creation.md: who prepares spells on a page of their own, how often a cleric turns the undead, and that
// each step has a page. The walk through all of them is in tests/integration/iwd2-play.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { learnExtraFeats } from "@gemrb-js/engine/GUIScripts/iwd2/IDLUCommon.js";
import { needsOnlyMemoStep } from "@gemrb-js/engine/GUIScripts/LUSpellSelection.js";
import { resolveGuiScriptModule } from "@gemrb-js/engine/plugins/GUIScript/ScriptModules.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";

const BARD = 0;
const CLERIC = 1;
const DRUID = 2;
const PALADIN = 3;
const WIZARD = 6;

test("clerics and druids only prepare, and only while they are made", () => {
	const svc = { gameType: "iwd2" };
	assert.equal(needsOnlyMemoStep(svc, CLERIC, true), true);
	assert.equal(needsOnlyMemoStep(svc, DRUID, true), true);
	for (const book of [BARD, PALADIN, WIZARD])
		assert.equal(needsOnlyMemoStep(svc, book, true), false, `book ${book}`);
	assert.equal(needsOnlyMemoStep(svc, CLERIC, false), false, "a new level has no such page");
	assert.equal(needsOnlyMemoStep({ gameType: "bg2" }, CLERIC, true), false);
});

/** The uses of turning undead after the class table has given `have` of them. */
function turns({ charisma, feat = 0, have = 3 }) {
	const stats = { [IE.IE_TURNUNDEADLEVEL]: 1, [IE.IE_CHR]: charisma };
	stats[IE.IE_FEAT_EXTRA_TURNING] = feat;
	let uses = have;
	const known = { SpellResRef: "SPIN970" };
	const actor = {
		getStat: (stat) => stats[stat] ?? 0,
		learnSpell: () => {
			uses++;
			return 0;
		},
		spellbook: {
			getKnownSpellsCount: () => (uses > 0 ? 1 : 0),
			getKnownSpell: () => known,
			memorizeSpell: () => {
				uses++;
				return true;
			},
		},
	};
	learnExtraFeats(
		{
			gameType: "iwd2",
			game: { findPC: () => actor },
			GetPlayerStat: (_pc, stat) => stats[stat] ?? 0,
			CountSpells: (_pc, ref) => (ref === "SPIN970" ? uses : 0),
			RemoveSpell: (_pc, ref) => {
				if (ref === "SPIN970") uses = 0;
			},
			HasFeat: () => 0,
		},
		1,
	);
	return uses;
}

test("turning undead: three and the modifier of Charisma, never less than one (TURNCOUNT-1)", () => {
	assert.equal(turns({ charisma: 10 }), 3);
	assert.equal(turns({ charisma: 18 }), 7);
	assert.equal(turns({ charisma: 8 }), 2, "the class table had given three");
	assert.equal(turns({ charisma: 8, have: 5 }), 2);
	assert.equal(turns({ charisma: 2 }), 1);
	assert.equal(turns({ charisma: 10, feat: 4 }), 7, "Extra Turning");
});

test("each step has its page", () => {
	const pages = ["Gender", "Race", "SubRaces", "Class", "Alignment", "Abilities", "Enemy"];
	pages.push("Skills", "Feats", "Spells", "Appearance", "CSound", "Name", "CharGen9");
	for (const page of pages)
		assert.equal(typeof resolveGuiScriptModule("iwd2", page)?.onLoad, "function", page);
});
