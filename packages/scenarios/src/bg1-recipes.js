// SPDX-License-Identifier: GPL-2.0-or-later
// Prepared moments of BG1:EE and its expansion, in the form of debug-save-recipes.js. They have a list of their own: the
// menus and tools that offer moments do so for BG2:EE, and an area of one game is another place in the other.

const FIVE = ["Brogan", "Aelis", "Selune", "Pip", "Fenwick"];

/** @type {readonly import("./debug-save-recipes.js").SaveRecipe[]} */
export const BG1_RECIPES = Object.freeze([
	{
		id: "bg1-candlekeep",
		about: "Candlekeep, where the game begins: monks, a moat, the inn",
		area: "AR2600",
		party: FIVE,
		level: 3,
		member: { Brogan: { items: [["SCRL1B", 1]] } },
	},
	{
		id: "bg1-friendly-arm-night",
		about: "the Friendly Arm Inn at night",
		area: "AR2300",
		party: FIVE,
		level: 3,
		hour: 23,
	},
	{ id: "bg1-nashkel", about: "Nashkel by day", area: "AR4800", party: FIVE, level: 4 },
	{
		id: "bg1-gnolls",
		about: "gnolls and an ogre on open ground",
		area: "AR4500",
		at: [3000, 3300],
		party: FIVE,
		level: 6,
		enemies: [
			{ ref: "GNOLL", at: [270, -40] },
			{ ref: "GNOLL", at: [290, 40] },
			{ ref: "OGRE", at: [340, -10] },
		],
	},
	{
		id: "bg1-sarevok",
		about: "the Temple of Bhaal, and Sarevok: his death leads to Siege of Dragonspear",
		area: "AR0125",
		at: [760, 760],
		party: ["Brogan", "npc:IMOEN", "npc:MINSC", "npc:KIVAN", "npc:KHALID", "npc:AJANTIS"],
		level: 8,
		globals: { CHAPTER: 7, SarevokBehavior: 1 },
	},
	{
		id: "sod-clearing",
		about: "Siege of Dragonspear: a clearing, trees and a ruin",
		area: "BD1000",
		at: [1500, 2500],
		quiet: true,
		party: FIVE,
		campaign: "sod",
	},
]);
