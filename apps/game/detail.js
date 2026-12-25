// The four switches that draw more than one real pixel for each of the game's
// (docs/engine/plans/retina-plan.md; owner request 2026-12-24): letters and lines at the screen's own
// sharpness, the art of the windows enlarged once and kept, item and spell icons by a larger network, and
// creature frames. Any one asks
// for the denser picture, and all work at once, in the middle of a game.
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@grb/engine";
import { bindSwitch } from "./page-chrome.js";

const SHARP = "grb.sharpText";
const WINDOWS = "grb.fineWindows";
const ICONS = "grb.fineIcons";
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
 * Bind them. `?density=1|2`, `?finewindows=0|1`, `?fineicons=0|1` and `?fineframes=0|1` set them for one visit.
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
		windows: false,
		icons: false,
		frames: false,
		get density() {
			return detail.sharp || detail.windows || detail.icons || detail.frames ? 2 : 1;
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
	bind("fine-windows", WINDOWS, "windows", params.get("finewindows") ?? off);
	bind("fine-icons", ICONS, "icons", params.get("fineicons") ?? off);
	bind("fine-frames", FRAMES, "frames", params.get("fineframes") ?? off);
	bound = true;
	return detail;
}
