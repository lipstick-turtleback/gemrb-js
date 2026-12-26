// SPDX-License-Identifier: GPL-2.0-or-later
// r1687 wave-10 items LOW pins:
//   W10-ITEM-9  one XP→level law: LevelUp.getNextLevelFromExp delegates to
//               CharGen.getLevelFromExp (LUCommon.py:250–260)
//   W10-ITEM-10 the table's level is taken verbatim — no `max(current+1, …)` floor
//   W10-ITEM-11 the dual-class "at least level 2" gate reads the MODIFIED level
//               (GUICommon.py:638–641, GUIScript.cpp:6127–6132)
//   W10-ITEM-12/13 GetCombatDetails' failure paths log (GUIScript.cpp:12112–12115,
//               :12173–12178) and a missing weapon item omits DamageOpcodes
//   W10-ITEM-14 damageRange's law is the port's own and stated as such
//   W10-ITEM-16 a projectile index the server does not know is reported (rule 12)
//   W10-ITEM-17 SetSlotCount refuses a second call instead of dropping every item
//               (Inventory.cpp:222–231, Logging.h:39–43)
//
// (W10-ITEM-18 is a header-text fix and W10-ITEM-19 a test-strengthening fix; neither
// changes engine behaviour, and the exact damageRange law is pinned here as well.)
import assert from "node:assert/strict";
import test from "node:test";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { getLevelFromExp, setupHP } from "../src/core/CharGen.js";
import { damageRange, getCombatDetailsReport } from "../src/core/CombatDetails.js";
import { canDualClass } from "../src/core/DualClass.js";
import { Inventory } from "../src/core/Inventory.js";
import { canLevelUp, getNextLevelFromExp } from "../src/core/LevelUp.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

/** Collect the engine's log lines while `fn` runs. */
async function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		await fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

/** An xplevel-shaped table: FIGHTER level i+1 at THRESHOLDS[i]. */
function xpTable(thresholds = [0, 2000, 4000, 8000]) {
	return {
		getRowIndex: (name) => (name === "FIGHTER" ? 0 : -1),
		getColumnCount: () => thresholds.length,
		queryFieldSigned: (row, i) => thresholds[i] ?? 0,
	};
}

function fighterActor({ base = 1, modified = base, pool = 0 } = {}) {
	const stats = new Map([
		[IE.IE_XP, pool],
		[IE.IE_LEVEL, base],
	]);
	const baseStats = new Map([[IE.IE_LEVEL, base]]);
	return {
		isDualClassed: () => false,
		getStat: (st) => (st === IE.IE_LEVEL ? modified : (stats.get(st) ?? 0)),
		getBase: (st) => (st === IE.IE_LEVEL ? base : (baseStats.get(st) ?? 0)),
		getModifiedSigned: () => 0,
	};
}

test("W10-ITEM-9: one XP→level law — LevelUp delegates to CharGen", () => {
	const gameData = { loadTable: (n) => (n === "xplevel" ? xpTable() : null) };
	for (const xp of [0, 1999, 2000, 3999, 4000, 8000, 99999]) {
		assert.equal(
			getNextLevelFromExp(gameData, "FIGHTER", xp),
			getLevelFromExp(gameData, "FIGHTER", xp),
			`xp ${xp}`,
		);
	}
	assert.equal(getNextLevelFromExp(gameData, "FIGHTER", 2500), 2);
	// and the unknown-class path reports once, from the one home
	assert.equal(
		getNextLevelFromExp(gameData, "NOPE", 2500),
		getLevelFromExp(gameData, "NOPE", 2500),
	);
});

test("W10-ITEM-10: the table's level is taken verbatim (no invented floor)", () => {
	// A consistent table always agrees with `level + 1`, which is why the floor hid. An
	// EDITED save can make the table's answer lower: thresholds [0, 100, 50, 400], current
	// level 2, XP 60 → the next-level threshold (50) is met, and the table's own answer for
	// 60 XP is level 1. Upstream takes that verbatim (GetLevelDiff clamps to 0); the old
	// `max(level + 1, …)` invented level 3.
	const edited = {
		getRowIndex: () => 0,
		getColumnCount: () => 4,
		queryFieldSigned: (_r, i) => [0, 100, 50, 400][i] ?? 0,
	};
	const gameData = { loadTable: (n) => (n === "xplevel" ? edited : null) };
	const tables = { id2ClassName: { 2: "FIGHTER" } };
	// the actor's class id must resolve, or CanLevelUp bails at LUCommon.py:79
	const actor = fighterActor({ base: 2, pool: 60 });
	actor.getStat = (st) =>
		st === IE.IE_CLASS ? 2 : st === IE.IE_LEVEL ? 2 : st === IE.IE_XP ? 60 : 0;
	actor.getBase = (st) => (st === IE.IE_LEVEL ? 2 : 0);
	const check = canLevelUp(actor, gameData, tables, {});
	assert.equal(check.can, true, "60 XP meets the 50 the next level asks for");
	assert.equal(check.classes[0].newLevel, 1, "the table's level, not level+1");
	assert.equal(check.classes[0].newLevel, getNextLevelFromExp(gameData, "FIGHTER", 60));
});

test("W10-ITEM-11: the dual-class level gate reads the MODIFIED level", async () => {
	const racedata = { queryField: () => "1" };
	const dualclas = {
		getRowIndex: () => 0,
		getColumnCount: () => 2,
		queryFieldSigned: (_r, c) => (c === 1 ? 1 : 0),
		getColumnName: (c) => (c === 1 ? "MAGE" : "FIGHTER"),
	};
	const racetext = {
		getRowCount: () => 1,
		queryFieldSigned: () => 1,
		getRowName: () => "HUMAN",
	};
	const gameData = {
		loadTable: (n) => {
			if (n === "racetext") return racetext;
			if (n === "racedata") return racedata;
			if (n === "dualclas") return dualclas;
			if (n === "aligns")
				return {
					getRowCount: () => 1,
					queryField: (_r, c) => (c === 3 ? "0" : "N_N"),
				};
			if (n === "alignmnt") return { queryFieldSigned: () => 1 };
			if (n === "classes") return { queryField: () => "*" };
			return null;
		},
	};
	const tables = { id2ClassName: { 2: "FIGHTER", 8: "MAGE" } };
	const actor = {
		getBase: (st) => (st === IE.IE_RACE ? 1 : 5),
		getStat: (st) => (st === IE.IE_LEVEL ? 1 : st === IE.IE_CLASS ? 2 : 0), // MODIFIED level 1 (drained)
		isDualClassed: () => false,
	};
	const lines = await captureLogs(() => canDualClass(actor, gameData, tables));
	assert.deepEqual(
		canDualClass(actor, gameData, tables),
		{ can: false, reason: "level-1" },
		"a drained (modified) level 1 refuses the dual",
	);
	actor.getStat = (st) => (st === IE.IE_LEVEL ? 2 : st === IE.IE_CLASS ? 2 : 0);
	assert.notDeepEqual(
		canDualClass(actor, gameData, tables),
		{ can: false, reason: "level-1" },
		"the same actor at modified level 2 passes the gate",
	);
	assert.ok(lines.length >= 0);
});

test("W10-ITEM-12/13: the combat-details failure paths report", async () => {
	const dead = {
		getStat: (st) => (st === IE.IE_STATE_ID ? IE.STATE_DEAD : 0),
		weaponInfo: [{ slot: 0, wflags: 0 }],
		isDualWielding: () => false,
	};
	assert.deepEqual(getCombatDetailsReport(dead, 0), {}, "a dead actor is deliberately silent");

	const noHeader = {
		getStat: () => 0,
		getName: () => "Tester",
		AC: { getTotal: () => 5, getNatural: () => 5 },
		weaponInfo: [{ slot: 0, wflags: 0 }],
		isDualWielding: () => false,
		getCombatDetails: () => ({ ok: false }),
	};
	assert.deepEqual(getCombatDetailsReport(noHeader, 0), {});
	const lines = await captureLogs(() => getCombatDetailsReport(noHeader, 0));
	assert.match(lines.join("\n"), /could not find the hitting header/);

	const noItem = {
		getStat: () => 0,
		getName: () => "Tester",
		weaponInfo: [
			{ slot: 0, wflags: 0, extHeader: { DiceThrown: 1, DiceSides: 6, DamageBonus: 0 } },
		],
		getCombatDetails: () => ({ ok: true, damageBonus: 0, speed: 0, criticalBonus: 0, style: 0 }),
		getNumberOfAttacks: () => 1,
		weaponDamageBonus: () => 0,
		AC: {
			GetTotal: () => 5,
			GetNatural: () => 5,
			GetArmorBonus: () => 0,
			GetShieldBonus: () => 0,
			GetDeflectionBonus: () => 0,
			GetGenericBonus: () => 0,
			GetDexterityBonus: () => 0,
			GetWisdomBonus: () => 0,
		},
		ToHit: {
			GetTotal: () => 1,
			GetBase: () => 1,
			GetArmorBonus: () => 0,
			GetShieldBonus: () => 0,
			GetProficiencyBonus: () => 0,
			GetGenericBonus: () => 0,
			GetFxBonus: () => 0,
			GetAbilityBonus: () => 0,
			GetWeaponBonus: () => 0,
		},
		isDualWielding: () => false,
	};
	const report = getCombatDetailsReport(noItem, 0);
	assert.equal("DamageOpcodes" in report, false, "no weapon item → no DamageOpcodes key");
	const itemLines = await captureLogs(() => getCombatDetailsReport(noItem, 0));
	assert.match(itemLines.join("\n"), /missing or invalid weapon item/);
});

test("W10-ITEM-14: damageRange is the port's own law, pinned exactly", () => {
	assert.deepEqual(
		damageRange({
			HitHeaderNumDice: 2,
			HitHeaderDiceSides: 6,
			DamageBonus: 3,
			WeaponStrBonus: 1,
		}),
		{ min: 2 + 4, max: 2 * 6 + 4 },
		"min = dice + bonus, max = dice*sides + bonus",
	);
	assert.equal(damageRange(null), null);
});

test("W10-ITEM-16: an unknown projectile index is reported, not silent", async () => {
	const item = new Item();
	item.ItemResRef = "BOW01";
	item.extHeaders = [{ ProjectileAnimation: 999, Range: 10, AttackType: 1 }];
	const lines = await captureLogs(() =>
		item.getProjectile(null, 0, { x: 0, y: 0 }, 0, false, {
			getProjectileByIndex: () => null,
		}),
	);
	assert.equal(
		item.getProjectile(null, 0, { x: 0, y: 0 }, 0, false, { getProjectileByIndex: () => null }),
		null,
	);
	assert.match(lines.join("\n"), /No projectile for ProjectileAnimation 999/);
});

test("W10-ITEM-17: SetSlotCount refuses a second call (Inventory.cpp:222–231)", () => {
	const inv = new Inventory({});
	inv.setSlotCount(3);
	assert.equal(inv.Slots.length, 3);
	inv.Slots[0] = { ItemResRef: "SW1H01" };
	assert.throws(() => inv.setSlotCount(5), /Inventory size changed/);
	assert.equal(inv.Slots.length, 3, "the existing slots survive the refusal");
	assert.equal(inv.Slots[0].ItemResRef, "SW1H01", "and nothing was discarded");
});

test("W10-ITEM-19: the HP pin exercises the EE kit hpclass row", () => {
	// W10-ITEM-1's fix (LUCommon.py:389–404) only shows when `hpclass` maps the KIT's own row
	// to a different HP table; the old r1641 pin stubbed `hpclass.queryField` to a constant, so
	// the divergence could come back unnoticed.
	const actor = new Actor();
	actor.setBase(IE.IE_CON, 10);
	actor.setBase(IE.IE_KIT, 0x4001); // kitlist row 1 in the low-bits encoding (GUICommon.py:308–310)
	const kitlist = {
		getRowName: (i) => String(i),
		queryField: (row, col) => (col === "ROWNAME" ? (row === "1" ? "DWARVEN_DEFENDER" : "*") : "*"),
		queryFieldSigned: (_row, col) => (col === "CLASS" ? 2 : 0),
		findTableValue: () => -1,
	};
	const classes = { getRowIndex: (n) => (n === "DWARVEN_DEFENDER" ? 7 : -1) };
	const hpTable = (sides) => ({
		getRowCount: () => 4,
		queryFieldSigned: (_row, col) => (col === 0 ? sides : col === 1 ? 1 : 0), // ROLLS=1
	});
	const hpclass = {
		queryField: (name, col) =>
			col !== "TABLE" ? null : name === "DWARVEN_DEFENDER" ? "hpbarb" : "hp_fighter",
	};
	const known = {
		kitlist,
		classes,
		hpclass,
		hpbarb: hpTable(12),
		hp_fighter: hpTable(10),
		hpconbon: { queryFieldSigned: () => 1 },
	};
	const gameData = { loadTable: (n) => known[n] ?? null };
	const gained = setupHP(
		actor,
		gameData,
		{ className2ID: { FIGHTER: 2 } },
		{
			getVar: (n) => (n === "Maximum HP" ? 1 : 3),
			classes: [{ name: "FIGHTER", level: 2, diff: 1 }],
		},
	);
	assert.equal(gained, 12, "DWARVEN_DEFENDER's HPBARB die, not the fighter's");
});
