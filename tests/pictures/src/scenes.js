// SPDX-License-Identifier: GPL-2.0-or-later
// The scenes of the picture check (check.js), from a file for each game. A new game gets a file and a set of its own.

import { BG1EE } from "./scenes-bg1ee.js";
import { BG2EE } from "./scenes-bg2ee.js";

import { IWDEE } from "./scenes-iwdee.js";

export const SETS = ["windows", "gameplay", "spells", "bg1", "iwdee"];

/** A few that touch every part of the drawing, for a look before a commit (`npm run release:check -- --short`). */
export const SHORT = [
	"bg2-menu-soa", // the start menu
	"bg2-record", // letters, and a paperdoll in its colors
	"bg2-inventory",
	"bg2-mage-book",
	"bg2-customize-script", // a list with a scroll bar
	"bg2-area-map",
	"bg2-promenade-day",
	"bg2-zoomed-in",
	"bg2-docks-night", // water, and the colors of the night
	"bg2-umar-hills", // creatures behind trees and roofs, and fog
	"bg2-dialog-red-dragon",
	"bg2-cast-fireball", // projectiles, light, and what blends
	"bg2-fight-7",
];

export const SCENES = [...BG2EE, ...BG1EE, ...IWDEE];

// An id names one picture file (and one row of `approved/`), so two scenes with the same id would
// quietly overwrite each other: a strip compared with a screenshot of another size reported
// 9007199254740991 pixels of change and said nothing about the mistake (2026-12-31).
{
	const seen = new Map();
	for (const scene of SCENES) {
		const first = seen.get(scene.id);
		if (first)
			throw new Error(
				`release check: two scenes are named ${scene.id}: ${first} and ${scene.title}`,
			);
		seen.set(scene.id, scene.title);
	}
}
