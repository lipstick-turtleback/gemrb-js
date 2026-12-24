// The two switches that draw more than one real pixel for each of the game's
// (docs/engine/plans/retina-plan.md; owner request 2026-12-24): letters and lines at the screen's own
// sharpness, and creature frames enlarged once and kept. Either one asks for the denser picture, and
// both work at once, in the middle of a game.
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@grb/engine";
import { bindSwitch } from "./page-chrome.js";

const SHARP = "grb.sharpText";
const FRAMES = "grb.fineFrames";
const SOFT = "grb.softEdges";

/** Before it had a switch, soft edges and sharp text together enlarged the frames. */
function keepOldChoice() {
	try {
		if (localStorage.getItem(FRAMES) !== null) return;
		if (localStorage.getItem(SOFT) === "1" && localStorage.getItem(SHARP) === "1")
			localStorage.setItem(FRAMES, "1");
	} catch (error) {
		mainLogger.warning("Host", "Could not read {}: {}", FRAMES, error.message);
	}
}

/**
 * Bind both. `?density=1|2` and `?fineframes=0|1` set them for one visit.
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
		frames: false,
		get density() {
			return detail.sharp || detail.frames ? 2 : 1;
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
	bind("fine-frames", FRAMES, "frames", params.get("fineframes") ?? (only === "0" ? "0" : null));
	bound = true;
	return detail;
}
