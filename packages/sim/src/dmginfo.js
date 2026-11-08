// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Damage-type table + weapon-header → damage-bit conversion.
 *
 * - Interface::ReadDamageTypeTable (core/Interface.cpp:937–952) builds
 *   `core->DamageInfoMap`, keyed by the damage-bit VALUE, from GemRB's own
 *   `dmginfo.2da` (engine table, not a disc file — vendored under
 *   packages/core/src/data/unhardcoded/shared.js, so it is present even on
 *   the BG2 demo install; see docs/engine/decisions.md 2026-11-09).
 * - Actor::ConvertDamageType (Scriptable/Actor.cpp:4729–4782) maps an ITM
 *   extended-header damage type to the damage bits carried in fx_damage
 *   Parameter2>>16 and used for the DamageInfoMap lookup.
 * - The consumer law (percentage reduction inside Actor::Damage) lives in
 *   spells.js damageActor / docs/engine/specs/stat-mods.md.
 */
import { STAT } from "./stats.js";

/**
 * Damage bits as carried in fx_damage Parameter2>>16 (includes/damages.h
 * :12–31). The IWD2-only aliases collapse into their BG2 twins:
 * DAMAGE_PIERCINGMISSILE == MAGICFIRE (:22–23), DAMAGE_CRUSHINGMISSILE ==
 * MAGICCOLD (:24–25).
 */
export const DAMAGE_TYPE = Object.freeze({
	CRUSHING: 0, // damages.h:12
	ACID: 1, // :13
	COLD: 2, // :14
	ELECTRICITY: 4, // :15
	FIRE: 8, // :16
	PIERCING: 0x10, // :17
	POISON: 0x20, // :18
	MAGIC: 0x40, // :19
	MISSILE: 0x80, // :20
	SLASHING: 0x100, // :21
	MAGICFIRE: 0x200, // :22 (alias PIERCINGMISSILE, IWD2)
	MAGICCOLD: 0x400, // :24 (alias CRUSHINGMISSILE, IWD2)
	STUNNING: 0x800, // :26
	SOULEATER: 0x1000, // :27 (IWD2)
	DISEASE: 0x4000, // :29 (IWD2)
	CHUNKING: 0x8000, // :31
});

/**
 * The `TranslateStat` call of Interface.cpp:945 — GemRB resolves the
 * RESIST_STAT name against its `statids` StaticFlags table. Deviation:
 * the thirteen names dmginfo.2da actually ships are hardcoded here with
 * their ie_stats.h slots; anything else — including the literal `0` of
 * the stun/souleater/disease/chunking rows — resolves to 0, which is what
 * GemRB's unknown-name fallback yields too, and HandleDamageTypeMods's
 * `if (!it->second.resist_stat) return 0` (Actor.cpp:7825–7826) then skips
 * slot 0. Same outcome.
 */
const RESIST_STAT_BY_NAME = Object.freeze({
	RESISTACID: STAT.RESISTACID, // ie_stats.h:237
	RESISTCOLD: STAT.RESISTCOLD, // :235
	RESISTELECTRICITY: STAT.RESISTELECTRICITY, // :236
	RESISTFIRE: STAT.RESISTFIRE, // :234
	RESISTMAGIC: STAT.RESISTMAGIC, // :238
	RESISTMAGICFIRE: STAT.RESISTMAGICFIRE, // :239
	RESISTMAGICCOLD: STAT.RESISTMAGICCOLD, // :240
	RESISTMISSILE: STAT.RESISTMISSILE, // :244
	RESISTSLASHING: STAT.RESISTSLASHING, // :241
	RESISTCRUSHING: STAT.RESISTCRUSHING, // :242
	RESISTPIERCING: STAT.RESISTPIERCING, // :243
	RESISTPOISON: STAT.RESISTPOISON, // :298
	MAGICDAMAGERESISTANCE: STAT.MAGICDAMAGERESISTANCE, // :297
});

/**
 * parseDamageInfoTable — the ReadDamageTypeTable loop (Interface.cpp:
 * 941–950). GemRB's multimap<ieDword, DamageInfoStruct> becomes a Map
 * keyed by the damage bit; the VALUE cell parses base-16 (`strtounsigned`
 * with base 16, :946 — the table writes `0x10` style). The STRREF cell
 * (`HCStrings(QueryFieldUnsigned<uint16_t>)`, :944) stays a raw string id:
 * the display-name lookup belongs to the TLK/string-store seam on the host
 * and nothing consumes it yet. IWDMOD/REDUCTION/CHUNKING (:947–949) are
 * IWD2-only fields for us (HandleDamageTypeMods's `third` branch
 * :7830–7846 is dead on BG2), kept only for the chunking note in
 * Actor::Damage's chunky-death block (:4422–4430, unported).
 * @param {import("@grb/core").Table2da} table
 * @returns {Map<number, {strref: number, resistStat: number}>}
 */
export function parseDamageInfoTable(table) {
	const map = new Map();
	for (const rowName of table.rowNames) {
		const value = Number.parseInt(table.getField(rowName, "VALUE"), 16);
		if (Number.isNaN(value)) continue; // GemRB's strtounsigned would log; rows never do this
		map.set(value, {
			strref: Number.parseInt(table.getField(rowName, "LOWER"), 10) || 0, // :944
			// :945 TranslateStat(...). GemRB keys the map by value after
			// emplace; damage-bit keys are unique, so Map.set cannot mask a
			// duplicate the way multimap::find-first-wins would.
			resistStat: RESIST_STAT_BY_NAME[table.getField(rowName, "RESIST_STAT").toUpperCase()] ?? 0,
		});
	}
	return map;
}

/**
 * Lazy dmginfo.2da load (fire-and-forget like the banter tables,
 * banter.js ensureBanterTables). GemRB loads the map once at interface
 * init (Interface::Init → ReadDamageTypeTable), before any actor exists;
 * here it rides the async scheduler, so a hit landing before the table
 * resolves takes no reduction — the deviation documented at the
 * damageActor call site. Hosts and tests may inject `game.dmgInfo`
 * (damage bit → {resistStat}) directly instead.
 * @param {any} game
 */
export function ensureDmgInfo(game) {
	if (game.dmgInfo || !game.tableLoader || game._dmgInfoLoading) return;
	game._dmgInfoLoading = true;
	(async () => {
		try {
			// Interface.cpp:938: gamedata->LoadTable("dmginfo")
			const table = await game.tableLoader.load("dmginfo");
			if (table) game.dmgInfo = parseDamageInfoTable(table);
		} catch {
			// GemRB logs and returns false (:939–940); an empty map then
			// answers every hit with the "Unhandled damagetype" error.
			// Our scheduler miss is silent and damageActor logs once.
		}
	})();
}

/**
 * Actor::ConvertDamageType (Actor.cpp:4729–4782): ITM extended-header
 * damage type → damage bits. The resistance-driven flips for headers
 * 6/7/8 are live here (they feed both the fx_damage Parameter2 and the
 * per-damage-type AC lookup in GetDefense, Actor.cpp:7223/7257).
 * @param {number} headerDamageType the extended header's damageType field
 * @param {any} target the actor whose resists drive the flips
 * @param {Map<number, {resistStat: number}>|null|undefined} dmgInfo
 */
export function convertDamageType(headerDamageType, target, dmgInfo) {
	// getResistance lambda :4731–4737 — map miss → 0, else
	// static_cast<signed>(GetSafeStat(row->resist_stat)). A row whose
	// resistStat is 0 contributes 0 exactly like GemRB's GetSafeStat(0).
	const getResistance = (dmgType) => {
		const row = dmgInfo?.get(dmgType);
		if (!row?.resistStat || !target?.stats) return 0;
		return target.stats.getSafeStat(row.resistStat) | 0;
	};
	let dmgType = DAMAGE_TYPE.CRUSHING; // :4739
	switch (headerDamageType) {
		case 1:
			dmgType = DAMAGE_TYPE.PIERCING; // :4741
			break;
		case 3:
			dmgType = DAMAGE_TYPE.SLASHING; // :4744
			break;
		case 4:
			// :4747–4752 — `third` (IWD2) would pick PIERCINGMISSILE, the
			// MAGICFIRE alias; BG2 takes DAMAGE_MISSILE.
			dmgType = DAMAGE_TYPE.MISSILE;
			break;
		case 5:
			dmgType = DAMAGE_TYPE.STUNNING; // :4754
			break;
		case 6:
			// :4757–4760 — crushing, unless piercing resists better.
			if (getResistance(DAMAGE_TYPE.CRUSHING) > getResistance(DAMAGE_TYPE.PIERCING)) {
				dmgType = DAMAGE_TYPE.PIERCING;
			}
			break;
		case 7:
			// :4762–4766 — slashing, but pierced when the slash resist
			// outranks piercing.
			dmgType = DAMAGE_TYPE.SLASHING;
			if (getResistance(DAMAGE_TYPE.SLASHING) > getResistance(DAMAGE_TYPE.PIERCING)) {
				dmgType = DAMAGE_TYPE.PIERCING;
			}
			break;
		case 8:
			// :4768–4771 — crushing, but slashed when the slash resist
			// trails crushing.
			if (getResistance(DAMAGE_TYPE.CRUSHING) > getResistance(DAMAGE_TYPE.SLASHING)) {
				dmgType = DAMAGE_TYPE.SLASHING;
			}
			break;
		case 9:
			// :4773–4774 — IWD2 DAMAGE_CRUSHINGMISSILE 0x400; in BG2's
			// damages.h that bit is the MAGICCOLD alias (:24–25), so it is
			// carried through and the dmginfo 0x400 row answers.
			dmgType = DAMAGE_TYPE.MAGICCOLD;
			break;
		default:
			break; // :4776–4778 — header 2 and unknowns stay crushing
	}
	return dmgType;
}
