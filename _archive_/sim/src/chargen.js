// Character generation for the default player character.
//
// There is no CharGen port here (deviation, decisions.md 2026-11-08): GemRB
// runs the whole character-creation flow as Python GUI scripts
// (scripts/CharGen.py, ~2600 lines of GUI-state-machine). Since round 83 we
// do port the *numeric laws* those scripts apply — see levelup.js for the
// THAC0.2da / hpclass+HPWAR-style tables / strtgold.2da rules (LUCommon.py,
// CharGenEnd.py cites live there) — and load them from the disc through the
// game's tableLoader. What remains a documented statistical deviation is the
// *selection* around those laws:
//
//  • class: fighter / thief / mage chosen uniformly (BG2 chargen asks the
//    player); level 3–5 rolled (BG2 SoA starts at level 1 — user request
//    2026-11-10 for a character whose fighting/thieving/spellcasting can be
//    tested; xp stays 0, no XP engine);
//  • abilities: 3d6 six times in order — the classic method (CharGen.py's
//    "Roll" button) — plus a +2 to the class's prime ability (fighter STR,
//    thief DEX, mage INT) so the trained paths are exercisable; no
//    rerolls/tomes/ability tables (ABILITY.2DA not ported);
//  • CON bonus omitted: CONMOD.2DA is not on the demo disc, so constitution
//    never modifies HP (documented deviation);
//  • thieving: thief only. No per-level thieving table has any consumer in
//    GemRB (engine + GUIScripts dug 2026-11-10: only IWD2's THIEFSKILL
//    column is read, Actor.cpp:1726; BG2 gains ride CLAB columns into
//    THIEFSKILL via GUICommon.AddClassAbilities, GUICommon.py:159) — we
//    pseudo-randomize a spread scaled with level, cap 95;
//  • spells: mage knows KEY-verified resrefs (SPWI112 Magic Missile from
//    level 3, SPWI212 Web from level 5). Upstream learns these from the
//    CLAB<class> ABILITIES column, GA_ prefixed cells →
//    Spellbook.LearnSpell innate (GUICommon.py:137–197); CLABMAGE.2DA is
//    not on the demo KEY, so the list is a hardcoded fallback — deviation;
//  • look: animId from the two human paperdoll bodies verified on the demo
//    disc AVATARS.2DA — 0x6100 (CHMB1, male) and 0x6110 (CHFB1, female) —
//    and the 7 color bytes in paperdoll order [metal, minor, major, skin,
//    leather, armor, hair] (Charcolors.txt / CharAnimations.cpp:2930–2986)
//    sampled 0..15, the range that actually resolves against MPALETTE.BMP's
//    ~17 gradient rows (paperdoll.js paletteAt clamps higher indices to 0 —
//    real CREs like DSTHIEF store out-of-range indices and rely on that
//    clamping, Interface.h:400);
//  • gear: starting equipment resrefs verified present on the demo disc
//    (longsword SW1H01, leather armor LEAT01, potion POTN54, pick MISC01,
//    amulet AMUL01) — a "one of everything" kit per class, not the
//    CLAB<class> starting-items column (not ported);
//  • numAttacks stays 2: CharGenEnd.py:23 writes IE_NUMBEROFATTACKS=2 (the
//    doubled encoding's 1.0 APR, CREImporter.cpp:1302–1305) and BG2 never
//    raises it per level (the proficiency system is dead there).
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { goldForClass, hpTableName, maxHpAtLevel, thac0AtLevel } from "./levelup.js";
import { info } from "./log.js";
import { roll } from "./rng.js";

/** Paperdoll body-color slot order (CharAnimations.cpp:2930–2986). */
export const COLOR_SLOTS = Object.freeze([
	"metal",
	"minor",
	"major",
	"skin",
	"leather",
	"armor",
	"hair",
]);

/** Human paperdoll bodies verified on the demo disc's AVATARS.2DA (TYPE 0,
 * PALETTE 0 → setupPaperdollPalette path; CHMB1/CHFB1 resolve +G1). */
export const PC_ANIM_IDS = Object.freeze([0x6100, 0x6110]); // male CHMB1, female CHFB1

/** The three classes chargen rolls among. Row names match THAC0.2da,
 * hpclass.2da and strtgold.2da on the demo disc. */
export const CHARGEN_CLASSES = Object.freeze(["FIGHTER", "THIEF", "MAGE"]);

/** hpclass.2da TABLE fallbacks from GemRB's vendored bg2 table
 * (unhardcoded/bg2/hpclass.2da:2,9–10) — used only when hpclass.2da itself
 * is absent; all three resrefs are KEY-verified on the demo disc. */
const HP_TABLE_NAMES = Object.freeze({ FIGHTER: "HPWAR", THIEF: "HPROC", MAGE: "HPWIZ" });
// The demo disc ships the thief table as HPROG (GemRB's own vendor row says
// HPROC — the row names differ between the engine's fallback and the disc).
const HP_TABLE_DEMO_ALIASES = Object.freeze({ THIEF: "HPROG" });

/** Real THAC0.2da progressions (rows dumped from the demo disc,
 * 2026-11-10) continued by formula: FIGHTER −1/level, THIEF −1 per 2
 * levels, MAGE −1 per 3. Floor 1. Used only when THAC0.2DA is absent. */
function fallbackThac0(cls, level) {
	const step =
		cls === "FIGHTER"
			? level - 1
			: cls === "THIEF"
				? Math.floor((level - 1) / 2)
				: Math.floor((level - 1) / 3);
	return Math.max(1, 20 - step);
}

/** Per-level hit die of the real HP tables (HPWAR 10d1… HPROG 6d1… HPWIZ
 * 4d1…, dumped from the demo disc 2026-11-10). Used when the tables miss. */
const HP_DICE = Object.freeze({ FIGHTER: 10, THIEF: 6, MAGE: 4 });

/** Real strtgold.2da rows: FIGHTER 5d4×10, THIEF 2d6×10, MAGE (1d4+1)×10
 * (CharGenEnd.py:56–66 form). Used when the table misses. */
function fallbackGold(cls, rng) {
	if (cls === "FIGHTER") return roll(rng, 5, 4, 0) * 10;
	if (cls === "THIEF") return roll(rng, 2, 6, 0) * 10;
	return roll(rng, 1, 4, 1) * 10;
}

/** Mage known spells: KEY-verified resrefs (SPWI112 Magic Missile,
 * SPWI212 Web). Upstream law is CLAB ABILITIES GA_ cells → LearnSpell
 * (GUICommon.py:137–197); CLABMAGE.2DA is not on the demo KEY. */
function mageSpells(level) {
	const spells = ["SPWI112"]; // 1st level spell — always known
	if (level >= 5) spells.push("SPWI212"); // 2nd level spell — at mage L5
	return spells;
}

/**
 * Preload the chargen tables through the game's lazy 2DA loader
 * (sim/dialog.js createTableLoader — GemRB's gamedata->LoadTable analogue).
 * Missing tables come back as holes; makeDefaultPC falls back per table.
 * @param {{ load: (resRef: string) => Promise<object|null> }} loader
 * @returns {Promise<{thaco: object|null, hpclass: object|null, strtgold: object|null, hp: Record<string, object>}>}
 */
export async function loadChargenTables(loader) {
	if (!loader) return null;
	const [thaco, hpclass, strtgold] = await Promise.all([
		loader.load("thac0"),
		loader.load("hpclass"),
		loader.load("strtgold"),
	]);
	/** @type {Record<string, object>} */
	const hp = {};
	for (const cls of CHARGEN_CLASSES) {
		const name = hpTableName(hpclass, cls) ?? HP_TABLE_NAMES[cls];
		if (!name) continue;
		let table = await loader.load(name);
		if (!table && HP_TABLE_DEMO_ALIASES[cls]) table = await loader.load(HP_TABLE_DEMO_ALIASES[cls]);
		if (table) hp[cls] = table;
	}
	return { thaco, hpclass, strtgold, hp };
}

const NAMES = Object.freeze([
	"Aelin",
	"Briac",
	"Corin",
	"Dolwen",
	"Emrak",
	"Faron",
	"Gwendolyn",
	"Haskar",
	"Ilsa",
	"Jarek",
	"Kerri",
	"Lothar",
	"Maeve",
	"Neram",
	"Ondrel",
	"Perrin",
]);

/** roll 3d6 (the classic method). */
const d36 = (rng) => roll(rng, 3, 6, 0);

/**
 * Generate the default player character: a random fighter / thief / mage at
 * level 3–5, numbers from the real disc tables when the host supplies them
 * (loadChargenTables), else from constants proven equal to the real rows.
 * Deterministic per RNG state.
 * @param {{ rng: () => number, tables?: {thaco?: object|null, hp?: Record<string, object|null>, strtgold?: object|null} | null }} ctx
 *   rng is the game RNG stream (createRng); tables optional
 * @returns {{ name: string, animId: number, colors: number[], sex: number,
 *   stats: Record<string, number>, thieving: Record<string, number>,
 *   hpMax: number, ac: number, thac0: number, numAttacks: number,
 *   level: number, xp: number, gold: number, class: string,
 *   spells: string[], items: { resref: string, count: number }[] }}
 */
export function makeDefaultPC({ rng, tables = null }) {
	const cls = CHARGEN_CLASSES[roll(rng, 1, CHARGEN_CLASSES.length, 0) - 1];
	const level = 3 + roll(rng, 1, 3, 0) - 1; // 3..5 (deviation: BG2 starts at 1)

	// Abilities in CRE offset order (str, dex, con, int, wis, cha).
	const stats = {
		strength: d36(rng),
		dexterity: d36(rng),
		constitution: d36(rng),
		intelligence: d36(rng),
		wisdom: d36(rng),
		charisma: d36(rng),
	};
	// Prime-ability nudge where the class cares (deviation: no reroll rule).
	if (cls === "FIGHTER") stats.strength += 2;
	else if (cls === "THIEF") stats.dexterity += 2;
	else stats.intelligence += 2;
	stats.dexterity = Math.min(18, stats.dexterity); // 18/xx cap stays at 18

	// Thieving: thief only. Budget scales with level (documented deviation —
	// no per-level thieving table has a consumer in GemRB for BG2; dug
	// 2026-11-10: engine reads THIEFSKILL only for IWD2, Actor.cpp:1726).
	const thieving = { lockpicking: 0, traps: 0, pickpocket: 0, luck: 0 };
	if (cls === "THIEF") {
		const points = 26 + roll(rng, 1, 6, 0) + (level - 1) * 8; // 27..32 at L1 + 8/level
		const order = ["lockpicking", "traps", "pickpocket", "luck"];
		let left = Math.max(0, points - 3);
		for (let i = 0; i < order.length; i++) {
			const k = order[i];
			// never overshoot the budget: roll(1, max(1,left)) would still
			// return ≥1 at left=0 and drive luck negative via floor(−1/2)
			const give =
				i === order.length - 1
					? Math.floor(Math.max(0, left) / 2)
					: left > 0
						? Math.min(95, roll(rng, 1, left, 0))
						: 0;
			thieving[k] += give;
			left -= give;
		}
		thieving.luck += Math.max(0, left); // whatever remains feeds luck
	}

	// Numbers from the real tables, level-indexed per levelup.js law.
	const hpMax = maxHpAtLevel(tables?.hp?.[cls] ?? null, level) ?? HP_DICE[cls] * level;
	const thac0 = thac0AtLevel(tables?.thaco ?? null, cls, level) ?? fallbackThac0(cls, level);
	const gold = goldForClass(tables?.strtgold ?? null, cls, rng) ?? fallbackGold(cls, rng);

	// Look: body + the 7 paperdoll color bytes, sampled inside the range
	// that resolves against MPALETTE.BMP gradients (header note).
	const body = roll(rng, 1, PC_ANIM_IDS.length, 0) - 1; // 0|1
	const colors = COLOR_SLOTS.map(() => roll(rng, 1, 16, 0) - 1);

	const items = [
		{ resref: "POTN54", count: 2 },
		{ resref: "AMUL01", count: 1 },
	]; // everyone: healing + protection
	if (cls === "FIGHTER")
		items.unshift({ resref: "SW1H01", count: 1 }, { resref: "LEAT01", count: 1 });
	else if (cls === "THIEF")
		items.unshift(
			{ resref: "SW1H01", count: 1 },
			{ resref: "LEAT01", count: 1 },
			{ resref: "MISC01", count: 3 },
		);
	else items.unshift({ resref: "SW1H01", count: 1 }); // mage: the sword is a hand-me-down, not a plan

	const pc = {
		name: NAMES[roll(rng, 1, NAMES.length, 0) - 1],
		animId: PC_ANIM_IDS[body],
		sex: body, // CRE IE_SEX: 0 male 1 female — mirrors the body pick
		colors,
		stats,
		thieving,
		hpMax,
		ac: 10,
		thac0,
		// Doubled-encoding form (CREImporter.cpp:1302–1305): a fresh 1.0-APR
		// character is raw byte 1, which the import fold turns into 2 — steady
		// 1 swing/round in combat.js attacksPerRound (Actor.cpp:6826–6833).
		// CharGenEnd.py:23 sets exactly this at chargen, for every class.
		numAttacks: 2,
		level,
		xp: 0, // level authored directly (no XP engine; deviation)
		gold,
		class: cls.toLowerCase(),
		spells: cls === "MAGE" ? mageSpells(level) : [],
		items,
	};
	info(
		"Chargen",
		"generated PC {} ({} lvl {} hp {} thac0 {} gold {} spells {})",
		pc.name,
		pc.class,
		pc.level,
		pc.hpMax,
		pc.thac0,
		pc.gold,
		pc.spells.join(","),
	);
	return pc;
}
