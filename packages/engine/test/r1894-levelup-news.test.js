// r1894 — `GetLevelUpNews` (LevelUp.py:319–440), the level-up "what you gained" text.
// The file carried no `verified` marker at all, so this law sat outside every tier of the
// report; every arm is now read and pinned.
//
//   * header: 5259, replaced by 5261 when the new active class level surpasses the old
//     base-class level (the reactivation notice — the predicate itself lives in
//     `prepareLevelUpActor`, LevelUp.js:250–254);
//   * 5271 proficiency points, 5378 skill points;
//   * the five saving throws, whose refs are NOT contiguous: 5277/5278/5279, then 5282
//     for breath and 5292 for spell, each showing only an improvement, with one blank
//     line after the block when anything improved;
//   * 5305 THAC0, 5293 hp, 5377 lore;
//   * the two spell blocks (5373 divine / 5374 wizard), one 61269 line per level that
//     actually gained a slot, with the LEVEL token set before each one;
//   * 5375 backstab and 5376 lay on hands, which only a thief / a paladin with SPCL211
//     can gain.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { getLevelUpNews } from "../src/GUIScripts/LevelUp.js";

const getString = (ref) => `<${ref}>`;

/** A 2DA stand-in: `rows` maps a row name to its cells by column name. */
function table(rows, byIndex = null) {
	return {
		getRowIndex: (name) => (rows[name] === undefined ? -1 : 0),
		getColumnIndex: (name) => (rows[0] && name in rows[0] ? 0 : 0),
		queryField: (row, col) =>
			typeof row === "string" && rows[row] ? rows[row][col] : (byIndex?.(row, col) ?? "*"),
		queryFieldSigned: (row, col) =>
			typeof row === "string" && rows[row] ? rows[row][col] : (byIndex?.(row, col) ?? 0),
	};
}

const classText = table({ Fighter: { CLASSID: 4 }, Ranger: { CLASSID: 12 } });
const classSkills = table(
	{ Fighter: { LAYHANDS: "*" }, Ranger: { LAYHANDS: "lohpala" } },
	() => "*",
);
const backstab = table({}, (row, col) => (row === 0 && col === 7 ? 4 : 1));
const loh = table({}, (row, col) => (row === 0 && col >= 7 ? 20 : 10));

function installTables() {
	resetCommonTables();
	const loadTable = (name) => {
		if (name === "clastext") return classText;
		if (name === "clskills") return classSkills;
		if (name === "BACKSTAB") return backstab;
		if (name === "lohpala") return loh;
		return table({});
	};
	const svc = { gameType: "bg2ee", hasResource: () => true, loadTable };
	const tables = loadCommonTables(svc);
	return { tables, loadTable };
}

/**
 * `pc` for GetLevelUpNews: base stats come from `stat`, and only the arms a test needs
 * are wired (a spellbook for the lay-on-hands gate).
 */
function harness({ stat = {}, spellbook = null } = {}) {
	// The defaults mirror the `old` snapshot below, so an arm only prints when the test
	// moved its stat — the news compares the current value against that snapshot.
	const unchanged = {
		[IE.IE_SAVEVSDEATH]: 10,
		[IE.IE_SAVEVSWANDS]: 10,
		[IE.IE_SAVEVSPOLY]: 10,
		[IE.IE_SAVEVSBREATH]: 10,
		[IE.IE_SAVEVSSPELL]: 10,
		[IE.IE_TOHIT]: 10,
		[IE.IE_LORE]: 10,
		[IE.IE_MAXHITPOINTS]: 40,
	};
	const value = (s) => stat[s] ?? unchanged[s] ?? 0;
	const pc = {
		getBase: value,
		getStat: value,
		spellbook,
	};
	const tokens = [];
	const loadCalls = [];
	const services = {
		gameData: {
			loadTable: (name) => {
				loadCalls.push(name);
				if (name === "BACKSTAB") return backstab;
				if (name === "lohpala") return loh;
				return null;
			},
		},
		SetToken: (name, value) => tokens.push([name, value]),
	};
	const old = { hp: 40, thaco: 10, lore: 10, saves: [10, 10, 10, 10, 10] };
	return { pc, services, tokens, loadCalls, old };
}

const emptySpells = { deltaD: 0, newD: [], oldD: [], deltaW: 0, newW: [], oldW: [] };

test("GetLevelUpNews with nothing gained is only the 5259 header (:324)", () => {
	installTables();
	const h = harness();
	assert.equal(getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services), "<5259>\n\n");
	// The spell blocks print nothing when no slot appeared, even with a zero delta array.
	assert.deepEqual(h.tokens, []);
});

test("a reactivated base class swaps the header for 5261 (:328–331)", () => {
	installTables();
	const h = harness();
	assert.equal(
		getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services, {
			reactivatedClass: { name: "Fighter", level: 9 },
		}),
		"<5261>\n\n",
	);
});

test("proficiency and skill points print their own lines (:334–336, :435–437)", () => {
	installTables();
	const h = harness();
	const news = getLevelUpNews(h.pc, h.old, getString, 2, emptySpells, h.services, {
		skillPoints: 15,
	});
	assert.equal(news, "<5259>\n\n<5271>: 2\n\n<5378>: 15\n");
});

test("saving throws show only improvements, with the non-contiguous 5282/5292 refs", () => {
	installTables();
	// Death 10 → 8 (improved), wand unchanged, polymorph 10 → 9, breath unchanged,
	// spell 10 → 7.
	const h = harness({
		stat: {
			[IE.IE_SAVEVSDEATH]: 8,
			[IE.IE_SAVEVSWANDS]: 10,
			[IE.IE_SAVEVSPOLY]: 9,
			[IE.IE_SAVEVSBREATH]: 10,
			[IE.IE_SAVEVSSPELL]: 7,
		},
	});
	const news = getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services);
	assert.equal(
		news,
		"<5259>\n\n<5277>: 2\n<5279>: 1\n<5292>: 3\n\n",
		"death, polymorph and spell; then one blank line for the block",
	);
});

test("THAC0, hp and lore changes print their own lines (:373–375, :421–433)", () => {
	installTables();
	const h = harness({
		stat: {
			[IE.IE_TOHIT]: 8,
			[IE.IE_MAXHITPOINTS]: 47,
			[IE.IE_LORE]: 14,
		},
	});
	const news = getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services);
	assert.equal(news, "<5259>\n\n<5305>: 2\n\n<5293>: 7\n<5377>: 4\n\n");
});

test("a lost hp maximum is still reported, but a lost THAC0 is not (:373, :423)", () => {
	installTables();
	// OldHPMax != the new value → reported (even downward); THAC0 only when it drops.
	const h = harness({ stat: { [IE.IE_TOHIT]: 12, [IE.IE_MAXHITPOINTS]: 39 } });
	const news = getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services);
	assert.equal(news, "<5259>\n\n<5293>: -1\n");
});

test("the spell blocks list only levels that gained a slot, with the LEVEL token", () => {
	installTables();
	const h = harness();
	const spells = {
		deltaD: 3,
		newD: [2, 0, 1],
		oldD: [1, 0, 1],
		deltaW: 2,
		newW: [0, 3],
		oldW: [0, 1],
	};
	const news = getLevelUpNews(h.pc, h.old, getString, 0, spells, h.services);
	assert.equal(
		news,
		"<5259>\n\n<5373>\n<61269>: 1\n\n<5374>\n<61269>: 2\n\n",
		"level 1 divine, level 2 wizard; the unchanged entries print nothing",
	);
	assert.deepEqual(h.tokens, [
		["LEVEL", "1"],
		["LEVEL", "2"],
	]);
});

test("backstab gain needs a thief (classid 4) whose multiplier is already above 1", () => {
	installTables();
	const h = harness({ stat: { [IE.IE_BACKSTABDAMAGEMULTIPLIER]: 2 } });
	const news = getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services, {
		classes: [{ name: "Fighter", level: 5, newLevel: 7 }],
	});
	// BACKSTAB row 0, column Level[i]: 4, minus the current 2.
	assert.equal(news, "<5259>\n\n<5375>: 2\n\n");
	assert.ok(h.loadCalls.includes("BACKSTAB"));

	// A non-thief never reads the table at all.
	const other = harness({ stat: { [IE.IE_BACKSTABDAMAGEMULTIPLIER]: 3 } });
	const quiet = getLevelUpNews(other.pc, other.old, getString, 0, emptySpells, other.services, {
		classes: [{ name: "Ranger", level: 5, newLevel: 7 }],
	});
	assert.equal(quiet, "<5259>\n\n");
	assert.deepEqual(other.loadCalls, []);
});

test("lay on hands needs the CLAB innate SPCL211 and the class row's LAYHANDS table", () => {
	installTables();
	const known = [{ SpellResRef: "SPCL211" }];
	const spellbook = {
		getKnownSpellsCount: () => known.length,
		getKnownSpell: (_type, _level, i) => known[i],
	};
	const h = harness({ spellbook });
	const news = getLevelUpNews(h.pc, h.old, getString, 0, emptySpells, h.services, {
		classes: [{ name: "Ranger", level: 5, newLevel: 7 }],
	});
	// lohpala row 0: 20 at the new level, 10 at the old one.
	assert.equal(news, "<5259>\n\n<5376>: 10\n\n");

	// Without the innate the table is never read and nothing is printed.
	const withoutSpell = harness({ spellbook: null });
	const quiet = getLevelUpNews(
		withoutSpell.pc,
		withoutSpell.old,
		getString,
		0,
		emptySpells,
		withoutSpell.services,
		{ classes: [{ name: "Ranger", level: 5, newLevel: 7 }] },
	);
	assert.equal(quiet, "<5259>\n\n");
});

test("the class-skills row is the one the CommonTables globals hold", () => {
	// GetLevelUpNews reads CommonTables.ClassSkills/ClassText, not the service's tables:
	// installing them is the load law's job (CommonTables.py:16–56).
	installTables();
	assert.ok(getCommonTables()?.ClassSkills, "ClassSkills is loaded");
	assert.equal(getCommonTables().ClassSkills.queryField("Ranger", "LAYHANDS"), "lohpala");
	resetCommonTables();
	assert.equal(getCommonTables(), null, "test isolation");
});

test("BG:EE level-up news uses the local results block for gains and reactivation", () => {
	const h = harness({ stat: { [IE.IE_TOHIT]: 9, [IE.IE_MAXHITPOINTS]: 41, [IE.IE_LORE]: 11 } });
	h.services.gameType = "bgee";
	h.old.saves.fill(11);
	const news = getLevelUpNews(h.pc, h.old, getString, 1, emptySpells, h.services, {
		reactivatedClass: "MAGE",
		skillPoints: 20,
	});
	assert.deepEqual(
		news.match(/<\d+>/g),
		[24589, 24590, 24591, 24592, 24593, 24594, 24595, 24597, 24596, 24602, 24603].map(getString),
	);
});
