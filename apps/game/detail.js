// The three switches that draw more than one real pixel for each of the game's
// (docs/engine/plans/retina-plan.md; owner request 2026-12-24, merged into three 2026-12-25): letters and lines at
// the screen's own sharpness; the art of the windows and the frames of creatures, enlarged once and kept; item and
// spell icons and paperdolls, by a larger network. Any one asks for the denser picture, and all work at once, in the
// middle of a game.
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@grb/engine";
import { bindSwitch } from "./page-chrome.js";

const SHARP = "grb.sharpText";
const ART = "grb.fineArt";
const ICONS = "grb.fineIcons";
/** Windows and creatures had a switch each until 2026-12-25. */
const BEFORE = ["grb.fineWindows", "grb.fineFrames"];

/** Whoever had switched one of the two off keeps the one that replaces them off. */
function keepOldChoice() {
	try {
		if (localStorage.getItem(ART) !== null) return;
		if (BEFORE.some((key) => localStorage.getItem(key) === "0")) localStorage.setItem(ART, "0");
	} catch (error) {
		mainLogger.warning("Host", "Could not read {}: {}", ART, error.message);
	}
}

/**
 * Bind them. `?density=1|2`, `?fineart=0|1` and `?fineicons=0|1` set them for one visit.
 * @param {URLSearchParams} params
 * @param {() => void} changed called after a click
 */
export function bindDetail(params, changed) {
	keepOldChoice();
	const density = params.get("density");
	const only = density === "2" ? "1" : density === "1" ? "0" : null;
	let bound = false;
	const detail = {
		sharp: false,
		art: false,
		icons: false,
		get density() {
			return detail.sharp || detail.art || detail.icons ? 2 : 1;
		},
	};
	const bind = (id, key, what, forced) =>
		bindSwitch(
			id,
			key,
			(on) => {
				detail[what] = on;
				if (bound) changed();
			},
			forced,
		);
	bind("sharp-text", SHARP, "sharp", only);
	const off = only === "0" ? "0" : null;
	bind("fine-art", ART, "art", params.get("fineart") ?? off);
	bind("fine-icons", ICONS, "icons", params.get("fineicons") ?? off);
	bound = true;
	return detail;
}
