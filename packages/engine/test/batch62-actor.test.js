// Actor getter tests — port of GemRB core/Scriptable/Actor.cpp (round 495).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { skillStatsTable } from "../src/core/Scriptable/Actor.js";
import { Actor, GameData, GFFlags, IE, IE_INV_ITEM, Inventory, raceID2Name } from "../src/index.js";

test("GetHighestLevel max of warrior levels (Actor.cpp:2469–2477)", () => {
	const a = new Actor();
	a.BaseStats[IE.IE_LEVEL] = 3;
	a.BaseStats[IE.IE_LEVEL2] = 7;
	a.BaseStats[IE.IE_LEVEL3] = 5;
	assert.equal(a.getHighestLevel(), 7);
});

test("GetSubRace race/subrace mangling (Actor.cpp:2479–2489)", () => {
	const a = new Actor();
	a.Modified[IE.IE_RACE] = 2;
	assert.equal(a.getSubRace(), 2, "non-IWD2 plain race");
	a.third = true;
	a.Modified[IE.IE_SUBRACE] = 3;
	assert.equal(a.getSubRace(), (2 << 16) | 3, "IWD2 mangled");
	a.Modified[IE.IE_SUBRACE] = 0;
	assert.equal(a.getSubRace(), 2, "no subrace → plain");
});

test("GetCGGender illusionary master lookup (Actor.cpp:2491–2501)", () => {
	const a = new Actor();
	a.Modified[IE.IE_SEX] = 1;
	assert.equal(a.getCGGender(), 1);
	a.Modified[IE.IE_SEX] = IE.SEX_ILLUSION;
	a.Modified[IE.IE_PUPPETMASTERID] = 42;
	a.services = {
		game: { getActorByGlobalID: (id) => (id === 42 ? { Modified: { [IE.IE_SEX]: 2 } } : null) },
	};
	assert.equal(a.getCGGender(), 2, "master gender");
});

test("GetSkillStat skill table lookup (Actor.cpp:2503–2507)", () => {
	// `skillstats` is the InitActorTables file-static (Actor.cpp:72–73, 2168–2190), i.e. the
	// module table — the instance field this test used to set was never assigned by any code
	// (wave-14 S1-02).
	const a = new Actor();
	const saved = skillStatsTable.slice();
	try {
		assert.equal(a.getSkillStat(0), -1, "empty table");
		skillStatsTable.push([IE.IE_STR], [IE.IE_DEX]);
		assert.equal(a.getSkillStat(0), IE.IE_STR);
		assert.equal(a.getSkillStat(1), IE.IE_DEX);
		assert.equal(a.getSkillStat(5), -1, "out of range");
	} finally {
		skillStatsTable.length = 0;
		for (const row of saved) skillStatsTable.push(row);
	}
});

// ── caster level (round 496) ────────────────────────────────────────────────

test("GetBaseCasterLevel priest/wizard class resolution (Actor.cpp:2509–2537)", () => {
	const a = new Actor();
	a.services = { getClericLevel: () => 5, getMageLevel: () => 0 };
	assert.equal(a.getBaseCasterLevel(2), 5, "priest → cleric"); // IE_SPL.PRIEST
	a.services = { getClericLevel: () => 0, getDruidLevel: () => 3 };
	assert.equal(a.getBaseCasterLevel(2), 3, "priest → druid fallback");
	a.services = { getMageLevel: () => 7 };
	a.getMageLevel = () => 7;
	assert.equal(a.getBaseCasterLevel(1), 7, "wizard → mage"); // IE_SPL.WIZARD
});

test("CastingLevelBonus (Actor.cpp:5276–5294) + GetCasterLevel (Actor.cpp:5296–5300)", () => {
	const a = new Actor();
	a.Modified[IE.IE_CASTINGLEVELBONUSCLERIC] = 2;
	assert.equal(a.castingLevelBonus(5, 2), 2, "priest bonus stat");
	a.Modified[IE.IE_CASTINGLEVELBONUSMAGE] = 1;
	a.getWildMod = () => 3;
	assert.equal(a.castingLevelBonus(5, 1), 4, "wizard wildmod + stat");
	a.services = { getClericLevel: () => 5 };
	assert.equal(a.getCasterLevel(2), 7, "base 5 + bonus 2");
});

// ── proficiency / armor / spell failure (round 497) ─────────────────────────

test("GetStars proficiency mask + cap (Actor.cpp:2564–2569)", () => {
	const a = new Actor();
	a.Modified[IE.IE_PROFICIENCYBASTARDSWORD] = 5;
	assert.equal(a.getStars(IE.IE_PROFICIENCYBASTARDSWORD), 3, "capped at 3");
	a.Modified[IE.IE_PROFICIENCYBASTARDSWORD] = 2;
	assert.equal(a.getStars(IE.IE_PROFICIENCYBASTARDSWORD), 2);
	a.Modified[IE.IE_PROFICIENCYBASTARDSWORD] = 0x0a; // 0b1010 & 0x07 = 2
	assert.equal(a.getStars(IE.IE_PROFICIENCYBASTARDSWORD), 2);
});

test("GetArmorWeightClass IWD2 penalty bands (Actor.cpp:2571–2585)", () => {
	const a = new Actor();
	assert.equal(a.getArmorWeightClass(5), 0, "non-IWD2");
	a.third = true;
	a.services = { getArmorPenalty: () => 2 };
	assert.equal(a.getArmorWeightClass(5), 1);
	a.services = { getArmorPenalty: () => 5 };
	assert.equal(a.getArmorWeightClass(5), 2);
	a.services = { getArmorPenalty: () => 8 };
	assert.equal(a.getArmorWeightClass(5), 3);
});

test("GetSpellFailure domination/deaf/armor (Actor.cpp:2587–2611)", () => {
	const a = new Actor();
	a.spellStatesSize = 8;
	a.Modified[IE.IE_SPELLFAILUREMAGE] = 10;
	assert.equal(a.getSpellFailure(true), 10);
	a.spellStates = [0, 0, 1 << 8]; // SS_DOMINATION=72 → pos 2, bit 8
	assert.equal(a.getSpellFailure(true), 110, "domination +100");
	a.spellStates = [0, 1 << 6]; // SS_DEAF=38 → pos 1, bit 6
	assert.equal(a.getSpellFailure(true), 60, "deaf +50 non-IWD2");
	a.spellStates = [0, 0, 0]; // clear states for the armor-only case
	a.getTotalArmorFailure = () => 4;
	a.getFeat = () => 1;
	assert.equal(a.getSpellFailure(true), 25, "10 + (4-1)*5");
});

// ── elevation / script / dialog (round 501) ─────────────────────────────────

test("GetElevation from area height (Actor.cpp:2613–2616)", () => {
	const a = new Actor();
	assert.equal(a.getElevation(), 0, "no area");
	a.getCurrentArea = () => ({ getHeight: () => 42 });
	assert.equal(a.getElevation(), 42);
});

test("GetScript none/empty handling (Actor.cpp:2618–2629)", () => {
	const a = new Actor();
	assert.equal(a.getScript(0), "None", "no script, not empty");
	assert.equal(a.getScript(0, true), "", "empty flag");
	a.Scripts[0] = { getName: () => "none" };
	assert.equal(a.getScript(0, false, true), "", "skipNone");
	a.Scripts[0] = { getName: () => "myscript" };
	assert.equal(a.getScript(0), "myscript");
});

test("GetDialog evil/NOINT gates (Actor.cpp:2631–2648)", () => {
	const a = new Actor();
	a.Dialog = "mydialog";
	assert.equal(a.getDialog(0), "mydialog", "no flags");
	a.Modified[IE.IE_EA] = IE.EA_EVILCUTOFF;
	assert.equal(a.getDialog(1), "", "evil blocked");
	a.Modified[IE.IE_EA] = 0;
	a.InternalFlags = 32; // IF.NOINT
	a.CurrentAction = {};
	assert.equal(a.getDialog(1), "", "busy blocked");
	a.CurrentAction = null;
	assert.equal(a.getDialog(1), "mydialog", "not busy");
});

// ── number of attacks (round 502) ───────────────────────────────────────────

test("GetNumberOfAttacks non-IWD2 base + monk bonus (Actor.cpp:2650–2677)", () => {
	const a = new Actor();
	a.Modified[IE.IE_NUMBEROFATTACKS] = 2;
	assert.equal(a.getNumberOfAttacks(), 2);
	a.services = {
		inventory: { fistsEquipped: () => true },
		getMonkBonus: () => 3,
		getMonkLevel: () => 5,
	};
	assert.equal(a.getNumberOfAttacks(), 5, "2 + monk 3");
});

test("GetNumberOfAttacks IWD2 dual-wield + haste (Actor.cpp:2650–2677)", () => {
	const a = new Actor();
	a.third = true;
	a.services = { setBaseAPRandAB: () => 3, isDualWielding: () => true };
	a.Modified[IE.IE_NUMBEROFATTACKS] = 1;
	assert.equal(a.getNumberOfAttacks(), 5, "base 3 + dual 2");
	a.Modified[IE.IE_STATE_ID] = IE.STATE_HASTED;
	assert.equal(a.getNumberOfAttacks(), 7, "+ haste 2");
});

// ── dexterity / wisdom AC (round 504) ───────────────────────────────────────

test("GetDexterityAC non-IWD2 + armor cap + blind (Actor.cpp:2364–2388)", () => {
	const a = new Actor();
	a.services = { getDexterityBonus: (type, dex) => (type === 2 ? dex - 10 : 0) };
	a.Modified[IE.IE_DEX] = 16;
	assert.equal(a.getDexterityAC(), 6);
	a.third = true;
	a.getAbilityBonus = () => 5;
	a.services = { getArmorFailure: () => 3 }; // cap = 8-3 = 5
	assert.equal(a.getDexterityAC(), 5, "capped at 5");
	a.services = { getArmorFailure: () => 6 }; // cap = 2
	assert.equal(a.getDexterityAC(), 2, "capped at 2");
	a.Modified[IE.IE_STATE_ID] = IE.STATE_BLIND;
	assert.equal(a.getDexterityAC(), 0, "blind negates");
});

test("GetWisdomAC monk bonus (Actor.cpp:2390–2401)", () => {
	const a = new Actor();
	assert.equal(a.getWisdomAC(), 0, "non-IWD2");
	a.third = true;
	a.Modified[IE.IE_LEVELMONK] = 3;
	a.getAbilityBonus = () => 4;
	a.getTotalArmorFailure = () => 0;
	assert.equal(a.getWisdomAC(), 4);
	a.getTotalArmorFailure = () => 1;
	assert.equal(a.getWisdomAC(), 0, "armor negates");
});

// ── to-hit ability bonus (round 506) ────────────────────────────────────────

test("GetTHAbilityBonus strength/ranged/finesse (Actor.cpp:2403–2452)", () => {
	const a = new Actor();
	a.services = { getStrengthBonus: () => 2, getDexterityBonus: () => 3 };
	// melee with strength → negative (non-IWD2)
	a.getTHAbilityBonus(1 | 32); // WEAPON_MELEE | WEAPON_USESTRENGTH
	assert.equal(a.ToHit.boni.abilityBonus, -2);
	// ranged → dex only, str discarded
	a.getTHAbilityBonus(2); // WEAPON_RANGED
	assert.equal(a.ToHit.boni.abilityBonus, -3);
	// IWD2 → positive
	a.third = true;
	a.getAbilityBonus = (stat) => (stat === IE.IE_STR ? 4 : 5);
	a.getTHAbilityBonus(1 | 32);
	assert.equal(a.ToHit.boni.abilityBonus, 4);
});

test("GetTHAbilityBonus finesse picks higher (Actor.cpp:2414–2425)", () => {
	const a = new Actor();
	a.services = { getStrengthBonus: () => 2, getDexterityBonus: () => 5 };
	a.hasFeat = () => true; // has WeaponFinesse (HasFeat, :7177)
	a.getTHAbilityBonus(1 | 32 | 256); // MELEE | USESTRENGTH | FINESS
	assert.equal(a.ToHit.boni.abilityBonus, -5, "dex 5 > str 2, str discarded");
});

// ── to-hit roll (round 507) ─────────────────────────────────────────────────

test("GetToHit melee generic + reverse (Actor.cpp:2454–2527)", () => {
	const a = new Actor();
	a.services = { getStrengthBonus: () => 0, getDexterityBonus: () => 0 };
	a.ToHit.SetBase(10);
	a.Modified[IE.IE_MELEETOHIT] = 2;
	a.Modified[IE.IE_HITBONUS] = 1;
	// non-reverse: base 10 + melee 2 + hitbonus 1 = 13
	assert.equal(a.getToHit(1), 13);
	a.services = {
		getStrengthBonus: () => 0,
		getDexterityBonus: () => 0,
		isReverseToHit: () => true,
	};
	assert.equal(a.getToHit(1), 7, "reverse negates generic: base 10 - 3");
});

test("WTH-3: stored attack penalties stay signed for BAB and THAC0 (Actor.cpp:7095–7105,7134–7142)", () => {
	for (const reverse of [false, true]) {
		const a = new Actor({ isReverseToHit: () => reverse });
		a.ToHit.SetBase(10);
		a.Modified[IE.IE_MELEETOHIT] = 0xfffffffe;
		a.Modified[IE.IE_HITBONUS] = 0xffffffff;
		assert.equal(a.getToHit(1), reverse ? 13 : 7);
	}
});

test("GetToHit +4 vs ranged target while meleeing (Actor.cpp:2478–2481)", () => {
	const a = new Actor();
	a.services = { getStrengthBonus: () => 0, getDexterityBonus: () => 0 };
	a.ToHit.SetBase(0);
	const target = { weaponInfo: [{ wflags: 2 }], usedLeftHand: 0, meleePenalty: () => 0 };
	a.meleePenalty = () => 0;
	assert.equal(a.getToHit(1, target), 4, "melee vs ranged +4");
	// BOWTARGET-1: the off hand gets it as well; upstream asked for the target's other hand.
	a.usedLeftHand = true;
	assert.equal(a.getToHit(1, target), 4, "off hand vs ranged +4");
});

// ── melee penalty / racial enemy (round 508) ────────────────────────────────

test("MeleePenalty monk/fists (Actor.cpp:2529–2534)", () => {
	const a = new Actor();
	let fists = true;
	a.inventory = { fistsEquipped: () => fists };
	a.services = { getMonkLevel: () => 3 };
	assert.equal(a.meleePenalty(), 0, "monk no penalty");
	a.services = { getMonkLevel: () => 0 };
	assert.equal(a.meleePenalty(), -4, "unarmed non-monk");
	fists = false;
	assert.equal(a.meleePenalty(), 0);
});

test("GetRacialEnemyBonus (Actor.cpp:10984–11007) — BG and IWD2 branches", () => {
	const a = new Actor();
	a.Modified[IE.IE_HATEDRACE] = 5;
	const target = { Modified: { [IE.IE_RACE]: 5 } };
	assert.equal(a.getRacialEnemyBonus(target), 4, "BG +4");
	assert.equal(a.getRacialEnemyBonus(null), 0);
	a.third = true;
	a.services = { getRangerLevel: () => 6 };
	assert.equal(a.getRacialEnemyBonus(target), 2, "(6+4)/5 = 2");
	a.Modified[IE.IE_HATEDRACE] = 0;
	a.Modified[IE.IE_HATEDRACE2] = 5; // first secondary enemy
	assert.equal(a.getRacialEnemyBonus(target), 1, "2 - 0 - 1");
});

// ── armor skill penalty (round 509) ─────────────────────────────────────────

test("GetArmorSkillPenalty armor/shield + proficiency + magical (Actor.cpp:11371–)", () => {
	Inventory.setArmorSlot(6);
	const a = new Actor();
	// two upstream signatures: the 1-arg form sums, the ref form hands out the parts
	// (split r1641, wave-7 F19)
	assert.equal(a.getArmorSkillPenalty(1), 0, "non-IWD2");
	assert.deepEqual(a.getArmorSkillPenaltyParts(1), { armor: 0, shield: 0, total: 0 }, "non-IWD2");
	a.third = true;
	a.services = { getArmorPenalty: () => 4, getShieldPenalty: () => 2 };
	a.inventory = {
		getArmorItemType: () => 1,
		getShieldItemType: () => 1,
		getShieldSlot: () => 1,
		getSlotItem: () => null,
	};
	a.getFeat = () => 0; // not proficient
	let r = a.getArmorSkillPenaltyParts(1);
	assert.equal(r.armor, 4);
	assert.equal(r.shield, 2);
	assert.equal(r.total, -6);
	assert.equal(a.getArmorSkillPenalty(1), -6, "the 1-arg form is the sum");
	// proficient → armor penalty zeroed
	a.getFeat = () => 3;
	r = a.getArmorSkillPenaltyParts(1);
	assert.equal(r.armor, 0, "proficiency negates armor");
	// magical armor reduces penalty by 1
	a.getFeat = () => 0;
	a.inventory.getSlotItem = (slot) => (slot === 6 ? { Flags: IE_INV_ITEM.MAGICAL } : null);
	r = a.getArmorSkillPenaltyParts(1);
	assert.equal(r.armor, 3, "magical -1");
});

test("WTH-2: magical armor reduces the penalty in the static armor slot (Actor.cpp:11384–11404)", () => {
	Inventory.setArmorSlot(6);
	const gameData = new GameData();
	gameData.ItemCache.setAt("ARMOR", { ItemType: 1 });
	const a = new Actor({
		gameData,
		hasFeature: (feature) => feature === GFFlags.RULES_3ED,
		getArmorPenalty: () => 4,
	});
	a.inventory.setSlotCount(7);
	a.inventory.Slots[6] = { ItemResRef: "ARMOR", Flags: IE_INV_ITEM.MAGICAL };
	assert.equal(a.getArmorSkillPenalty(0), -3);
	a.inventory.Slots[6].Flags = 0;
	a.inventory.Slots[0] = { ItemResRef: "HELM", Flags: IE_INV_ITEM.MAGICAL };
	assert.equal(a.getArmorSkillPenalty(0), -4);
});

// ── encumbrance / armor failure (round 512) ─────────────────────────────────

test("GetMaxEncumbrance (Actor.cpp:10368–10379) — strength bonus plus the StrongBack feat", () => {
	const a = new Actor();
	a.services = { getStrengthBonus: () => 100 };
	a.hasFeat = () => false;
	assert.equal(a.getMaxEncumbrance(), 100);
	a.hasFeat = () => true; // StrongBack
	assert.equal(a.getMaxEncumbrance(), 150, "+50%");
});

test("GetEncumbranceFactor load bands (Actor.cpp:2623–2641)", () => {
	const a = new Actor();
	let weight = 50;
	a.inventory = { getWeight: () => weight };
	a.services = { getStrengthBonus: () => 100 };
	a.hasFeat = () => false;
	assert.equal(a.getEncumbranceFactor(), 1, "under limit");
	weight = 150;
	assert.equal(a.getEncumbranceFactor(), 2, "half speed");
	weight = 300;
	assert.equal(a.getEncumbranceFactor(), 123456789, "can't move");
});

test("GetTotalArmorFailure (Actor.cpp:11452–11457) / GetArmorFailure (Actor.cpp:11459–11475)", () => {
	const a = new Actor();
	assert.equal(a.getTotalArmorFailure(), 0, "non-IWD2");
	a.third = true;
	a.services = { getArmorFailure: () => 3, getShieldPenalty: () => 2 };
	a.inventory = { getArmorItemType: () => 1, getShieldItemType: () => 1 };
	const r = a.getArmorFailure();
	assert.equal(r.armor, 3);
	assert.equal(r.shield, 2);
	assert.equal(r.total, -5);
	assert.equal(a.getTotalArmorFailure(), 5);
});

// ── kit/class/race names (round 516) ────────────────────────────────────────

test("GetKitName (Actor.cpp:11722–11734) / GetClassName (Actor.cpp:11716–11719) / GetRaceName (Actor.cpp:11835–11842)", () => {
	const a = new Actor();
	a.services = {
		class2kits: [
			{ className: "Fighter", ids: [0x4000, 0x8000], kitNames: ["Berserker", "WizardSlayer"] },
		],
	};
	assert.equal(a.getKitName(0x8000), "WizardSlayer");
	assert.equal(a.getKitName(0x1), "", "no kit match");
	assert.equal(a.getClassName(0), "Fighter");
	assert.equal(a.getClassName(99), "");
	// r1334: raceID2Name is the Actor.cpp:88 static (racetext.2da pass), not a service
	const saved1 = raceID2Name[1];
	const saved2 = raceID2Name[2];
	raceID2Name[1] = "Human";
	raceID2Name[2] = "Elf";
	try {
		a.BaseStats[IE.IE_RACE] = 2;
		assert.equal(a.getRaceName(), "Elf");
		a.BaseStats[IE.IE_RACE] = 99;
		assert.equal(a.getRaceName(), "");
	} finally {
		if (saved1 === undefined) delete raceID2Name[1];
		else raceID2Name[1] = saved1;
		if (saved2 === undefined) delete raceID2Name[2];
		else raceID2Name[2] = saved2;
	}
});

// ── verbal constants (round 519) ────────────────────────────────────────────

test("GetVerbalConstant single/range/invalid (Actor.cpp:2695–2716)", () => {
	const a = new Actor();
	a.StrRefs[9] = 500; // BattleCry
	a.StrRefs[10] = 501;
	assert.equal(a.getVerbalConstant(9), 500);
	assert.equal(a.getVerbalConstant(100), -1, "out of range → ieStrRef::INVALID");
	// Unset slots are 0, not INVALID: EnumArray `array {}` zero-initializes
	// (EnumIndex.h:84), so only an out-of-range index yields INVALID.
	assert.equal(a.getVerbalConstant(50), 0, "unset");
	// range [9,11) both set → picks one of them
	const picked = a.getVerbalConstant(9, 2);
	assert.ok(picked === 500 || picked === 501);
	// range with an explicit INVALID at index 11 → stops there, picks 500/501
	a.StrRefs[11] = -1;
	const gapPick = a.getVerbalConstant(9, 5);
	assert.ok(gapPick === 500 || gapPick === 501);
	// All unset → zero slots are valid, so a zero strref is picked, not INVALID.
	assert.equal(a.getVerbalConstant(50, 3), 0, "unset slots pick 0");
});

// ── sound folder (round 521) ────────────────────────────────────────────────

test("GetSoundFolder soundset/folders/override (Actor.cpp:2718–2738)", () => {
	const a = new Actor();
	a.PCStats = { SoundSet: "FEMALE1", SoundFolder: "sounds" };
	a.services = { stringFromTLK: (s) => `tlk_${s}` };
	// no SOUNDFOLDERS → just the TLK set
	assert.equal(a.getSoundFolder(), "tlk_FEMALE1");
	// SOUNDFOLDERS partial → folder only
	a.services.hasFeature = () => true;
	assert.equal(a.getSoundFolder(false), "sounds");
	// SOUNDFOLDERS full → folder/set
	assert.equal(a.getSoundFolder(true), "sounds/tlk_FEMALE1");
	// override set
	assert.equal(a.getSoundFolder(true, "MALE2"), "sounds/tlk_MALE2");
});

// ── anims accessor (round 523) ──────────────────────────────────────────────

test("GetAnims returns the CharAnimations instance (Actor.cpp:2740–2743)", () => {
	const a = new Actor();
	assert.equal(a.getAnims(), null, "unset");
	const anims = { getCircleSize: () => 2 };
	a.anims = anims;
	assert.equal(a.getAnims(), anims);
});

test("r1367 GetMaxEncumbrance kit percent is C++ trunc (Actor.cpp:10375)", () => {
	const gameData = new GameData({
		loadTable(name, silent) {
			assert.equal(name, "encmod");
			assert.equal(silent, true);
			return "2DA V1.0\n0\n ENCUMBRANCE_MOD_PERCENT\nKIT 50\nLIGHT -25\n";
		},
	});
	const a = new Actor({
		gameData,
		getStrengthBonus: () => 105,
		class2kits: [{ ids: [1, 2], kitNames: ["KIT", "LIGHT"] }],
	});
	a.Modified[IE.IE_KIT] = 1;
	a.Modified[IE.IE_MOVEMENTRATE] = 9;
	a.hasFeat = () => false;
	assert.equal(a.getMaxEncumbrance(), 157);
	let weight = 157;
	a.inventory = { getWeight: () => weight };
	assert.equal(a.calculateSpeed(false), 166);
	weight++;
	assert.equal(a.calculateSpeed(false), 375);
	weight = 315;
	assert.equal(a.calculateSpeed(false), 0);
	a.hasFeat = () => true;
	assert.equal(a.getMaxEncumbrance(), 235, "Strong Back applies after truncation");
	assert.equal(a.calculateSpeed(false), 375);
	a.hasFeat = () => false;
	a.Modified[IE.IE_KIT] = 2;
	assert.equal(a.getMaxEncumbrance(), 78);
	a.Modified[IE.IE_KIT] = 0;
	assert.equal(a.getMaxEncumbrance(), 105, "unknown kit uses the default modifier");
});
