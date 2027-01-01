// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the scripts Icewind Dale: Enhanced Edition has of its own. They come before
// the shared ones of the same name; everything else of its interface is bg2's, as for the other Enhanced Editions.

import * as PartyFormationGui from "./PartyFormation.js";
import * as StartGui from "./Start.js";

export const IWDEE_MODULES = Object.freeze({
	// The chooser of START.CHU window 11: Icewind Dale or Heart of Winter.
	Start: StartGui,
	// GUIPARTY.CHU, where New Game leads: the party of six the game comes with, to keep or to replace.
	PartyFormation: PartyFormationGui,
});
