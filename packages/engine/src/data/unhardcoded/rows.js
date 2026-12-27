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
 * BGEE-EQUIP-1: `EquipWeapon()`, the last step of making a hero (bg2/CharGenEnd.py:136), is an action of GemRB that no
 * table of the Enhanced Editions names, so it failed and the hero began with bare hands. gemact.ids is the place for
 * such actions ("assign a non-conflicting id as needed"); 499 is free in all of these games.
 */
export const withEquipWeapon = (gemact) => `${gemact.trimEnd()}\n499 EquipWeapon()\n`;
