// Character generation for the default player character.
//
// There is no CharGen port here (deviation, decisions.md 2026-11-08): GemRB
// runs the whole character-creation flow as Python GUI scripts
// (scripts/CharGen.py, ~2600 lines of GUI-state-machine) and BG2's numbers
// come from dozens of 2DA tables (XPTABLES, CLABTHF, CONMOD, ALABOTH…),
// most of which are absent or GUI-only for our purposes. What we port is the
// *statistical shape* of a level-1 BG2 thief, pseudo-randomized with the
// game RNG stream (createRng/roll, rng.js) so runs are reproducible from a
// seed:
//
//  • abilities: 3d6, six times, in order — the classic method (CharGen.py's
//    "Roll" button), no rerolls/tomes;
//  • class: thief — THAC0 20 at level 1 (all BG2 classes except mage/priest
//    start at 20; XPTABLES row thief), thief HP die d6 (CLABTHF hit die),
//    ONE attack per round (IE_NUM_ATTACKS default), base AC 10;
//  • CON bonus omitted: CONMOD.2DA is not on the demo disc, so constitution
//    never modifies HP (documented deviation, same one the synthetic PC had);
//  • thieving: the ~30 skill points a fresh thief spreads (CLABTHF starting
//    values are fixed per skill; we pseudo-randomize the spread instead —
//    "psuedorandomzied stats" per the user request);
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
//    amulet AMUL01) — BG2's "one of everything" thief kit, not the
//    CLABTHF-starting-items table (not ported).
//
// SPDX-License-Identifier: GPL-2.0-or-later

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
 * Generate the default player character. Deterministic per RNG state.
 * @param {{ rng: () => number }} ctx rng is the game RNG stream (createRng)
 * @returns {{ name: string, animId: number, colors: number[], sex: number,
 *   stats: Record<string, number>, thieving: Record<string, number>,
 *   hpMax: number, ac: number, thac0: number, numAttacks: number,
 *   level: number, xp: number, gold: number, class: string,
 *   items: { resref: string, count: number }[] }}
 */
export function makeDefaultPC({ rng }) {
	// Abilities in CRE offset order (str, dex, con, int, wis, cha).
	const stats = {
		strength: d36(rng),
		dexterity: d36(rng),
		constitution: d36(rng),
		intelligence: d36(rng),
		wisdom: d36(rng),
		charisma: d36(rng),
	};
	// Thief-ish bias where the class cares (deviation: no reroll rule).
	stats.dexterity = Math.min(18, stats.dexterity + 1);

	// Thieving points: ~30 spread pseudo-randomly over the four skills.
	const points = 26 + roll(rng, 1, 6, 0); // 27..32 (roll adds dice, not sides)
	const thieving = { lockpicking: 1, traps: 1, pickpocket: 1, luck: 0 };
	let left = points - 3;
	/** @type {("lockpicking" | "traps" | "pickpocket" | "luck")[]} */
	const order = ["lockpicking", "traps", "pickpocket", "luck"];
	for (let i = 0; i < order.length; i++) {
		const k = order[i];
		const give = i === order.length - 1 ? Math.floor(left / 2) : roll(rng, 1, left, 0);
		thieving[k] += give;
		left -= give;
	}
	thieving.luck += Math.max(0, left); // whatever remains feeds luck

	// HP: thief d6 hit die (CLABTHF); no CON modifier (CONMOD.2DA absent).
	const hpMax = Math.max(1, roll(rng, 1, 6, 0));

	// Look: body + the 7 paperdoll color bytes, sampled inside the range
	// that resolves against MPALETTE.BMP gradients (header note).
	const body = roll(rng, 1, PC_ANIM_IDS.length, 0) - 1; // 0|1
	const colors = COLOR_SLOTS.map(() => roll(rng, 1, 16, 0) - 1);

	const pc = {
		name: NAMES[roll(rng, 1, NAMES.length, 0) - 1],
		animId: PC_ANIM_IDS[body],
		sex: body, // CRE IE_SEX: 0 male 1 female — mirrors the body pick
		colors,
		stats,
		thieving,
		hpMax,
		ac: 10,
		thac0: 20,
		// Doubled-encoding form (CREImporter.cpp:1302–1305): a fresh 1.0-APR
		// fighter is raw byte 1, which the import fold turns into 2 — steady
		// 1 swing/round in combat.js attacksPerRound (Actor.cpp:6826–6833).
		numAttacks: 2,
		level: 1,
		xp: 0,
		gold: 20 + roll(rng, 1, 30, 0),
		class: "thief",
		items: [
			{ resref: "SW1H01", count: 1 }, // longsword
			{ resref: "LEAT01", count: 1 }, // leather armor
			{ resref: "AMUL01", count: 1 }, // protection amulet
			{ resref: "POTN54", count: 2 }, // healing potion
			{ resref: "MISC01", count: 3 }, // lockpicks (thief kit)
		],
	};
	info(
		"Chargen",
		"generated PC {} ({} hp, {} gold, thieving {})",
		pc.name,
		pc.hpMax,
		pc.gold,
		JSON.stringify(pc.thieving),
	);
	return pc;
}
