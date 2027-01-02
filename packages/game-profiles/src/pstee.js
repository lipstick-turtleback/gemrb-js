// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: what Planescape: Torment EE shares with the other Enhanced Editions. Its windows are PST's own, so
// it takes none of the corrections of their pages (mechanics/runtime/per-game-corrections.md).
import { EE_EXTRA_FONTS } from "./ee.js";

/** @type {import("./index.js").GameProfile} */
export const pstee = Object.freeze({
	corrections: new Set(["LOGOPEN-1", "PALTURN-1", "SPELLGLOW-1"]),
	extraFonts: EE_EXTRA_FONTS,
});
