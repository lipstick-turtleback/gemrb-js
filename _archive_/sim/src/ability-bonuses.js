// Ability-score modifier tables: the strmod/strmodex halves of GemRB's
// Interface::GetStrengthBonus, feeding both the thieving checks and the
// ability row of the THAC0 check (Actor::GetTHAbilityBonus melee branch,
// Actor.cpp:7162–7214). GemRB loads all ability tables once at interface
// init (Interface::Init, Interface.cpp:99/104, AbilityTables ctor :88–107);
// the runtime game path loads them lazily here like dmginfo.js.
//
// The DEX half of GetTHAbilityBonus (ranged attacks always; melee only via
// WEAPON_FINESSE && HasFeat(WeaponFinesse), Actor.cpp:7175–7193) is dead
// data on BG2: HasFeat reads IE_FEATS1..3 (Actor.cpp:10442–10450,
// ie_stats.h:394–398) and only the IWD2 CRE layout carries feats
// (CREImporter.cpp:1521–1524 sits in the IWD2 v3 block) — so the dagger/
// shortsword loader XOR (ITMImporter.cpp:301, item types 0x10/0x13) sets
// WEAPON_FINESSE but never gets a DEX row. Ranged DEX arrives with ranged
// combat. See specs/stat-mods.md.
//
// SPDX-License-Identifier: GPL-2.0-or-later

/** Column 0 of strmod/strmodex — "to hit, damage, open doors, weight
 * allowance" (Interface.cpp:3957–3958), i.e. TO_HIT on the disc headers. */
export const STR_TO_HIT = 0;
/** Column 1 — DAMAGE, read by Actor::WeaponDamageBonus (Actor.cpp:7686). */
export const STR_DAMAGE = 1;
/** Column 3 of hpconbon — "regen hp", the STAT_CON_HP_REGEN column of
 * Interface::GetConstitutionBonus ("normal, warrior, minimum, regen hp,
 * regen fatigue", Interface.cpp:4006; table read :3996–4010). The value is
 * seconds between constitution HP regenerations; zero means none. */
export const CON_HP_REGEN_COLUMN = 3;

/** Column 4 of conmod — "regen fatigue", STAT_CON_FATIGUE (Interface.h:208),
 * the fatigue reduction in UpdateFatigue (Actor.cpp:3201). */
export const CON_FATIGUE_COLUMN = 4;

/** Column 2 of dexmod — "reaction, missile, ac" (Interface.cpp:3989; the
 * STAT_DEX_AC = 2 constant, Interface.h:213), the row Actor::GetDexterityAC
 * (Actor.cpp:2365–2369) feeds the ArmorClass dexterity bucket with
 * (Actor.cpp:2806; combat.js dexterityACBonus/refreshDexterityAc). The
 * other two columns (reaction 0, missile AC 1) feed the thieving-port and
 * ranged-combat ports respectively — dead code paths until those land. */
export const DEX_AC_COLUMN = 2;

/** Weapon extended-header RechargeFlags bits that let a melee weapon use
 * the wielder's Strength bonus (Item.h:55/58; Inventory.cpp:1527/1529
 * copies them onto the weapon as WEAPON_USESTRENGTH / WEAPON_USESTRENGTH_HIT). */
export const WEAPON_USESTRENGTH_HIT_FLAGS = 0x01 | 0x08;
/** Gate of Actor::WeaponDamageBonus: WEAPON_USESTRENGTH (32) or
 * WEAPON_USESTRENGTH_DMG (64) (Actor.cpp:7676–7678; Inventory.cpp:1527/1528
 * from the raw IE_ITEM_USESTRENGTH / IE_ITEM_USESTRENGTH_DMG bits,
 * Item.h:55/57) — a different flag pair than the hit gate. */
export const WEAPON_USESTRENGTH_DMG_FLAGS = 0x01 | 0x04;

/**
 * ReadAbilityTable port (Interface.cpp:140–162): flatten a 2DA to one
 * column-major array `out[rows*column + row]`. The "fix hack" at :148–152:
 * if the first row name is not "0", its integer value `fix` is a header
 * count — the first `fix` entries of each column take the first row's value,
 * and the remaining file rows load from index `fix` on.
 * @param {object} table parsed 2DA ({rowNames, rows, columns})
 * @param {number} rows row count to materialize (e.g. MaximumAbility+1)
 */
/**
 * GetLoreBonus port (Interface.cpp:4022–4030): column 0 of lorebon.2da indexed
 * by the ability score; other columns return the -9999 sentinel. RefreshPCStats
 * adds loreBonus(INT) + loreBonus(WIS) to Modified[IE_LORE] (Actor.cpp:3108).
 */
export function loreBonus(tables, column, value) {
	if (column !== 0) return -9999; // :4027
	const max = tables?.maximumAbility ?? 25;
	const val = Math.max(0, Math.min(value, max));
	return (tables?.lorebon ?? [])[val] ?? 0;
}

/** Shape the parsed lorebon.2da into loreBonus()'s flattened column-0 table. */
export function loreModTables(parsed, maximumAbility = 25) {
	return { maximumAbility, lorebon: readAbilityTable(parsed, maximumAbility + 1) };
}

/**
 * GameData::GetBonusSpells (GameData.cpp:896–933) — the cleric/druid WIS bonus
 * priest slots per spell level (mxsplwis.2da; the 3ed mxsplbon twin is dead on
 * BG2). ability 0 / no table → the 9-zero NoBonus; else the row for the ability
 * score (the upstream indexes bonusSpells[ability−1], the row named by the stat
 * value). The table is retail data — injected via game.mxsplWis (a map of stat
 * value → per-level bonus array). The BonusSpells application (Spellbook.cpp:660)
 * needs the SlotCount/SlotCountWithBonus slot model — a follow-up.
 */
export function getBonusSpells(ability, game) {
	const noBonus = [0, 0, 0, 0, 0, 0, 0, 0, 0]; // :899 NoBonus(9, 0)
	if (!ability) return noBonus; // :900
	const table = game?.mxsplWis;
	if (!table) return noBonus; // :913 absent table
	return table[ability] ?? noBonus; // :932 bonusSpells[ability−1]
}

/** Lazy lorebon.2da load (demo ships an empty table → lore bonus silent). */
export function ensureLoreMod(game) {
	if (!game || game.loreMod || !game.tableLoader || game._loreModLoading) return;
	game._loreModLoading = true;
	(async () => {
		try {
			const lorebon = await game.tableLoader.load("lorebon");
			if (lorebon) game.loreMod = loreModTables(lorebon, game.maximumAbility ?? 25);
		} catch {
			// missing table → no lore bonus
		}
	})();
}

export function readAbilityTable(table, rows) {
	const file = [...table.rows.values()]; // file order (Map insertion order)
	const columns = table.columns.length;
	const out = new Array(columns * rows).fill(0);
	const fix =
		file.length > 0 && (table.rowNames[0]?.[0] ?? "0") !== "0"
			? Number.parseInt(table.rowNames[0], 10) || 0
			: 0;
	for (let j = 0; j < columns; j++) {
		for (let i = 0; i < fix && i < rows; i++) {
			out[rows * j + i] = Number.parseInt(file[0]?.[j] ?? "0", 10) || 0; // Interface.cpp:153
		}
		for (let i = 0; i + fix < rows; i++) {
			out[rows * j + i + fix] = Number.parseInt(file[i]?.[j] ?? "0", 10) || 0; // :159
		}
	}
	return out;
}

/**
 * GetStrengthBonus port (Interface.cpp:3955–3970). `column` 0..3
 * (TO_HIT, DAMAGE, BEND_BARS_LIFT_GATES, WEIGHT_ALLOWANCE); out-of-range →
 * -9999. value clamped [0, MaximumAbility]; value===18 (non-3ED) adds
 * strmodex[column*101 + clamp(ex,0,100)]; returns
 * strmod[column*(max+1)+value] + bonus.
 */
export function strengthBonus(tables, column, value, ex) {
	if (column < 0 || column > 3) return -9999; // Interface.cpp:3957
	const max = tables.maximumAbility;
	const val = Math.max(0, Math.min(value, max)); // :3959 Clamp
	let bonus = 0;
	if (val === 18) {
		const exClamped = Math.max(0, Math.min(ex, 100));
		bonus = (tables.strmodex ?? [])[column * 101 + exClamped] ?? 0; // :3962–3965
	}
	return (tables.strmod[column * (max + 1) + val] ?? 0) + bonus; // :3967
}

/**
 * Shape the parsed strmod/strmodex 2DAs into the strengthBonus() tables.
 * @param {{strmod?: object, strmodex?: object}} parsed parsed 2DAs
 * @param {number} maximumAbility Interface.cpp:1581 default 25 (BG2)
 */
export function strModTables(parsed, maximumAbility = 25) {
	const tables = { maximumAbility };
	if (parsed.strmod) tables.strmod = readAbilityTable(parsed.strmod, maximumAbility + 1); // Interface.cpp:99
	if (parsed.strmodex) tables.strmodex = readAbilityTable(parsed.strmodex, 101); // Interface.cpp:104
	return tables;
}

/**
 * Lazy strmod/strmodex.2da load (fire-and-forget like ensureDmgInfo,
 * dmginfo.js:110–124). GemRB loads both at interface init
 * (Interface.cpp:99/104) — synchronously, before any actor exists; area-boot
 * awaits the promise we return so the first combat tick already carries the
 * ability rows. Tests may inject `game.strMods` (strModTables shape)
 * directly.
 * @param {any} game
 * @returns {Promise<void>} resolves when the tables are ready (or skipped);
 *   awaitable readiness (audit P11), while ignoring it stays legal.
 */
export function ensureStrMods(game) {
	if (game.strMods || !game.tableLoader) return Promise.resolve();
	if (game._strModsLoading) return game._strModsLoading;
	game._strModsLoading = (async () => {
		try {
			const [strmod, strmodex] = await Promise.all([
				game.tableLoader.load("strmod"),
				game.tableLoader.load("strmodex"),
			]);
			if (strmod && strmodex) game.strMods = strModTables({ strmod, strmodex });
		} catch {
			// GemRB logs and disables the tables (:99–106); a silent miss
			// here means GetTHAbilityBonus's ability row stays 0.
		}
	})();
	return game._strModsLoading;
}

/**
 * GetDexterityBonus port (Interface.cpp:3982–3994), non-3ED branch — GemRB's
 * 3ED dexmod arm (GFFlags::RULES_3ED, :3984–3991) is dead on BG2. `column`
 * 0..2 (reaction, missile AC, AC — :3989); out-of-range → −9999; the value
 * is clamped to [0, MaximumAbility] (:3993, same read shape as
 * GetStrengthBonus :3967 minus the 18/xx table).
 */
export function dexterityBonus(tables, column, value) {
	if (column < 0 || column > 2) return -9999; // Interface.cpp:3983
	const max = tables?.maximumAbility ?? 25;
	const val = Math.max(0, Math.min(value, max)); // :3993 Clamp
	return (tables?.dexmod ?? [])[column * (max + 1) + val] ?? 0; // :3993
}

/**
 * Shape the parsed dexmod.2da into dexterityBonus()'s flattened table —
 * GemRB loads it at interface init (Interface.cpp:96
 * `dexmod(tableSize * 3)` → ReadAbilityTable :112); BG2 ships 26 rows × 3
 * columns named "0".."25", so the fix hack never fires (same disc layout as
 * strmod).
 */
export function dexModTables(parsed, maximumAbility = 25) {
	return { maximumAbility, dexmod: readAbilityTable(parsed, maximumAbility + 1) };
}

/**
 * Lazy dexmod.2da load (fire-and-forget like ensureStrMods, which it joins
 * at interface init — Interface.cpp:96). GemRB hard-fails the game-type load
 * when dexmod is missing (:96→:108); the demo KEY indexes it so it resolves
 * on the disc. `game.dexMods` stays unset until resolved — AC then carries
 * no DEX row; area-boot awaits the promise we return so that window does
 * not reach a combat tick (audit P11).
 * @param {any} game
 * @returns {Promise<void>} resolves when the table is ready (or skipped)
 */
export function ensureDexMods(game) {
	if (game.dexMods || !game.tableLoader) return Promise.resolve();
	if (game._dexModsLoading) return game._dexModsLoading;
	game._dexModsLoading = (async () => {
		try {
			const dexmod = await game.tableLoader.load("dexmod");
			if (dexmod) game.dexMods = dexModTables(dexmod, game.maximumAbility ?? 25);
		} catch {
			// GemRB would kill the load (:96–:108); the sim just carries no
			// DEX AC row — the strmod precedent.
		}
	})();
	return game._dexModsLoading;
}

/**
 * Shape a parsed hpconbon.2da into GetConstitutionBonus's flattened conmod
 * table (Interface.cpp:94 `conmod(tableSize * 5)`; :112
 * ReadAbilityTable("hpconbon", conmod, 5, tableSize)).
 */
export function hpConModTables(parsed, maximumAbility = 25) {
	return readAbilityTable(parsed, maximumAbility + 1);
}

/**
 * Lazy hpconbon.2da load (fire-and-forget like ensureStrMods). GemRB loads
 * it at interface init (Interface.cpp:112) and fails the game-type load when
 * it is missing; the BG2 demo extraction ships no such table, so `game.hpConMod`
 * simply stays unset — constitution regen is silent on the disc (the banter
 * precedent). Tests may inject `game.hpConMod` (hpConModTables shape) directly.
 */
export function ensureHpConMod(game) {
	if (!game || game.hpConMod || !game.tableLoader || game._hpConModLoading) return;
	game._hpConModLoading = true;
	(async () => {
		try {
			const hpconbon = await game.tableLoader.load("hpconbon");
			if (hpconbon) game.hpConMod = hpConModTables(hpconbon, game.maximumAbility ?? 25);
		} catch {
			// GemRB kills the game-type load on the miss (:112–114); the sim
			// just carries no constitution regen.
		}
	})();
}
