// The page's switches for what is drawn around creatures and under them (@gemrb-js/finer-pictures draws it).
// SPDX-License-Identifier: GPL-2.0-or-later
import { bindSwitch } from "./page-chrome.js";

/**
 * Bind them. `?outline=` and `?circles=` (1 or 0) set them for one visit.
 * @param {URLSearchParams} params
 * @returns {{outline: boolean, circles: boolean, wantCircles: () => void}} always what the switches say now
 */
export function bindCreatureSwitches(params) {
	const choice = {
		/** The player asked for circles in the game's own options. */
		wantCircles() {
			const el = document.getElementById("creature-circles");
			el.checked = true;
			el.dispatchEvent(new Event("change"));
		},
	};
	const bind = (what, id, key) =>
		bindSwitch(
			id,
			key,
			(on) => {
				choice[what] = on;
			},
			params.get(what),
		);
	bind("outline", "outlines", "grb.creatureOutline");
	bind("circles", "creature-circles", "grb.creatureCircles");
	return choice;
}
