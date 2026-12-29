// SPDX-License-Identifier: GPL-2.0-or-later
// The scenes of the picture check (check.js), from a file for each game. A new game gets a file and a set of its own.

import { BG1EE } from "./scenes-bg1ee.js";
import { BG2EE } from "./scenes-bg2ee.js";

import { IWDEE } from "./scenes-iwdee.js";

export const SETS = ["windows", "gameplay", "spells", "bg1", "iwdee"];

/** A few that touch every part of the drawing, for a look before a commit (`npm run release:check -- --short`). */
export const SHORT = [
	"menu-soa", // the start menu
	"record", // letters, and a paperdoll in its colors
	"inventory",
	"mage-book",
	"customize-script", // a list with a scroll bar
	"area-map",
	"promenade-day",
	"zoomed-in",
	"docks-night", // water, and the colors of the night
	"umar-hills", // creatures behind trees and roofs, and fog
	"dialog-red-dragon",
	"cast-fireball", // projectiles, light, and what blends
	"fight-7",
];

export const SCENES = [...BG2EE, ...BG1EE, ...IWDEE];
