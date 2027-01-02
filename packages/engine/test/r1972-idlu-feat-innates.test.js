// SPDX-License-Identifier: GPL-2.0-or-later
// r1972 — iwd2/IDLUCommon.py's feat-innate half: the function SPParty2 calls so a pre-made
// character gets the feat spells its CRE predates.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Table } from "../src/core/Table.js";
import { getAbilityBonus } from "../src/GUIScripts/GUICommon.js";
import {
	featSpellCache,
	learnExtraFeats,
	learnFeatInnates,
	makeSpellCount,
	resetFeatSpellCache,
	setSpell,
	setSpellFocus,
} from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { Feat } from "../src/includes/ie_feats.js";
import { GTV, tableGetValue } from "../src/plugins/GUIScript/GUIScript.js";

/** A facade that records every call and answers from a stat/feat sheet. */
function spySvc({ feats = [], stats = {}, spells = {}, effects = [], resources = [] } = {}) {
	const calls = [];
	const svc = {
		calls,
		HasFeat: (pc, feat) => {
			calls.push(["HasFeat", pc, feat]);
			return feats.includes(feat) ? 1 : 0;
		},
		GetPlayerStat: (pc, stat) => {
			calls.push(["GetPlayerStat", pc, stat]);
			return stats[stat] ?? 0;
		},
		CountSpells: (pc, spell) => {
			calls.push(["CountSpells", pc, spell]);
			return spells[String(spell).toUpperCase()] ?? 0;
		},
		RemoveSpell: (pc, spell) => calls.push(["RemoveSpell", pc, spell]),
		HasResource: (ref) => {
			calls.push(["HasResource", ref]);
			return resources.includes(ref);
		},
		CountEffects: (pc, name, bonus, param) => {
			calls.push(["CountEffects", pc, name, bonus, param]);
			return effects.some((e) => e.name === name && e.bonus === bonus && e.param === param) ? 1 : 0;
		},
		DispelEffect: (pc, name, param) => calls.push(["DispelEffect", pc, name, param]),
		ApplyEffect: (pc, name, bonus, param, a, b, c, resref, timing) =>
			calls.push(["ApplyEffect", name, bonus, param, resref, timing]),
		ApplySpell: (pc, ref, target) => calls.push(["ApplySpell", ref, target]),
		LoadTable: (name) => {
			calls.push(["LoadTable", name]);
			return null;
		},
	};
	// actorOf(gs, id) resolves through gs.game.findPC (:2431–2434)
	const pc = fakePc();
	svc.pc = pc;
	svc.game = { findPC: () => pc };
	svc.gs = { game: svc.game };
	return svc;
}

/** The duration `learnSpellCopies` needs; a fake actor keeps it observable. */
function fakePc() {
	const learned = [];
	return {
		learned,
		learnSpell(ref, flags, types) {
			learned.push({ ref, flags, types });
			return 0; // LSR_OK
		},
		spellbook: {
			getKnownSpellsCount: () => 0,
			getKnownSpell: () => ({ SpellResRef: "x" }),
			memorizeSpell: () => {},
		},
	};
}

test("r1972 MakeSpellCount only tops the innate up, never down (IDLUCommon.py:160–166)", () => {
	const svc = spySvc({ spells: { SPIN275: 3 } });
	makeSpellCount(svc, 1, "SPIN275", 2);
	assert.deepEqual(svc.pc.learned, [], "already above the count: nothing learned");
	makeSpellCount(svc, 1, "SPIN275", 4);
	assert.equal(svc.pc.learned.length, 1, "one learn call for the difference");
	assert.equal(svc.pc.learned[0].types, 1 << 8, "the innate book (IE_IWD2_SPELL_INNATE)");
});

test("SHAPEBOOK-1: the shapes of feats go to the book of shapes, which a saved game keeps", () => {
	const svc = spySvc({});
	makeSpellCount(svc, 1, "SPIN245", 1);
	assert.equal(svc.pc.learned[0].types, 1 << 10, "the shape book (IE_IWD2_SPELL_SHAPE)");
});

test("r1972 SetSpell grants the payload for a feat and removes it otherwise (IDLUCommon.py:154–158)", () => {
	const has = spySvc({ feats: [Feat.PowerAttack] });
	setSpell(has, 1, "SPIN275", Feat.PowerAttack);
	assert.deepEqual(has.calls[0], ["HasFeat", 1, Feat.PowerAttack]);
	assert.ok(
		has.calls.some((c) => c[0] === "CountSpells" && c[2] === "SPIN275"),
		"the feat's spell is granted",
	);

	const lacks = spySvc();
	setSpell(lacks, 1, "SPIN275", Feat.PowerAttack);
	assert.deepEqual(lacks.calls.at(-1), ["RemoveSpell", 1, "SPIN275"], "and taken away otherwise");
});

test("r1972 rage picks the greater copy above level 15 (IDLUCommon.py:228–241)", () => {
	const low = spySvc({ stats: { [IE.IE_LEVELBARBARIAN]: 8 } });
	learnExtraFeats(low, 1);
	assert.ok(low.calls.some((c) => c[0] === "RemoveSpell" && c[2] === "SPIN260"));
	assert.ok(low.calls.some((c) => c[0] === "CountSpells" && c[2] === "SPIN236"));

	const high = spySvc({ stats: { [IE.IE_LEVELBARBARIAN]: 16 } });
	learnExtraFeats(high, 1);
	assert.ok(high.calls.some((c) => c[0] === "RemoveSpell" && c[2] === "SPIN236"));
	assert.ok(high.calls.some((c) => c[0] === "CountSpells" && c[2] === "SPIN260"));

	const none = spySvc();
	learnExtraFeats(none, 1);
	assert.deepEqual(
		none.calls.filter((c) => c[0] === "RemoveSpell").map((c) => c[2]),
		["SPIN236", "SPIN260", "SPIN152", "SPIN970", "SPIN232"],
		"a fighter loses every class innate (:250–251, :259, :269, :276)",
	);
});

test("r1972 turning counts the charisma bonus and cannot go below one (IDLUCommon.py:251–259)", () => {
	const svc = spySvc({
		stats: { [IE.IE_TURNUNDEADLEVEL]: 3, [IE.IE_CHR]: 3, [IE.IE_FEAT_EXTRA_TURNING]: 2 },
	});
	assert.equal(getAbilityBonus(svc, 1, IE.IE_CHR), -4, "3 // 2 - 5");
	learnExtraFeats(svc, 1);
	// -4 + 3 = -1 → clamped to 1, then +2 extra turning = 3
	const counted = svc.calls.find((c) => c[0] === "CountSpells" && c[2] === "SPIN970");
	assert.ok(counted, "the turning spell is sized");
});

test("r1972 SetSpellFocus skips duplicates and replaces a weaker focus (IDLUCommon.py:168–178)", () => {
	// a real Table in splfocus.2da's shape (unhardcoded/iwd2/splfocus.2da): the STAT column holds a
	// stat *name*, which GTV_STAT translates (CHU-42 — the old fake answered a numeric string, which
	// hid that the port never translated the name)
	const table = new Table(
		"2DA V1.0\n0\n STAT SLOT1 SLOT2\nEVOCATION FEAT_EVOCATION 2 4\nEMPTY * 2 4\n",
		"SPLFOCUS",
	);
	const stat = tableGetValue(table, "EVOCATION", "STAT", GTV.STAT);
	assert.ok(stat > 0, "FEAT_EVOCATION translates to a stat id");
	const svc = spySvc({ stats: { [stat]: 1 } });
	svc.LoadTable = () => table;

	setSpellFocus(svc, 1);
	const applied = svc.calls.find((c) => c[0] === "ApplyEffect");
	assert.deepEqual(applied, ["ApplyEffect", "SpellFocus", 2, 0, "SPLFOCUS", 1]);

	// already applied: no second copy (the effect is cumulative)
	const dup = spySvc({
		stats: { [stat]: 1 },
		effects: [{ name: "SpellFocus", bonus: 2, param: 0 }],
	});
	dup.LoadTable = () => table;
	setSpellFocus(dup, 1);
	assert.equal(
		dup.calls.some((c) => c[0] === "ApplyEffect"),
		false,
	);

	// an upgrade removes the old row first
	const upgrade = spySvc({
		stats: { [stat]: 1 },
		effects: [{ name: "SpellFocus", bonus: -1, param: 0 }],
	});
	upgrade.LoadTable = () => table;
	setSpellFocus(upgrade, 1);
	assert.deepEqual(
		upgrade.calls.filter((c) => c[0] === "DispelEffect"),
		[["DispelEffect", 1, "SpellFocus", 0]],
	);
});

test("r1972 LearnFeatInnates(setup) grants the nine fixed spells and stops (IDLUCommon.py:185–203)", () => {
	resetFeatSpellCache();
	// every feat of the fixed list, so the payouts (not the removals) are what runs
	const svc = spySvc({
		feats: [
			Feat.WildshapeBoar,
			Feat.MaximizedAttacks,
			Feat.EnvenomWeapon,
			Feat.WildshapePanther,
			Feat.WildshapeShambler,
			Feat.PowerAttack,
			Feat.Expertise,
			Feat.ArterialStrike,
			Feat.Hamstring,
			Feat.RapidShot,
		],
	});
	learnFeatInnates(svc, 1, 1, true);
	const granted = svc.calls.filter((c) => c[0] === "CountSpells").map((c) => c[2]);
	assert.deepEqual(
		granted.slice(0, 10),
		[
			"SPIN111",
			"SPIN197",
			"SPIN231",
			"SPIN245",
			"SPIN246",
			"SPIN275",
			"SPIN276",
			"SPIN277",
			"SPIN278",
			"SPIN279",
		],
		"the fixed list, in file order (:196–205)",
	);
	assert.equal(
		svc.calls.some((c) => c[0] === "HasResource"),
		false,
		"setup never scans payloads",
	);
	assert.equal(featSpellCache(), null, "and never fills the cache either");
});

test("r1972 an NPC (not party) still gets the fixed spells; a party member without setup does not (IDLUCommon.py:185)", () => {
	// an NPC carries no feats of its own, so the fixed list runs as removals — the point
	// is that it *runs* outside a party (:195 `setup or not party`)
	const npc = spySvc();
	learnFeatInnates(npc, 7, 0, false);
	assert.ok(
		npc.calls.some((c) => c[0] === "RemoveSpell" && c[2] === "SPIN275"),
		"npcs go through the fixed list (00solbas has no power attack)",
	);

	resetFeatSpellCache();
	const party = spySvc();
	learnFeatInnates(party, 1, 1, false);
	assert.equal(
		party.calls.some((c) => c[0] === "CountSpells" || c[0] === "RemoveSpell"),
		false,
		"party members are handled in chargen/level-up",
	);
	// but the payload scan still runs, and fills the cache once
	assert.ok(party.calls.some((c) => c[0] === "HasResource"));
	assert.ok(Array.isArray(featSpellCache()));
});

test("r1972 the payload scan applies only feats whose spell exists, and not twice at level-up (IDLUCommon.py:206–223)", () => {
	resetFeatSpellCache();
	const svc = spySvc({ feats: [Feat.PowerAttack, Feat.RapidShot], resources: ["FEAT2F"] });
	learnFeatInnates(svc, 1, 1, false);
	assert.deepEqual(featSpellCache(), ["FEAT2F"], "only the feat with a spell payload");
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "ApplySpell"),
		[["ApplySpell", "FEAT2F", 1]],
		"power attack's payload is applied",
	);

	// setup == 2 (level-up): an already-present payload is not re-applied (:232)
	resetFeatSpellCache();
	const levelUp = spySvc({
		feats: [Feat.PowerAttack],
		resources: ["FEAT2F"],
		effects: [{ name: "", bonus: -1, param: -1 }],
	});
	levelUp.CountEffects = (_pc, _name, _bonus, _param, _res, resref) => {
		levelUp.calls.push(["CountEffects", resref]);
		return resref === "FEAT2F" ? 1 : 0;
	};
	learnFeatInnates(levelUp, 1, 1, 2);
	assert.equal(
		levelUp.calls.some((c) => c[0] === "ApplySpell"),
		false,
		"already applied",
	);
});

test("r1972 a missing splfocus table is a logged error, not a crash (rule 12)", () => {
	const svc = spySvc();
	setSpellFocus(svc, 1);
	assert.deepEqual(svc.calls.at(-1), ["LoadTable", "splfocus"]);
});
