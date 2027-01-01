// SPDX-License-Identifier: GPL-2.0-or-later
// r2128 — round-34d pins from the level-up audit (grb-tmp/round34/levelup): the THAC0 row
// namespace, the three dead `canLevelUp` game arms, the proficiency law's two homes, the HP
// order, the three level-stat writes and the news page's base flag.
//
// LVL34-1 (P3): `ReactivateBaseClass` reads `ThacoTable.GetValue(Classes[1]-1, Level[1]-1,
// GTV_INT)` (LevelUp.py:543), and `Classes` holds clastext **CLASSID** values (:131–132): the
// row is the old class id minus one, whose row name is usually a different class. The port read
// it by name, so a druid→fighter reactivation got the druid row instead of the FIGHTER_THIEF one.
//
// LVL34-4 (P3): all three boot seams passed no `opts`, so `CanLevelUp`'s demo refusal
// (LUCommon.py:83–84), IWD2 class-level-sum arm (:105–113) and PST per-pool arm (:118–130)
// were dead code.
//
// LVL34-2/3 (P4): the proficiency budget existed twice, with `Math.trunc` in the page and
// `Math.floor` in the core (Python `//` floors), and with two guesses for a missing cell
// (`|| 1` vs `?? 4`) over an unsigned read where upstream is signed.
//
// LVL34-5/6/7 (P4): SetupHP runs last upstream (:180–183); `Done` writes all three level stats
// (:471–478); and the news reads base stats (`Base = 1` at every site).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	canLevelUp,
	prepareLevelUpActor,
	profsPointsForGeneration,
	profsPointsFromLevels,
	profsRowValue,
	reactivateBaseClass,
} from "../src/core/LevelUp.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { getLevelUpNews } from "../src/GUIScripts/LevelUp.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

const TABLES = {
	id2ClassName: { 1: "FIGHTER", 2: "MAGE", 3: "MAGE_FIGHTER" },
	className2ID: { FIGHTER: 1, MAGE: 2, MAGE_FIGHTER: 3 },
};

test("LVL34-1: the THAC0 read is thac0.2da row (CLASSID-1), column (level-1)", () => {
	const seen = [];
	const thac0 = {
		getRowCount: () => 20,
		queryFieldSigned: (row, col) => {
			seen.push([row, col]);
			// the FIGHTER row at level 5 (col 4); every other cell is worse than 15
			return row === 0 && col === 4 ? 9 : 99;
		},
	};
	const actor = new Actor({});
	actor.setBase(IE.IE_TOHIT, 15);
	const gameData = {
		loadTable: (n) =>
			n === "thac0"
				? thac0
				: n === "classes"
					? { queryField: () => "*" } // no SAVE → the save limb logs and skips
					: n === "clskills"
						? { queryField: () => "*" }
						: null,
	};
	reactivateBaseClass(actor, gameData, TABLES, { name: "FIGHTER", level: 5 }, { isBG2OrEE: true });
	assert.deepEqual(seen[0], [0, 4], "row = CLASSID-1, column = level-1 (LevelUp.py:543)");
	assert.equal(actor.getBase(IE.IE_TOHIT), 9, "the better THAC0 wins");
	// MAGE is CLASSID 2 → row 1, which the stub answers 99: nothing changes
	const mage = new Actor({});
	mage.setBase(IE.IE_TOHIT, 15);
	reactivateBaseClass(mage, gameData, TABLES, { name: "MAGE", level: 5 }, { isBG2OrEE: true });
	assert.equal(mage.getBase(IE.IE_TOHIT), 15, "row 1 is not the FIGHTER row");
});

test("LVL34-4: CanLevelUp's demo refusal and its injected game arms", () => {
	const gameData = {
		loadTable: (n) =>
			n === "classes"
				? {
						getRowCount: () => 4,
						queryField: (row, col) => {
							if (col === "MULTI") return "*";
							if (col === "SAVE") return "*";
							return row === 1 ? "FIGHTER" : `ROW${row}`;
						},
						queryFieldUnsigned: () => 0,
					}
				: n === "xplevel"
					? {
							getRowIndex: () => 0,
							getColumnCount: () => 20,
							queryFieldSigned: (_r, i) => i * 2000,
						}
					: null,
	};
	const actor = new Actor({});
	actor.setBase(IE.IE_CLASS, 1);
	actor.setBase(IE.IE_LEVEL, 3);
	actor.setBase(IE.IE_XP, 8000);
	// the GemRB demo never levels up (LUCommon.py:83–84)
	assert.equal(canLevelUp(actor, gameData, TABLES, { isDemo: true }).reason, "gemrb-demo");
	// the same actor without the flag can
	assert.equal(canLevelUp(actor, gameData, TABLES, {}).can, true);
	// the IWD2 arm gates on IE_CLASSLEVELSUM through the injected threshold
	const iwd2 = new Actor({});
	iwd2.setBase(IE.IE_CLASS, 3);
	iwd2.setBase(IE.IE_CLASSLEVELSUM, 3);
	iwd2.setBase(IE.IE_XP, 100);
	assert.equal(
		canLevelUp(iwd2, gameData, TABLES, {
			isIWD2: true,
			ecl: 0,
			nextLevelExp: () => 5000,
		}).reason,
		"not-enough-xp",
	);
	assert.equal(
		canLevelUp(iwd2, gameData, TABLES, { isIWD2: true, ecl: 0, nextLevelExp: () => 50 }).can,
		true,
	);
});

test("LVL34-4: boot injects the game flags at all three canLevelUp seams", () => {
	const src = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const seams = src
		.split("\n")
		.filter((l) => /canLevelUp\((?:pc|actor), gameData, classTables/.test(l));
	assert.equal(seams.length, 3, "actorServices, the GUI facade and the engine API");
	for (const line of seams)
		assert.match(line, /levelUpCheckOpts\((?:pc|actor)\)/, `no opts at: ${line.trim()}`);
	assert.match(src, /isGemRBDemo\(probe\)/, "the demo refusal is injected");
	assert.match(
		src,
		/resolveGuiScriptModule\(gameType, "GUIREC"\)/,
		"the ECL comes from the game's GUIREC",
	);
	assert.equal(typeof resolveGUIScriptFunction("GUIREC", "getECL", "iwd2"), "function");
	assert.match(src, /isPST: isPST\(probe\)/, "the PST arm is injected");
});

test("LVL34-2: the proficiency arithmetic floors like Python's //", () => {
	// oracle: level2 // RATE - level1 // RATE = 0//2 - (-3)//2 = 0 + 2 = 2 (Math.trunc gave 1)
	assert.equal(profsPointsFromLevels([-3], [0], 2, 0), 2);
	assert.equal(profsPointsFromLevels([3], [4], 4, 0), 1 - 0);
	assert.equal(profsPointsForGeneration([2, 3], 2, 4), 0, "10 // 2 // 4");
	assert.equal(profsPointsForGeneration([8, 8], 2, 4), 2);
	// one home: the record page states no arithmetic of its own (it used Math.trunc before r2128)
	const page = readFileSync(
		new URL("../src/GUIScripts/LUProfsSelection.js", import.meta.url),
		"utf8",
	);
	assert.doesNotMatch(page, /Math\.trunc\(/, "the page truncates nothing");
	assert.match(page, /profsPointsFromLevels\(/, "the page calls the shared delta");
	assert.match(page, /profsRowValue\(/, "the page calls the shared signed reader");
});

test("LVL34-3: the profs cells are signed, and a 0 rate refuses instead of dividing", () => {
	const profs = {
		getRowIndex: (name) => (name === "FIGHTER" ? 0 : -1),
		getColumnIndex: (col) => (col === "RATE" ? 0 : col === "FIRST_LEVEL" ? 1 : -1),
		queryFieldSigned: (row, col) => (col === 0 ? -3 : -1),
		// an unsigned read would saturate these; the shared reader must not use it
		queryFieldUnsigned: () => 0xfffffffd,
	};
	assert.equal(profsRowValue(profs, "FIGHTER", "RATE"), -3, "GetValue(..., GTV_INT) is signed");
	assert.equal(profsRowValue(profs, "NOPE", "RATE"), 0, "a missing row refuses with 0");
	assert.equal(profsPointsFromLevels([0], [8], 0, 0), 0, "rate 0 cannot divide (rule 12)");
	assert.equal(profsPointsForGeneration([8, 8], 2, 0), 0);
});

test("LVL34-5: prepareLevelUpActor calls setupHP last, as the oracle orders it", () => {
	const src = readFileSync(new URL("../src/core/LevelUp.js", import.meta.url), "utf8");
	const body = src.slice(src.indexOf("export function prepareLevelUpActor"));
	const at = (needle) => body.indexOf(needle);
	assert.ok(at("setupSavingThrows(") < at("setupHP("), "saves before HP (LevelUp.py:171–174)");
	assert.ok(at("setupThaco(") < at("setupHP("), "THAC0 before HP");
	assert.ok(at("setupLore(") < at("setupHP("), "lore before HP");
});

test("LVL34-6: the commit writes all three level stats, 0 for the absent classes", () => {
	const xplevel = {
		getRowIndex: () => 0,
		getColumnCount: () => 20,
		queryFieldSigned: (_row, i) => i * 2000,
	};
	const profs = {
		getRowIndex: () => 0,
		getColumnIndex: (c) => (c === "RATE" ? 0 : 1),
		queryFieldSigned: () => 4,
	};
	const gameData = {
		loadTable: (n) => (n === "xplevel" ? xplevel : n === "profs" ? profs : null),
	};
	const actor = new Actor({});
	actor.setBase(IE.IE_CLASS, 1);
	actor.setBase(IE.IE_LEVEL, 3);
	actor.setBase(IE.IE_LEVEL2, 7); // stale, as a reloaded multiclass sheet can leave it
	actor.setBase(IE.IE_LEVEL3, 5);
	actor.setBase(IE.IE_XP, 8000);
	const prep = prepareLevelUpActor(actor, gameData, TABLES, { noTables: true });
	assert.ok(prep.ok, prep.reason);
	prep.commit();
	assert.equal(
		actor.getBase(IE.IE_LEVEL),
		prep.classes[0].newLevel,
		"the advancing class's new level",
	);
	assert.equal(actor.getBase(IE.IE_LEVEL2), 0, "IE_LEVEL2 is written, not left stale");
	assert.equal(actor.getBase(IE.IE_LEVEL3), 0, "IE_LEVEL3 is written, not left stale");
});

test("LVL34-7: the level-up news reads base stats (Base = 1 at every site)", () => {
	const base = { [IE.IE_MAXHITPOINTS]: 20, [IE.IE_TOHIT]: 18, [IE.IE_LORE]: 10 };
	const mod = { [IE.IE_MAXHITPOINTS]: 99, [IE.IE_TOHIT]: 1, [IE.IE_LORE]: 99 };
	for (let i = 0; i < 5; i++) {
		base[IE.IE_SAVEVSDEATH + i] = 12;
		mod[IE.IE_SAVEVSDEATH + i] = 1;
	}
	const pc = { getStat: (s) => mod[s] ?? 0, getBase: (s) => base[s] ?? 0 };
	const old = { hp: 12, thaco: 20, lore: 4, saves: [12, 12, 12, 12, 12] };
	const news = getLevelUpNews(pc, old, (ref) => `[${ref}]`);
	assert.ok(news.includes("[5293]: 8"), "HP gain read from base (20-12)");
	assert.ok(news.includes("[5305]: 2"), "THAC0 read from base (20-18)");
	assert.ok(news.includes("[5377]: 6"), "lore read from base (10-4)");
	// and the flag is unconditional: no actor-shape test decides it (the pre-r2128 form)
	const page = readFileSync(new URL("../src/GUIScripts/LevelUp.js", import.meta.url), "utf8");
	assert.match(page, /getPlayerStat\(pc, stat, 1\)/);
});
