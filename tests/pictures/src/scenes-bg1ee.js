// SPDX-License-Identifier: GPL-2.0-or-later
// The picture check's scenes of BG1:EE and Siege of Dragonspear: the small set `bg1`.

import {
	cast,
	click,
	clicks,
	explore,
	key,
	play,
	STAND_STILL,
	scene,
	select,
	settle,
} from "./scene-steps.js";

const one = (id, title, save, steps, more) =>
	scene("bg1")(id, title, save, steps, { ...more, game: "bg1" });
/**
 * The options window and one of its pages, clicked by the caption the button carries. The
 * `bg1-candlekeep` save still has the chapter text up, so it is dismissed first: the game's own
 * screen, not a plaque under the options frame.
 */
const pages = (...page) => [
	click("DONE"),
	...settle(),
	key("o"),
	play(200),
	...clicks(...page),
	...settle(),
];
/** BG1:EE has windows, colors and creatures of its own; what it shares with BG2:EE is seen in scenes-bg2ee.js. */
export const BG1EE = [
	one("bg1-menu", "BG1:EE: the main menu", null, [key("Escape"), play(1500), ...settle()]),
	one("bg1-inventory", "BG1:EE: inventory", "bg1-candlekeep", [key("i"), ...settle()]),
	one("bg1-record", "BG1:EE: character record", "bg1-candlekeep", [key("r"), ...settle()]),
	one("bg1-mage-book", "BG1:EE: the book of a mage", "bg1-candlekeep", [
		select(2),
		key("w"),
		...settle(),
	]),
	one("bg1-area-map", "BG1:EE: the map of the area", "bg1-candlekeep", [
		explore,
		key("m"),
		...settle(),
	]),
	one(
		"bg1-autopause",
		"BG1:EE auto-pause settings",
		"bg1-candlekeep",
		[key("o"), play(200), ...clicks("GAMEPLAY", "AUTO-PAUSE"), ...settle()],
		{ firstRun: true },
	),
	one("bg1-options", "BG1:EE: options", "bg1-candlekeep", [key("o"), ...settle()]),
	// The pages BG2:EE and IWD:EE already show, so all three games' options windows are judged
	// the same way (the captions are the buttons' own text, as `options()` clicks them).
	one("bg1-options-gameplay", "BG1:EE: gameplay options", "bg1-candlekeep", pages("GAMEPLAY")),
	one("bg1-options-graphics", "BG1:EE: graphics options", "bg1-candlekeep", pages("GRAPHICS")),
	one("bg1-journal", "BG1:EE: the journal", "bg1-candlekeep", [
		click("DONE"), // the chapter text of the save, which would stand behind the journal
		...settle(),
		key("j"),
		...settle(),
	]),
	one("bg1-save-game", "BG1:EE: saving", "bg1-candlekeep", pages("SAVE GAME")),
	one("bg1-load-game", "BG1:EE: loading", "bg1-candlekeep", pages("LOAD GAME")),
	one("bg1-quit", "BG1:EE: leaving the game", "bg1-candlekeep", pages("QUIT GAME")),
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
