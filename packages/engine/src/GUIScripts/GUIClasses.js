// SPDX-License-Identifier: GPL-2.0-or-later

import { ScrollBar } from "../core/GUI/ScrollBar.js";
import { Region } from "../core/Region.js";

/** BG2 and BG2:EE's shared SBGLOB template (GUIClasses.py:15–41, Main.py:44–50). */
export function createScrollbarTemplate(getAnimationFactory) {
	const factory = getAnimationFactory("GUISCRCW");
	if (!factory) return null;
	// GUIScript.cpp:2021–2042 reads the six indices from the factory's cycle zero.
	const frames = [0, 1, 2, 3, 5, 4].map((index) => factory.getFrame(index));
	return frames.every(Boolean) ? new ScrollBar(new Region(), frames) : null;
}
