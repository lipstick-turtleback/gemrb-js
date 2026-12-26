// SPDX-License-Identifier: GPL-2.0-or-later
// Pins characters/progression.md §"XP awards and level-up" against the shipped BG2:EE tables
// and the C++ rounding rules:
//   Actor.cpp:8172–8208 AddExperience — truncate the (100+bonus) product, add the base, then
//   cap at xpcap.2da's VALUE for the ACTIVE class (`:1895`, `:1936`/`:2004`);
//   Actor.cpp:5162–5190 GetXPLevel — mean of the class levels, +0.5 then truncate;
//   GUICG2.py:156–172 / LUCommon.py:250–260 — the starting-XP split and the level lookup;
//   LevelUp.py:201–234 — the HLA count from lunumab.2da FIRST_LEVEL/RATE.
// Literal vectors over the real xplevel/xpcap/lunumab cells; nothing is read back from the
// implementation's own formula.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { getLevelFromExp, setupStartingXP } from "../../../packages/engine/src/core/CharGen.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { CREVersion } from "../../../packages/engine/src/core/versions.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/index.js";
import { getHLACount } from "../../../packages/engine/src/GUIScripts/LUHLASelection.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const ROOT = "../../../_blobs_/Baldur's Gate II Enhanced Edition/";
const NAMES = ["xplevel", "xpcap", "lunumab", "clskills"];
const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;

/** Read one KEY entry's bytes, or null (KEYImporter directory walk). */
async function readEntry(fs, key, resRef) {
	const row = key.lookup(resRef, SClassID.IE_2DA_CLASS_ID);
	if (!row) return null;
	const { bifIndex, entryIndex } = splitLocator(row.locator);
	const file = await fs.open(key.bifs[bifIndex].name);
	try {
		const head = await file.read(0, 20);
		const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
		// Hoisted before any further await: the handle may reuse the head buffer.
		const ordinaryCount = dv.getUint32(8, true);
		const directoryAt = dv.getUint32(16, true);
		const table = await file.read(directoryAt, ordinaryCount * 16);
		const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		for (let i = 0; i < ordinaryCount; i++) {
			const at = i * 16;
			if ((tv.getUint32(at, true) & 0x3fff) !== entryIndex) continue;
			const bytes = await file.read(tv.getUint32(at + 4, true), tv.getUint32(at + 8, true));
			return new TextDecoder("windows-1252").decode(bytes);
		}
		return null;
	} finally {
		await file.close();
	}
}

let cache = null;
const tables = () => {
	cache ??= (async () => {
		const fs = new NodeFilesystem(fileURLToPath(new URL(ROOT, import.meta.url)));
		if (!existsSync(fileURLToPath(new URL("chitin.key", new URL(ROOT, import.meta.url))))) {
			return null;
		}
		const opened = await fs.open("chitin.key");
		const key = await parseChitinKey(opened).finally(() => opened.close());
		const map = new Map();
		for (const name of NAMES) {
			// clskills is GemRB's own overlay, not the game's: the KEY has only the rest.
			const text = (await readEntry(fs, key, name)) ?? UNHARDCODED_BG2EE[`${name}.2da`] ?? null;
			map.set(name, text ? new Table(text, name) : null);
		}
		return map;
	})();
	return cache;
};

/** A 2DA over a literal matrix; unknown rows read the table's default cell. */
function table2da(rows, columns, values, fallback = 0) {
	return new Table(
		[
			"2DA V1.0",
			String(fallback),
			["", ...columns].join(" "),
			...rows.map((name, r) => [name, ...values[r]].join(" ")),
		].join("\n"),
		"fixture",
	);
}

/** Only the seams Actor.prototype.addExperience reads. */
function xpActor({ base = 0, bonus = 0, activeClass = 1, xpCap = [0], classcount = 1 } = {}) {
	const stats = { [IE.IE_XP]: base };
	return {
		BaseStats: stats,
		Modified: stats,
		services: {
			getWisdomBonus: () => bonus,
			gameData: { getDifficultyMod: () => 0 },
			xpCap,
			classcount,
		},
		svc: () => ({ gameDifficulty: 0, noExtraDifficultyDmg: true, pstflags: false }),
		getActiveClass: () => activeClass,
		getFavoredPenalties: () => 0,
		setBase: (id, value) => {
			stats[id] = value;
		},
	};
}

/** Only the seams Actor.prototype.getXPLevel reads. */
function levelActor({ levels, multiclass = 0, playerClass = false, mcFlags = 0, sum = 0 } = {}) {
	const stats = {
		[IE.IE_LEVEL]: levels[0] ?? 0,
		[IE.IE_LEVEL2]: levels[1] ?? 0,
		[IE.IE_LEVEL3]: levels[2] ?? 0,
		[IE.IE_MC_FLAGS]: mcFlags,
		[IE.IE_CLASSLEVELSUM]: sum,
		[IE.IE_CLASS]: 9,
	};
	return {
		BaseStats: stats,
		Modified: { ...stats, [IE.IE_LEVEL]: (levels[0] ?? 0) + 100 },
		creVersion: 1,
		services: { gameData: { getClassLevelInfo: () => ({ playerClass, multiclass }) } },
		getBase: (id) => stats[id] ?? 0,
		getStat: (id) => stats[id] ?? 0,
	};
}

test("xplevel ships 11 class rows of 41 columns and the lookup is the next-level index", async (t) => {
	const map = await tables();
	if (!map) return t.skip("no BG2:EE install");
	const xp = map.get("xplevel");
	const names = [];
	for (let i = 0; i < xp.getRowCount(); i++) names.push(xp.getRowName(i));
	assert.deepEqual(
		names,
		"MAGE FIGHTER PALADIN RANGER CLERIC DRUID THIEF BARD SORCERER MONK SHAMAN".split(" "),
	);
	assert.equal(xp.getColumnCount(), 41);
	// Column i is the XP needed for level i+1, so a level is "the first column whose cell is
	// above XP" (LUCommon.py:250–260). Literal cells for the fighter ladder.
	const fighter = xp.getRowIndex("FIGHTER");
	assert.deepEqual(
		[0, 6, 7, 39, 40].map((c) => xp.queryFieldSigned(fighter, c)),
		[0, 64000, 125000, 8000000, 8250000],
	);
	const data = { loadTable: (name) => map.get(name.toLowerCase()) ?? null };
	assert.equal(getLevelFromExp(data, "FIGHTER", 0), 1);
	assert.equal(getLevelFromExp(data, "FIGHTER", 89000), 7);
	assert.equal(getLevelFromExp(data, "FIGHTER", 125000), 8); // equality reaches the next level
	assert.equal(getLevelFromExp(data, "FIGHTER", 125001), 8);
	assert.equal(getLevelFromExp(data, "FIGHTER", 8250000), 41); // past the table: the column count
	assert.equal(getLevelFromExp(data, "FIGHTER", 99000000), 41);
});

test("xpcap: 8,000,000 per class over a 2,950,000 default, applied after the base", async (t) => {
	const map = await tables();
	if (!map) return t.skip("no BG2:EE install");
	const cap = map.get("xpcap");
	assert.equal(cap.queryFieldSigned("FIGHTER", "VALUE"), 8000000);
	assert.equal(cap.queryFieldSigned("MAGE", "VALUE"), 8000000);
	// The 2DA's default cell is SoA's cap: a class row the table does not list falls back to it
	// (Actor.cpp:1936/2004 read the class row, and a 0 there disables the cap entirely).
	assert.equal(cap.queryFieldSigned("NO_SUCH_CLASS", "VALUE"), 2950000);
	// The cap is on the total after the award is added to the base (Actor.cpp:8200–8206).
	const actor = xpActor({ base: 7999500, xpCap: [8000000], classcount: 1 });
	Actor.prototype.addExperience.call(actor, 1001, 0);
	assert.equal(actor.BaseStats[IE.IE_XP], 8000000);
	// A second class has its own cap, and the ACTIVE class selects it.
	const second = xpActor({ base: 7999500, activeClass: 2, xpCap: [0, 2000000], classcount: 2 });
	Actor.prototype.addExperience.call(second, 1001, 0);
	assert.equal(second.BaseStats[IE.IE_XP], 2000000);
	// Past the class table (classID >= classcount) nothing is capped.
	const loose = xpActor({ base: 7999500, activeClass: 3, xpCap: [100], classcount: 2 });
	Actor.prototype.addExperience.call(loose, 1001, 0);
	assert.equal(loose.BaseStats[IE.IE_XP], 8000501);
});

test("AddExperience truncates the percentage product toward zero", () => {
	// ((exp * (100+bonus)) / 100) is int arithmetic: 1001 * 110 / 100 = 1101.1 -> 1101,
	// and a negative award keeps its magnitude (Math.trunc, never Math.floor).
	const plus = xpActor({ bonus: 10 });
	Actor.prototype.addExperience.call(plus, 1001, 0);
	assert.equal(plus.BaseStats[IE.IE_XP], 1101);
	const minus = xpActor({ bonus: -10 });
	Actor.prototype.addExperience.call(minus, 1001, 0);
	assert.equal(minus.BaseStats[IE.IE_XP], 900); // 900.9 truncates
	const loss = xpActor({ bonus: 10 });
	Actor.prototype.addExperience.call(loss, -1001, 0);
	assert.equal(loss.BaseStats[IE.IE_XP], -1101); // not -1102
	// The bonus multiplies the award, and the base is added after the multiplication.
	const stacked = xpActor({ base: 5000, bonus: 10 });
	Actor.prototype.addExperience.call(stacked, 1001, 0);
	assert.equal(stacked.BaseStats[IE.IE_XP], 6101);
});

test("the reported level is the class-level mean rounded half up", () => {
	const level = (summary) => Actor.prototype.getXPLevel.call(levelActor(summary), false, null);
	// Actor.cpp:5187 — stat_t(average / (float)clscount + 0.5), i.e. half up, not floor.
	assert.equal(level({ levels: [7] }), 7);
	assert.equal(level({ levels: [7, 8], multiclass: 0b011 }), 8); // 7.5 -> 8, floor would say 7
	assert.equal(level({ levels: [8, 8], multiclass: 0b011 }), 8);
	assert.equal(level({ levels: [8, 9], multiclass: 0b011 }), 9); // 8.5 -> 9
	assert.equal(level({ levels: [7, 7, 8], multiclass: 0b111 }), 7); // 22/3 = 7.33
	assert.equal(level({ levels: [9, 9, 9], multiclass: 0b111 }), 9);
	// A dual class counts the second class only once it is nonzero (Actor.cpp:5174–5179).
	assert.equal(level({ levels: [7, 8], playerClass: true, mcFlags: IE.MC_WAS_FIGHTER }), 8);
	assert.equal(level({ levels: [7, 0], playerClass: true, mcFlags: IE.MC_WAS_FIGHTER }), 7);
	// The modified view reads Modified; the base view reads BaseStats.
	const modified = levelActor({ levels: [1] });
	assert.equal(Actor.prototype.getXPLevel.call(modified, true, null), 101);
	// IWD2 answers its own stat instead of averaging (Actor.cpp:5167–5169).
	const iwd2 = levelActor({ levels: [3, 4], sum: 7 });
	iwd2.creVersion = CREVersion.V2_2;
	assert.equal(Actor.prototype.getXPLevel.call(iwd2, false, null), 7);
});

test("the starting-XP split divides by the class count and reads each class row", async (t) => {
	const map = await tables();
	if (!map) return t.skip("no BG2:EE install");
	const data = { loadTable: (name) => map.get(name.toLowerCase()) ?? null };
	// GUICG2.py:156–172: xp = IE_XP / NumClasses (a real division; the level-up path at
	// LUCommon.py:57 uses Python `//` — identical while the thresholds are integers).
	const actor = {
		stats: {},
		getBase(id) {
			return id === IE.IE_CLASS ? 9 : (this.stats[id] ?? 0);
		},
		setBase(id, value) {
			this.stats[id] = value;
		},
	};
	const result = setupStartingXP(actor, data, { id2ClassName: { 9: "FIGHTER_MAGE" } });
	assert.equal(result.xp, 89000); // clskills FIGHTER STARTXP
	assert.deepEqual(
		result.levels.map((l) => [l.name, l.level]),
		[
			["FIGHTER", 6], // 44,500 sits on the 6th rung: 32,000 <= x < 64,000
			["MAGE", 6], // and on the mage's too: 40,000 <= x < 60,000
		],
	);
	assert.equal(actor.stats[IE.IE_LEVEL], 6);
	assert.equal(actor.stats[IE.IE_LEVEL2], 6);
	// The two divisions agree: floor(89,001 / 2) and 89,001 / 2 fall in the same bracket.
	assert.equal(getLevelFromExp(data, "FIGHTER", 44500), 6);
	assert.equal(getLevelFromExp(data, "FIGHTER", 44501), 6);
	assert.equal(getLevelFromExp(data, "MAGE", 44500), 6);
});

test("the HLA count is levels at or past FIRST_LEVEL, floor-divided by RATE", async (t) => {
	// LevelUp.py:202–234 over a literal lunumab: a single class sums the levels that reached
	// FIRST_LEVEL (or just the gained ones when it was already there), then divides by RATE.
	const lunumab = table2da(
		["FIGHTER", "MAGE", "MULTI2FIGHTER", "MULTI2MAGE"],
		["FIRST_LEVEL", "RATE"],
		[
			[20, 2],
			[18, 1],
			[14, 1],
			[14, 1],
		],
	);
	const svc = {
		gameData: { loadTable: (name) => (name === "lunumab" ? lunumab : null) },
		hasResource: (name) => name === "worldm25",
	};
	const fighter = (level, newLevel) => [{ name: "FIGHTER", level, newLevel }];
	// Reaching 20 for the first time: 20 - 20 + 1 = 1 level at or past the threshold, /2 = 0.
	assert.equal(getHLACount(null, fighter(19, 20), svc), 0);
	assert.equal(getHLACount(null, fighter(19, 21), svc), 1); // 2 / 2
	assert.equal(getHLACount(null, fighter(21, 22), svc), 0); // already there: 1 gained / 2
	// Short of FIRST_LEVEL at all: zero, and the whole count is abandoned (LevelUp.py:223–226).
	assert.equal(getHLACount(null, fighter(17, 18), svc), 0);
	// No ToB resources: 0 before the table is even read (GameCheck.HasTOB, LevelUp.py:203).
	assert.equal(getHLACount(null, fighter(19, 25), { ...svc, hasResource: () => false }), 0);
	const map = await tables();
	if (!map) return t.skip("no BG2:EE install for the shipped cells");
	const real = map.get("lunumab");
	const cells = (row) => [
		real.queryFieldSigned(row, "FIRST_LEVEL"),
		real.queryFieldSigned(row, "RATE"),
	];
	assert.deepEqual(
		["FIGHTER", "MAGE", "CLERIC", "THIEF", "DRUID", "MULTI2FIGHTER", "MULTI3FIGHTER"].map(cells),
		[
			[20, 1],
			[18, 1],
			[22, 1],
			[24, 1],
			[15, 1],
			[14, 1],
			[12, 1],
		],
	);
});
