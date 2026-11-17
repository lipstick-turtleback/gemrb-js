// Feats — port of GemRB `includes/ie_feats.h` (the Feat enum) +
// `core/Scriptable/Actor.cpp` HasFeat/SetFeat. Feats are a 96-bit bitfield spread
// across three stats (IE_FEATS1/2/3 = 131/132/133); feat N lives in word N>>5,
// bit N&31. The enum is alphabetical (ie_feats.h:12–90), count = 96.
// SPDX-License-Identifier: GPL-2.0-or-later

import { STAT } from "./stats.js";

/** Feat enum (ie_feats.h:12–90), alphabetical, 0-indexed; count = 96. */
export const FEAT = Object.freeze({
	AegisOfRime: 0,
	Ambidexterity: 1,
	AquaMortis: 2,
	ArmourProficiency: 3,
	ArmoredArcana: 4,
	ArterialStrike: 5,
	BlindFight: 6,
	Bullheaded: 7,
	Cleave: 8,
	CombatCasting: 9,
	CourteousMagocracy: 10,
	CripplingStrike: 11,
	Dash: 12,
	DeflectArrows: 13,
	DirtyFighting: 14,
	Discipline: 15,
	Dodge: 16,
	EnvenomWeapon: 17,
	ExoticBastard: 18,
	Expertise: 19,
	ExtraRage: 20,
	ExtraShapeshifting: 21,
	ExtraSmiting: 22,
	ExtraTurning: 23,
	Fiendslayer: 24,
	Forester: 25,
	GreatFortitude: 26,
	Hamstring: 27,
	HereticsBane: 28,
	HeroicInspiration: 29,
	ImprovedCritical: 30,
	ImprovedEvasion: 31,
	ImprovedInitiative: 32,
	ImprovedTurning: 33,
	IronWill: 34,
	LightningReflexes: 35,
	LingeringSong: 36,
	LuckOfHeroes: 37,
	MartialAxe: 38,
	MartialBow: 39,
	MartialFlail: 40,
	MartialGreatsword: 41,
	MartialHammer: 42,
	MartialLargesword: 43,
	MartialPolearm: 44,
	MaximizedAttacks: 45,
	MercantileBackground: 46,
	PowerAttack: 47,
	PreciseShot: 48,
	RapidShot: 49,
	ResistPoison: 50,
	ScionOfStorms: 51,
	ShieldProf: 52,
	SimpleCrossbow: 53,
	SimpleMace: 54,
	SimpleMissile: 55,
	SimpleQuarterstaff: 56,
	SimpleSmallblade: 57,
	SlipperyMind: 58,
	SnakeBlood: 59,
	SpellFocusEnchant: 60,
	SpellFocusEvocation: 61,
	SpellFocusNecromancy: 62,
	SpellFocusTransmute: 63,
	SpellPenetration: 64,
	SpiritOfFlame: 65,
	StrongBack: 66,
	StunningFist: 67,
	SubvocalCasting: 68,
	Toughness: 69,
	TwoWeaponFighting: 70,
	WeaponFinesse: 71,
	WildshapeBoar: 72,
	WildshapePanther: 73,
	WildshapeShambler: 74,
	count: 96, // 3 * 32 bits
});

const FEAT_WORDS = [STAT.FEATS1, STAT.FEATS2, STAT.FEATS3];

/**
 * Actor::HasFeat (Actor.cpp) — feat >= count → false; the feat bit lives in
 * BaseStats[IE_FEATS1 + (feat >> 5)], bit (feat & 31). Reads the BASE stat (the
 * upstream reads BaseStats, not Modified).
 */
export function hasFeat(actor, feat) {
	if (feat >= FEAT.count) return false;
	const pos = FEAT_WORDS[feat >> 5];
	const bit = 1 << (feat & 31);
	return ((actor.stats?.getBase(pos) ?? 0) & bit) !== 0;
}

/**
 * Actor::SetFeat — set/clear the feat bit in the base stat word. The host/CRE
 * loader uses this to mount a creature's feats; tests use it to arm a feat.
 */
export function setFeat(actor, feat, on = true) {
	if (feat >= FEAT.count || !actor.stats) return;
	const pos = FEAT_WORDS[feat >> 5];
	const bit = 1 << (feat & 31);
	const cur = actor.stats.getBase(pos) ?? 0;
	actor.stats.setBase(pos, on ? cur | bit : cur & ~bit);
}
