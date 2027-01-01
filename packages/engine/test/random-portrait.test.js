// SPDX-License-Identifier: GPL-2.0-or-later
// PORTROLL-1: the first portrait of a new character is always one of its gender.
import assert from "node:assert/strict";
import test from "node:test";
import { randomPortraitRow } from "../src/GUIScripts/GUIPortraitCommon.js";

test("every portrait of the gender can come up first, and nothing else can", () => {
	const genders = [1, 1, 1, 2, 2];
	const table = { getRowCount: () => genders.length, findTableValue: () => genders.indexOf(2) };
	for (const [gender, rows] of [
		[1, [0, 1, 2]],
		[2, [3, 4]],
	]) {
		const seen = new Set();
		const all = (dice, size, add) => {
			for (let face = 1; face <= size; face++) seen.add(dice * face + add);
			return 0;
		};
		randomPortraitRow(table, gender, all);
		assert.deepEqual([...seen], rows);
	}
});
