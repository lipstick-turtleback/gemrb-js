// SPDX-License-Identifier: GPL-2.0-or-later
// Prepared moments of Icewind Dale II, in the form of debug-save-recipes.js. Its heroes follow the third edition of the
// rules, which the debug party does not know, so they are the Lady's Lament, a party that the game has ready.

import { GAMVersion } from "@gemrb-js/engine/core/versions.js";

const LADYS_LAMENT = [1, 2, 3, 4, 5, 6].map((n) => `ready:llchar${n}`);

const moment = (id, about, area, more = {}) => ({
	id: `iwd2-${id}`,
	about,
	area,
	party: LADYS_LAMENT,
	template: "ICEWIND2",
	saveVersion: GAMVersion.IWD2, // SPParty.py:93
	quiet: true,
	...more,
});

/** @type {readonly import("./debug-save-recipes.js").SaveRecipe[]} */
export const IWD2_RECIPES = Object.freeze([
	moment("docks", "the docks of Targos, where the game begins", "AR1000"),
	moment("targos", "the town of Targos and its houses", "AR1100"),
	moment("ice-temple", "the halls of the ice temple", "AR4102"),
	moment("dragon-cave", "the blue cave of a white dragon", "AR5100"),
	moment("lava", "a broken bridge over rivers of fire", "AR6104"),
	moment("severed-hand", "the great tree in the Severed Hand", "AR6301"),
]);
