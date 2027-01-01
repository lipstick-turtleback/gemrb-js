// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: IWD2's shipped window resources (mechanics/runtime/per-game-corrections.md).
/** @type {import("./index.js").GameProfile} */
export const iwd2 = Object.freeze({
	corrections: new Set(),
	// OUTLINELETTERS-1: every font of this game is a picture font.
	smoothLetters: true,
	// IWDSCRIPTTITLE-1: GBTNSTD contains button pictures. GUIREC 17 and 19 use NORMAL at this height.
	labelFonts: { GUIREC: { "11:268435455": { from: "GBTNSTD", to: "NORMAL" } } },
	// IWDBARS-1: use the default scroll bar only when these legacy resources are absent.
	missingBars: new Set(["GUIWSBR", "GUISTSCR"]),
});
