// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: helpers for the corrections to GemRB's own tables. The vendored files stay as they are.

/** A numbered table without some of its rows; each of them must be there exactly once. */
export function withoutRows(text, numbers) {
	const found = new Set();
	const kept = text.split("\n").filter((line) => {
		const number = /^\d+\s/.test(line) ? Number.parseInt(line, 10) : -1;
		if (!numbers.includes(number)) return true;
		if (found.has(number)) throw new Error(`row ${number} occurs twice`);
		found.add(number);
		return false;
	});
	for (const number of numbers) if (!found.has(number)) throw new Error(`row ${number} not found`);
	return kept.join("\n");
}

/**
 * SEQUENCER-1: number 260 crashed BG2, and GemRB keeps that for the Enhanced Editions, where it releases a sequencer
 * at a place (IESDP op 260). The Spell Sequencers of IWD:EE, BG1:EE and BG2:EE use it.
 */
export function withPointSequencer(effects) {
	const row = /^0x104 \*Crash\*$/m;
	if (!row.test(effects)) throw new Error("effects.ids has no row 0x104 *Crash*");
	return effects.replace(row, "0x104 Sequencer:ActivatePoint");
}

/**
 * BGEE-EQUIP-1: `EquipWeapon()`, the last step of making a hero (bg2/CharGenEnd.py:136), is an action of GemRB that no
 * table of the Enhanced Editions names, so it failed and the hero began with bare hands. gemact.ids is the place for
 * such actions ("assign a non-conflicting id as needed"); 499 is free in all of these games.
 */
export const withEquipWeapon = (gemact) => `${gemact.trimEnd()}\n499 EquipWeapon()\n`;
