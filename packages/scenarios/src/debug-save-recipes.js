// SPDX-License-Identifier: GPL-2.0-or-later
// Prepared moments of a BG2:EE game, as recipes (owner request, 2026-12-23). A real save holds
// game data, which never enters git (AGENTS.md rule 2). A recipe only names what to put where;
// debug-saves.js builds the save on the player's machine, from the player's own files.
//
// party: names of DEBUG_PARTY members (dev-entry.js) and `npc:<script name>` for a companion of the
// campaign. `member` entries change one of them after it has joined. Without `at`, the party stands
// at the area's first entrance.

const FIVE = ["Brogan", "Aelis", "Selune", "Pip", "Fenwick"];
const HOUR = 4500; // game ticks (15 a second, 300 seconds an hour)

/**
 * @typedef {object} SaveRecipe
 * @property {string} id
 * @property {string} about what the moment is for
 * @property {string} area
 * @property {(string | object)[]} party names, or a whole member in the form of DEBUG_PARTY, or `ready:<file>` for a hero of
 *   a party that Icewind Dale II has ready
 * @property {string} [template] the file a new game starts from, BALDUR by default
 * @property {number} [saveVersion] one of GAMVersion, where the saves of the game have a form of their own
 * @property {[number, number]} [at]
 * @property {"soa"|"tob"|"blackpits"|"sod"} [campaign] `sod` is a campaign of BG1:EE
 * @property {number} [level] for the DEBUG_PARTY members, 7 by default
 * @property {number} [hour] hour of day, 10 by default
 * @property {number} [day]
 * @property {number} [gold]
 * @property {number} [reputation] in tenths, as the game keeps it
 * @property {Record<string, number>} [globals]
 * @property {Record<string, number>} [areaVars]
 * @property {[number, number][]} [journal] string reference and section
 * @property {number} [formation]
 * @property {boolean} [quiet] the area's script does nothing, so no scene begins
 * @property {{ ref: string, at: [number, number] }[]} [enemies] creatures and how far from the party
 * @property {Record<string, { xp?: number, hp?: number, dead?: boolean, items?: [string, number][],
 *   effects?: [number, number, number][], portrait?: string, stats?: Record<string, number> }>} [member]
 */

/** By the heading the Debug menu lists them under. @type {Record<string, SaveRecipe[]>} */
export const SAVE_RECIPE_GROUPS = {
	Places: [
		{
			id: "dungeon-start",
			about: "Irenicus' dungeon: traps, locks and chests with one weak fighter",
			area: "AR0602",
			at: [3700, 2800],
			party: ["Brogan"],
			level: 7,
			globals: { CHAPTER: 1 },
		},
		{
			id: "promenade-day",
			about: "Waukeen's Promenade by day: crowds, caged animals, shops",
			area: "AR0700",
			party: FIVE,
			globals: { CHAPTER: 2 },
		},
		{
			id: "promenade-night",
			about: "the same place by night: night tiles, lights, closed shops",
			area: "AR0700",
			party: FIVE,
			hour: 23,
			globals: { CHAPTER: 2 },
		},
		{
			id: "shop-rich",
			about: "the Adventurer's Mart with a full purse and a high reputation",
			area: "AR0702",
			party: FIVE,
			gold: 200000,
			reputation: 200,
		},
		{
			id: "shop-poor",
			about: "the same shop with no money and a bad reputation",
			area: "AR0702",
			party: FIVE,
			gold: 0,
			reputation: 30,
		},
		{
			id: "tavern",
			about: "the Copper Coronet: inn, drinks, many talkers",
			area: "AR0406",
			party: FIVE,
			globals: { CHAPTER: 2 },
		},
		{
			id: "slums",
			about: "the Slums: the most crowded street of the game",
			area: "AR0400",
			at: [3160, 2977], // ExitSE, where the campaign arrives: Gaelan Bayle speaks at once
			party: FIVE,
		},
		{
			id: "docks-night",
			about: "the Docks at night: many doors and traps",
			area: "AR0300",
			party: FIVE,
			hour: 1,
		},
		{ id: "government", about: "the Government District", area: "AR1000", party: FIVE },
		{
			id: "temple-wounded",
			about: "a temple with a wounded and poisoned party: healing services",
			area: "AR0901",
			party: FIVE,
			gold: 5000,
			member: { Brogan: { hp: 9 }, Pip: { hp: 4, effects: [[25, 1, 2]] } },
		},
		{ id: "umar-hills", about: "Umar Hills: forest, wide area", area: "AR1100", party: FIVE },
		{
			id: "wild-forest",
			about: "the Wild Forest: a river, a waterfall and mist, which are films",
			area: "OH6000",
			at: [3640, 440],
			party: FIVE,
		},
		{
			id: "trademeet",
			about: "Trademeet: 98 creatures, many scripts",
			area: "AR2000",
			party: FIVE,
			level: 10,
		},
		{
			id: "asylum",
			about: "Spellhold: an indoor dungeon of chapter 4",
			area: "AR1512",
			party: FIVE,
			level: 11,
			globals: { CHAPTER: 4 },
		},
		{
			id: "underdark",
			about: "the Underdark: no day or night, 36 containers",
			area: "AR2100",
			party: FIVE,
			level: 12,
			globals: { CHAPTER: 5 },
		},
		{
			id: "ust-natha",
			about: "Ust Natha: the drow city",
			area: "AR2200",
			party: FIVE,
			level: 13,
			globals: { CHAPTER: 5 },
		},
		{
			id: "suldanessellar",
			about: "the elven city: last chapter of Shadows of Amn",
			area: "AR2800",
			at: [4406, 3328], // Exit2600, the way in from the forest
			party: FIVE,
			level: 15,
			globals: { CHAPTER: 7 },
		},
		{
			id: "watchers-keep",
			about: "Watcher's Keep, outside",
			area: "AR3000",
			party: FIVE,
			level: 14,
			gold: 50000,
		},
		{
			id: "tob-pocket-plane",
			about: "Throne of Bhaal: the pocket plane with a high-level party",
			area: "AR4500",
			campaign: "tob",
			party: FIVE,
			level: 20,
			globals: { CHAPTER: 8 },
		},
		{
			id: "tob-saradush",
			about: "Throne of Bhaal: the siege of Saradush; six soldiers attack at once, so pause first",
			area: "AR5000",
			campaign: "tob",
			party: FIVE,
			level: 21,
			globals: { CHAPTER: 8 },
		},
		{
			id: "black-pits",
			about: "the Black Pits: the arena's living quarters",
			area: "OH8100",
			at: [1600, 1400],
			campaign: "blackpits",
			party: FIVE,
			level: 10,
		},
	],
	"Fights and meetings": [
		{
			id: "red-dragon",
			about: "Firkraag's hall: a dragon that talks first, and a wizard beside it",
			area: "AR1203",
			at: [1330, 1690],
			party: FIVE,
			level: 16,
			globals: { CHAPTER: 3 },
		},
		{
			id: "silver-dragon",
			about: "Adalon's cave under the earth: a long dialogue with a very large creature",
			area: "AR2102",
			at: [1290, 1620],
			party: FIVE,
			level: 13,
			globals: { CHAPTER: 5 },
		},
		{
			id: "beholders",
			about: "a beholder with its young: rays, resistances, floating creatures",
			area: "AR2402",
			at: [560, 960],
			party: FIVE,
			level: 19,
			globals: { CHAPTER: 5 },
		},
		{
			id: "ice-and-fire",
			about: "the Planar Sphere: salamanders, mephits and elementals of ice and fire",
			area: "AR0412",
			at: [800, 800],
			party: FIVE,
			level: 13,
			globals: { CHAPTER: 3 },
		},
		{
			id: "sewer-ambush",
			about: "a kobold band in the sewers: archers, a shaman, a witch doctor",
			area: "AR0701",
			at: [1600, 1840],
			party: FIVE,
			globals: { CHAPTER: 2 },
		},
		{
			id: "keep-trolls",
			about: "the de'Arnise Keep's cellar: trolls and umber hulks, which only fire finishes",
			area: "AR1301",
			at: [1420, 700],
			party: FIVE,
			level: 9,
			globals: { CHAPTER: 2 },
		},
		{
			id: "graveyard-night",
			about: "the Graveyard District at night: mourners, tombs, undead below",
			area: "AR0800",
			party: FIVE,
			hour: 23,
			globals: { CHAPTER: 3 },
		},
		{
			id: "elven-camp",
			about: "the elven war camp: Elhan's dialogue after the Underdark, many soldiers",
			area: "AR2500",
			at: [930, 1230],
			party: FIVE,
			level: 14,
			globals: { CHAPTER: 6 },
		},
		{
			id: "tree-of-life",
			about: "the Tree of Life: the last meeting of Shadows of Amn",
			area: "AR2806",
			at: [2060, 2130],
			party: FIVE,
			level: 16,
			globals: { CHAPTER: 7 },
		},
		{
			id: "hell",
			about: "the Nine Hells: the trials after the Tree of Life",
			area: "AR2900",
			party: FIVE,
			level: 17,
			globals: { CHAPTER: 7 },
		},
	],
	"Party states": [
		{
			id: "companions",
			about: "a full party of six with five companions of the campaign",
			// Her file has no portrait: the circus quest gives her one.
			member: { Aerie: { portrait: "NAERIE" } },
			area: "AR0700",
			party: ["Brogan", "npc:Minsc", "npc:Jaheira", "npc:Yoshimo", "npc:Aerie", "npc:Nalia"],
			globals: { CHAPTER: 2 },
		},
		{
			id: "level-up",
			about: "every member has the experience for a higher level",
			area: "AR0702",
			party: FIVE,
			member: Object.fromEntries(FIVE.map((name) => [name, { xp: 1000000 }])),
		},
		{
			id: "dead-member",
			about: "one member is dead: portrait, raising, leaving a body",
			area: "AR0901",
			party: FIVE,
			gold: 20000,
			member: { Pip: { dead: true } },
		},
		{
			id: "status-effects",
			about: "blessed, hasted, blind, confused and slowed members: icons, colours, action bar",
			area: "AR0702",
			party: FIVE,
			member: {
				Brogan: { effects: [[16, 0, 0]] }, // haste
				Aelis: {
					effects: [
						[130, 1, 0],
						[142, 0, 17],
					],
				}, // bless; 142 is the icon, as SPPR101 adds it
				Selune: { effects: [[74, 0, 0]] }, // blindness
				Pip: {
					effects: [
						[128, 0, 0],
						[142, 0, 3],
					],
				}, // confusion and its icon, as SPWI401
				Fenwick: { effects: [[40, 0, 0]] }, // slow
			},
		},
		{
			id: "full-packs",
			about: "a loaded backpack: stacks, containers, scrolls, unidentified goods, weight",
			area: "AR0702",
			party: FIVE,
			member: {
				Brogan: {
					items: [
						["SW2H01", 0],
						["AX1H01", 0],
						["PLAT01", 0],
						["PLAT01", 0],
						["HALB01", 0],
					],
				},
				Selune: {
					items: [
						["SCRL1B", 1],
						["SCRL77", 1],
						["MISC07", 0],
						["RING01", 0],
						["RING06", 0],
						["BAG04", 0],
					],
				},
				Pip: {
					items: [
						["AROW01", 40],
						["AROW02", 20],
						["POTN08", 5],
					],
				},
			},
		},
		{
			id: "journal-and-time",
			about: "day 12, open and done quests, a journal entry, another formation, area variables",
			area: "AR0500",
			party: FIVE,
			day: 12,
			hour: 6,
			// real entries of GAELAN, RENAL, NALIA, SEWERM1 and JAHEIRAJ; section 1 quests, 2 done, 4 journal
			journal: [
				[96385, 1],
				[34194, 1],
				[10074, 1],
				[34144, 1],
				[47537, 2],
				[47972, 2],
				[47984, 4],
			],
			formation: 3,
			globals: { CHAPTER: 3, DEBUG_SAVE: 77 },
			areaVars: { DEBUG_AREA: 9 },
		},
	],
};

/** @type {readonly SaveRecipe[]} */
export const SAVE_RECIPES = Object.freeze(Object.values(SAVE_RECIPE_GROUPS).flat());

export { HOUR };
