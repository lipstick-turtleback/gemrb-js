// SPDX-License-Identifier: GPL-2.0-or-later
// Random fights that come back the same (owner request, 2026-12-24): a number picks the ground, the
// hour, the party's people, armour, weapons and level, and the enemies. `fight-17` is the same fight
// on every machine, so one that looks wrong can be named, opened again and kept as a check.

import { DEBUG_PARTY } from "./dev-entry.js";

export const FIGHT_ID = /^fight-(\d{1,5})$/;

/** Small maps with nobody in them, and an open place on each. */
const GROUNDS = [
	{ name: "a narrow street", area: "AR0041", at: [440, 560] },
	{ name: "a grassy hollow", area: "AR0043", at: [520, 620] },
	{ name: "a dirt road", area: "AR0044", at: [560, 480] },
	{ name: "the Temple District", area: "AR0045", at: [640, 330] },
	{ name: "a quay", area: "AR0046", at: [360, 520] },
	{ name: "a marble hall", area: "AR0087", at: [380, 330] },
	{ name: "a forest pool", area: "AR0086", at: [1760, 1700] },
];

/** Who may meet a party of at least `level`. Each creature has its own body, colours or spells. */
export const BANDS = [
	{ name: "gibberlings and wild dogs", level: 3, of: ["GIBBER01", "DOGWIL01", "DOGWAR01"] },
	{ name: "goblins and orcs", level: 3, of: ["FSHORDE3", "ELEHOB01", "FSHORDE1", "ARMY01"] },
	{ name: "bears and a basilisk", level: 5, of: ["GLBEAR2", "TREVIL04", "BEARCA01", "BASLES01"] },
	{ name: "wolves", level: 6, of: ["WOLFWO01", "WOLFDR01", "OBSICE03", "WOLFVA01"] },
	{ name: "spiders", level: 6, of: ["SPIDHU01", "PLYSPID", "SPIDWR01", "ETTER01"] },
	{ name: "slimes", level: 6, of: ["GORJELF2", "JELLMU", "JELLOC", "JELGRA01"] },
	{ name: "ogres and trolls", level: 7, of: ["OGRHAL01", "OGRILL01", "CDTROLL1", "AMUMBER"] },
	{ name: "the walking dead", level: 8, of: ["GHAST01", "GHOLOR01", "AR18SKEL", "BHGHOUL5"] },
	{ name: "yuan-ti", level: 9, of: ["ICYUAN01", "ICYUAN02", "ICYUAN03"] },
	{ name: "elementals", level: 10, of: ["ELEFEL01", "ELAIRL01", "ELEARL01", "HGSAL01"] },
	{ name: "orc soldiers and a priest", level: 11, of: ["FIRARC01", "FSHORDE5", "SARGRD10"] },
	{ name: "wizards of the Cowled order", level: 12, of: ["COWENF1", "COWENF3", "ARNWAR09"] },
	{ name: "skeleton warriors", level: 13, of: ["GRTOMB01", "FIRMON02", "BODFGT01"] },
	{ name: "golems", level: 14, of: ["OHBGOL03", "GOLMAG01", "GOLBUR01", "GOLADA01"] },
	{ name: "genies", level: 14, of: ["OHHDJINN", "GENDAO01", "GENEFN01"] },
	{ name: "giants", level: 16, of: ["GIANTF01", "PETTIN", "GIAFIR01"] },
	{ name: "demons", level: 17, of: ["ABISRED1", "DEMSUC01", "DEMGLA01", "DEMMAU01"] },
	{ name: "a beholder and its watchers", level: 17, of: ["BEHDIR01", "EYEBHL01"], most: 2 },
	{ name: "a dragon", level: 19, of: ["DRAGRED"], most: 1 },
];

const RACES = [1, 2, 3, 4, 5, 6, 7]; // RACE.IDS: human, elf, half-elf, dwarf, halfling, gnome, half-orc
const HEAVY = "CHAN01 CHAN04 CHAN08 CHAN11 PLAT01 PLAT04 PLAT13 PLAT15 PLAT18 PLAT20".split(" ");
const LIGHT = "LEAT01 LEAT04 LEAT08 LEAT10 LEAT16 LEAT19".split(" ");
const ROBES = "CLCK09 CLCK10 CLCK11 CLCK13 CLCK14 CLCK16".split(" ");
const CLOAKS = "CLCK01 CLCK03 CLCK20 CLCK23 CLCK25".split(" ");
const HELMETS =
	"HELM01 HELM03 HELM04 HELM05 HELM07 HELM10 HELM13 HELM16 HELM17 HELM21 HELM33".split(" ");
const SHIELDS = "SHLD01 SHLD03 SHLD05 SHLD07 SHLD19 SHLD21 SHLD22 SHLD25 SHLD26 SHLD27".split(" ");
const BUCKLERS = ["SHLD08", "SHLD17", "SHLD20"];

/** What each class of the party may wear and hold: one-handed weapons leave room for a shield. */
const GEAR = {
	2: {
		armour: HEAVY,
		helmet: HELMETS,
		shield: SHIELDS,
		one: "AX1H01 AX1H12 BLUN06 BLUN14 HAMM01 HAMM09 SW1H01 SW1H04 SW1H07".split(" "),
		two: "SW2H01 SW2H02 HALB01 HALB05 SPER01 BOW03+AROW02".split(" "),
	},
	3: {
		armour: HEAVY,
		helmet: HELMETS,
		shield: SHIELDS,
		one: "BLUN02 BLUN04 BLUN06 BLUN12 BLUN14 HAMM01".split(" "),
		two: ["STAF01", "STAF05"],
	},
	1: {
		armour: ROBES,
		helmet: ["HELM28", "HELM18", "HELM23"],
		one: ["DAGG01", "DAGG12"],
		two: ["STAF01", "STAF05", "STAF11", "SLNG01+BULL02"],
	},
	4: {
		armour: LIGHT,
		helmet: ["HELM29", "HELM30"],
		shield: BUCKLERS,
		one: ["SW1H04", "SW1H07", "SW1H10", "DAGG01", "DAGG12"],
		two: ["BOW05+AROW04", "BOW18+AROW02", "STAF01"],
	},
	11: {
		armour: LIGHT,
		shield: BUCKLERS,
		one: ["BLUN01", "BLUN24", "DAGG01"],
		two: ["STAF01", "STAF14", "SPER01", "SLNG01+BULL02"],
	},
};

/** mulberry32: small, and the same everywhere. */
function dice(seed) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The recipe of fight `seed`, in the form of debug-save-recipes.js. */
export function randomFight(seed) {
	const next = dice(Math.imul(seed + 1, 0x9e3779b1));
	const upTo = (n) => Math.floor(next() * n);
	const pick = (list) => list[upTo(list.length)];
	const ground = pick(GROUNDS);
	const band = pick(BANDS);
	const level = band.level + upTo(4);

	const party = DEBUG_PARTY.map((member) => {
		const gear = GEAR[member.classId];
		const items = [{ ref: pick(gear.armour), slot: "ARMOUR" }];
		const wear = (list, slot, chance) => {
			if (list && next() < chance) items.push({ ref: pick(list), slot });
		};
		wear(gear.helmet, "HELM", 0.7);
		wear(CLOAKS, "CLOAK", 0.4);
		const twoHanded = next() < 0.45;
		const [weapon, shots] = pick(twoHanded ? gear.two : gear.one).split("+");
		items.push({ ref: weapon, slot: "WEAPON" });
		if (shots) items.push({ ref: shots, slot: "QUIVER", count: 40 });
		if (!twoHanded) wear(gear.shield, "SHIELD", 0.6);
		items.push({ ref: "POTN08", slot: "ITEM" });
		return { ...member, race: member.classId === 11 ? pick([1, 3]) : pick(RACES), items };
	});

	const count = band.most ?? 3 + upTo(4);
	const enemies = Array.from({ length: count }, (_, i) => {
		// in a half circle to the right of the party, a few steps away
		const angle = ((i + 0.5) / count - 0.5) * Math.PI * 0.9;
		const away = 230 + upTo(70);
		const at = [Math.cos(angle) * away, Math.sin(angle) * away * 0.75].map(Math.round);
		return { ref: i < band.of.length ? band.of[i] : pick(band.of), at };
	});
	return {
		id: `fight-${seed}`,
		about: `level ${level} against ${band.name}, ${ground.name}`,
		area: ground.area,
		at: ground.at,
		party,
		level,
		hour: pick([1, 7, 10, 14, 20, 23]),
		enemies,
		// RandomEncounters: a road's own script would send bandits or slavers too
		globals: { CHAPTER: 3, RandomEncounters: 1 },
	};
}
