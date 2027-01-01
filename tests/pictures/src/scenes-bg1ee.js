// SPDX-License-Identifier: GPL-2.0-or-later
// The picture check's scenes of BG1:EE and Siege of Dragonspear: the small set `bg1`.

import {
	cast,
	click,
	clicks,
	DUAL_CLASS,
	explore,
	key,
	play,
	STAND_STILL,
	scene,
	select,
	settle,
	store,
} from "./scene-steps.js";

const one = (id, title, save, steps, more) =>
	scene("bg1")(id, title, save, steps, { ...more, game: "bg1" });
/** The saves of Candlekeep still have the chapter text up. Without this it stands behind every window. */
const TEXT_AWAY = [click("DONE"), ...settle()];
/** The options window and one of its pages, clicked by the caption the button carries. */
const pages = (...page) => [...TEXT_AWAY, key("o"), play(200), ...clicks(...page), ...settle()];
/** A window of the quiet garden of Candlekeep. */
const inside = (id, title, ...steps) =>
	one(`bg1-${id}`, `BG1:EE: ${title}`, "bg1-keep", [...TEXT_AWAY, ...steps, ...settle()]);
/** From the main menu to a new character. */
const NEW_GAME = [
	key("Escape"),
	play(1500),
	click("BALDUR'S GATE"),
	play(1500),
	key("Escape"),
	play(1500),
	click("SINGLE PLAYER"),
	click("NEW GAME"),
	play(800),
];
const GENDER = [click("GENDER"), click(1, 3), click(1, 0), play(200)];
const PORTRAIT = [click(11, 0), play(200)];
const RACE = [...clicks("RACE", "HALF-ELF", "DONE"), play(200)];
const creation = (id, title, ...steps) =>
	one(`bg1-create-${id}`, `BG1:EE: ${title}`, null, [...NEW_GAME, ...steps, ...settle()]);
/** BG1:EE has windows, colors and creatures of its own; what it shares with BG2:EE is seen in scenes-bg2ee.js. */
export const BG1EE = [
	one("bg1-menu", "BG1:EE: the main menu", null, [key("Escape"), play(1500), ...settle()]),
	one("bg1-inventory", "BG1:EE: inventory", "bg1-candlekeep", [
		...TEXT_AWAY,
		key("i"),
		...settle(),
	]),
	one("bg1-record", "BG1:EE: character record", "bg1-candlekeep", [
		...TEXT_AWAY,
		key("r"),
		...settle(),
	]),
	one("bg1-mage-book", "BG1:EE: the book of a mage", "bg1-candlekeep", [
		...TEXT_AWAY,
		select(2),
		key("w"),
		...settle(),
	]),
	inside("area-map", "the map of the area", explore, key("m")),
	one(
		"bg1-autopause",
		"BG1:EE auto-pause settings",
		"bg1-candlekeep",
		pages("GAMEPLAY", "AUTO-PAUSE"),
		{ firstRun: true },
	),
	one("bg1-options", "BG1:EE: options", "bg1-candlekeep", pages()),
	// The pages BG2:EE and IWD:EE already show, so all three games' options windows are judged
	// the same way (the captions are the buttons' own text, as `options()` clicks them).
	one("bg1-options-gameplay", "BG1:EE: gameplay options", "bg1-candlekeep", pages("GAMEPLAY")),
	one("bg1-options-graphics", "BG1:EE: graphics options", "bg1-candlekeep", pages("GRAPHICS")),
	one("bg1-journal", "BG1:EE: the journal", "bg1-candlekeep", [
		...TEXT_AWAY,
		key("j"),
		...settle(),
	]),
	one("bg1-save-game", "BG1:EE: saving", "bg1-candlekeep", pages("SAVE GAME")),
	one("bg1-load-game", "BG1:EE: loading", "bg1-candlekeep", pages("LOAD GAME")),
	one("bg1-quit", "BG1:EE: leaving the game", "bg1-candlekeep", pages("QUIT GAME")),
	creation("start", "a new character", play(1)),
	creation("gender", "gender", click("GENDER"), click(1, 3)),
	creation("portrait", "the choice of portrait", ...GENDER),
	creation("race", "race", ...GENDER, ...PORTRAIT, ...clicks("RACE", "HALF-ELF")),
	creation("class", "class", ...GENDER, ...PORTRAIT, ...RACE, click("CLASS")),
	inside("priest-book", "the book of a priest", select(1), key("p")),
	inside("item", "what an item is", key("i"), play(200), { right: { win: 2, id: 11 } }),
	inside("information", "a character's deeds", key("r"), play(200), click("INFORMATION")),
	inside("customize", "what may be changed", key("r"), play(200), click("CUSTOMIZE")),
	inside(
		"level-up",
		"a level gained",
		{ run: (g) => g.pcs[0].setBase(44, 20_000) }, // experience
		key("r"),
		play(300),
		click("LEVEL UP"),
	),
	inside(
		"dual-class-proficiencies",
		"the weapons of the second class",
		...DUAL_CLASS,
		...clicks("CLASS", "THIEF", "DONE"),
		play(200),
		click(5, 4),
	),
	inside("world-map", "the map of the land", key("m"), play(300), { click: [1043, 88] }),
	inside("help", "what the buttons do", { click: [39, 592] }),
	inside("shop", "buying and selling", ...store("STO4803")),
	inside("temple", "healing at a temple", ...store("TEM4802")),
	inside("inn", "rooms at an inn", ...store("INN2616")),
	inside(
		"options-hidden",
		"hidden settings",
		key("o"),
		play(200),
		...clicks("GEMRB OPTIONS", "HIDDEN OPTIONS"),
	),
	one(
		"bg1-candlekeep",
		"BG1:EE: Candlekeep, after the text of the first chapter",
		"bg1-candlekeep",
		[
			explore,
			play(1000),
			click("DONE"), // the text of the first chapter
			...settle(3000),
		],
	),
	one(
		"bg1-friendly-arm-night",
		"BG1:EE: the Friendly Arm Inn at night, and a stranger",
		"bg1-friendly-arm-night",
		[
			play(1000),
			key("Escape"), // the film of the first visit
			play(500),
			explore,
			...settle(3000),
		],
	),
	one("bg1-nashkel", "BG1:EE: Nashkel, where a guard asks who comes", "bg1-nashkel", [
		explore,
		...settle(3000),
	]),
	{
		...cast(
			"bg1-cast-lightning",
			"BG1:EE: lightning, which the game describes in another way",
			"bg1-gnolls",
			2,
			"ForceSpell([EVILCUTOFF],WIZARD_LIGHTNING_BOLT)",
			STAND_STILL,
		),
		set: "bg1",
		game: "bg1",
	},
	one("bg1-sod-clearing", "Siege of Dragonspear: a clearing, trees and a ruin", "sod-clearing", [
		explore,
		...settle(3000),
	]),
];
