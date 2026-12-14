// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/feats.md, "The Feat enum". The port carries the header twice: the
// C++ spelling (`Feat`, includes/ie_feats.js) and the Python one the IWD2 GUI scripts
// import (`FEAT`, the same file), whose own comment says "KEEP SYNCHRONISED WITH
// gemrb/includes/ie_feats.h". Only the first had any pin; this file pins the second and
// the synchronisation between them.
// Oracle: `includes/ie_feats.h:12–91` (the enum, `count = 96`) and
// `GUIScripts/ie_feats.py` (the `FEAT_*` spellings, 75 rows). Every number below was
// read off those two files this turn, not from the port.
import assert from "node:assert/strict";
import test from "node:test";
import { FEAT, Feat } from "../../../packages/engine/src/includes/ie_feats.js";

// GUIScripts/ie_feats.py, verbatim pair per line.
const PYTHON = `
FEAT_AEGIS_OF_RIME=0
FEAT_AMBIDEXTERITY=1
FEAT_AQUA_MORTIS=2
FEAT_ARMOUR_PROFICIENCY=3
FEAT_ARMORED_ARCANA=4
FEAT_ARTERIAL_STRIKE=5
FEAT_BLIND_FIGHT=6
FEAT_BULLHEADED=7
FEAT_CLEAVE=8
FEAT_COMBAT_CASTING=9
FEAT_COURTEOUS_MAGOCRACY=10
FEAT_CRIPPLING_STRIKE=11
FEAT_DASH=12
FEAT_DEFLECT_ARROWS=13
FEAT_DIRTY_FIGHTING=14
FEAT_DISCIPLINE=15
FEAT_DODGE=16
FEAT_ENVENOM_WEAPON=17
FEAT_EXOTIC_BASTARD=18
FEAT_EXPERTISE=19
FEAT_EXTRA_RAGE=20
FEAT_EXTRA_SHAPESHIFTING=21
FEAT_EXTRA_SMITING=22
FEAT_EXTRA_TURNING=23
FEAT_FIENDSLAYER=24
FEAT_FORESTER=25
FEAT_GREAT_FORTITUDE=26
FEAT_HAMSTRING=27
FEAT_HERETICS_BANE=28
FEAT_HEROIC_INSPIRATION=29
FEAT_IMPROVED_CRITICAL=30
FEAT_IMPROVED_EVASION=31
FEAT_IMPROVED_INITIATIVE=32
FEAT_IMPROVED_TURNING=33
FEAT_IRON_WILL=34
FEAT_LIGHTNING_REFLEXES=35
FEAT_LINGERING_SONG=36
FEAT_LUCK_OF_HEROES=37
FEAT_MARTIAL_AXE=38
FEAT_MARTIAL_BOW=39
FEAT_MARTIAL_FLAIL=40
FEAT_MARTIAL_GREATSWORD=41
FEAT_MARTIAL_HAMMER=42
FEAT_MARTIAL_LARGESWORD=43
FEAT_MARTIAL_POLEARM=44
FEAT_MAXIMIZED_ATTACKS=45
FEAT_MERCANTILE_BACKGROUND=46
FEAT_POWER_ATTACK=47
FEAT_PRECISE_SHOT=48
FEAT_RAPID_SHOT=49
FEAT_RESIST_POISON=50
FEAT_SCION_OF_STORMS=51
FEAT_SHIELD_PROF=52
FEAT_SIMPLE_CROSSBOW=53
FEAT_SIMPLE_MACE=54
FEAT_SIMPLE_MISSILE=55
FEAT_SIMPLE_QUARTERSTAFF=56
FEAT_SIMPLE_SMALLBLADE=57
FEAT_SLIPPERY_MIND=58
FEAT_SNAKE_BLOOD=59
FEAT_SPELL_FOCUS_ENCHANTMENT=60
FEAT_SPELL_FOCUS_EVOCATION=61
FEAT_SPELL_FOCUS_NECROMANCY=62
FEAT_SPELL_FOCUS_TRANSMUTE=63
FEAT_SPELL_PENETRATION=64
FEAT_SPIRIT_OF_FLAME=65
FEAT_STRONG_BACK=66
FEAT_STUNNING_FIST=67
FEAT_SUBVOCAL_CASTING=68
FEAT_TOUGHNESS=69
FEAT_TWO_WEAPON_FIGHTING=70
FEAT_WEAPON_FINESSE=71
FEAT_WILDSHAPE_BOAR=72
FEAT_WILDSHAPE_PANTHER=73
FEAT_WILDSHAPE_SHAMBLER=74`;

const PY_ROWS = PYTHON.trim()
	.split("\n")
	.map((line) => {
		const [name, value] = line.split("=");
		return [name, Number(value)];
	});

/** FEAT_AEGIS_OF_RIME -> AegisOfRime (the header's camelCase spelling). */
const camel = (name) =>
	name
		.replace(/^FEAT_/, "")
		.toLowerCase()
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join("");

test("the Python FEAT table matches GUIScripts/ie_feats.py row for row", () => {
	assert.equal(PY_ROWS.length, 75);
	assert.deepEqual(Object.keys(FEAT).length, 75);
	const wrong = PY_ROWS.filter(([name, value]) => FEAT[name] !== value);
	assert.deepEqual(wrong, []);
	// no extra member the Python does not define
	const known = new Set(PY_ROWS.map(([name]) => name));
	assert.deepEqual(
		Object.keys(FEAT).filter((name) => !known.has(name)),
		[],
	);
});

test("the two spellings agree on all 75 feats, with one irregular pair (:60)", () => {
	// ie_feats.h says SpellFocusEnchant, ie_feats.py says FEAT_SPELL_FOCUS_ENCHANTMENT;
	// the mechanical transformation would produce FEAT_SPELL_FOCUS_ENCHANT.
	const irregular = new Map([["FEAT_SPELL_FOCUS_ENCHANTMENT", "SpellFocusEnchant"]]);
	const missing = [];
	for (const [name, value] of PY_ROWS) {
		const header = irregular.get(name) ?? camel(name);
		if (Feat[header] !== value) missing.push([name, header, value, Feat[header]]);
	}
	assert.deepEqual(missing, [], "every Python row must have its header twin");
	// and the mechanical spelling of that one pair must not exist on either side
	assert.equal("FEAT_SPELL_FOCUS_ENCHANT" in FEAT, false);
	assert.equal("SpellFocusEnchantment" in Feat, false);
});

test("Feat is 75 named entries, 0..74 exactly once, plus count = 96", () => {
	const named = Object.keys(Feat).filter((key) => key !== "count");
	assert.equal(named.length, 75);
	assert.equal(Feat.count, 96); // 3 * sizeof(ieDword), ie_feats.h:89
	assert.deepEqual(
		named.map((key) => Feat[key]).sort((a, b) => a - b),
		Array.from({ length: 75 }, (_, i) => i),
	);
});
