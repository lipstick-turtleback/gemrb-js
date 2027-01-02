// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition (owner request, ICONRULE-1): which pictures on small buttons get the dark line of the finer pictures.
//
// A thing that lies in a slot gets one: every item, weapon, spell and ability. That is the rule wherever nothing else is
// said, so these need no row here. A set below is made as a part of the panel. Each game says which of the sets are drawn
// so in its own art (`plainIcons` of its profile); in the others they have a line like everything else.

/** Set → how the names of its pictures begin. */
export const ICON_SETS = Object.freeze({
	emptySlots: Object.freeze(["STON"]), // the sign of what belongs in a slot, while it is empty
	formations: Object.freeze(["FORM"]),
	featDots: Object.freeze(["GUIPFC"]),
	healthBars: Object.freeze(["GUIHITPT"]),
	colorPatches: Object.freeze(["COLGRAD"]), // skin, hair and clothes
	clock: Object.freeze(["CDIAL"]),
});

/**
 * Is this picture a part of the panel in this game, and has no dark line?
 * @param {{plainIcons?: readonly (keyof typeof ICON_SETS)[]}} profile
 * @param {string} resRef
 */
export function isPlainIcon({ plainIcons = [] }, resRef) {
	const name = String(resRef).toUpperCase();
	return plainIcons.some((set) => ICON_SETS[set].some((start) => name.startsWith(start)));
}
