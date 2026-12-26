// SPDX-License-Identifier: GPL-2.0-or-later
import { gameplayOptionDefaults, mainLogger } from "@gemrb-js/engine";

const SLIDERS = [
	["vol-music", "Volume Music"],
	["vol-sfx", "Volume SFX"],
];

/**
 * The two volume sliders of the page. They write the entries that the game's own Options write (GUIOPT.py:286–338);
 * the music takes them at each step of its loop (MusicLoop.cpp:96), a sound when it begins.
 * @param {object} eng boot result
 * @param {() => void} save
 */
export function bindVolumes(eng, save) {
	for (const [id, option] of SLIDERS) {
		const slider = document.getElementById(id);
		slider.value = String(eng.dictionary.get(option) ?? gameplayOptionDefaults[option]);
		slider.dispatchEvent(new Event("input")); // the number beside it
		slider.onchange = () => {
			const value = Number(slider.value);
			if (!Number.isSafeInteger(value)) {
				mainLogger.warning("Host", "{}: ignoring non-integer volume {}", option, slider.value);
				return;
			}
			eng.setGameplayOption(option, value);
			save();
		};
	}
}
