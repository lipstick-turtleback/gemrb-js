// SPDX-License-Identifier: GPL-2.0-or-later

import { IE } from "../includes/ie_stats.js";

const LORE = 9459;
const SAVING_THROWS = 17379;
const RESISTANCES = 32204;
const SAVES = [
	[17380, IE.IE_SAVEVSDEATH],
	[17381, IE.IE_SAVEVSWANDS],
	[17382, IE.IE_SAVEVSPOLY],
	[17383, IE.IE_SAVEVSBREATH],
	[17384, IE.IE_SAVEVSSPELL],
];
const RESISTS = [
	[32213, IE.IE_RESISTFIRE],
	[32222, IE.IE_RESISTMAGICFIRE],
	[32214, IE.IE_RESISTCOLD],
	[32223, IE.IE_RESISTMAGICCOLD],
	[32220, IE.IE_RESISTELECTRICITY],
	[32221, IE.IE_RESISTACID],
	[62146, IE.IE_RESISTMAGIC],
	[32233, IE.IE_MAGICDAMAGERESISTANCE],
	[11767, IE.IE_RESISTMISSILE],
	[11768, IE.IE_RESISTSLASHING],
	[11769, IE.IE_RESISTPIERCING],
	[11770, IE.IE_RESISTCRUSHING],
	[14017, IE.IE_RESISTPOISON],
];

/** UpdateActorDescription (GUIScripts/GUIREC.py:81–86). The first stat-overview
 * slice ports lore, saving throws and BG2 resistances as plain paragraphs
 * (GUIREC.py:447–453,516–531,578–635; GUIRECCommon.py:614–655,676–681).
 */
export function updateActorDescription(window, actor, getString) {
	const area = window.subViews.find((control) => control.controlId === 45);
	if (!area?.setText) return;
	const lines = [`${getString(LORE)}: ${Math.max(0, actor.getStat(IE.IE_LORE))}`, ""];
	lines.push(getString(SAVING_THROWS));
	for (const [ref, stat] of SAVES) {
		const value = actor.getStat(stat);
		const delta = value - actor.getBase(stat);
		lines.push(`${getString(ref)}: ${value}${delta ? ` (${delta})` : ""}`);
	}
	lines.push("", getString(RESISTANCES));
	for (const [ref, stat] of RESISTS) {
		const value = actor.getStat(stat);
		if (!value) continue;
		const label = getString(ref);
		// The BG2 demo TLK omits the BG2 magic resistance label 62146.
		if (label) lines.push(`${label}: ${value}%`);
	}
	area.setText(lines.join("\n"));
}
