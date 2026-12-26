// SPDX-License-Identifier: GPL-2.0-or-later
// Which icons the comparison of two shadow finders shows (docs/engine/mechanics/presentation/rendering.md § The shadow finder).
import assert from "node:assert/strict";
import test from "node:test";
import { difference, sortOut } from "./compare-shadow-finders.mjs";

const mask = (...marks) => Uint8Array.from(marks);

test("it counts the pixels that only one of the two networks takes for shadow", () => {
	assert.deepEqual(difference(mask(1, 1, 0, 0), mask(0, 1, 1, 1)), { more: 2, less: 1 });
	assert.deepEqual(difference(null, mask(0, 1, 1, 0)), { more: 2, less: 0 });
	assert.deepEqual(difference(mask(1, 0, 1, 1), null), { more: 0, less: 3 });
	assert.deepEqual(difference(null, null), { more: 0, less: 0 });
});

test("each changed icon is on the sheets where it belongs, the largest change first", () => {
	const row = (name, before, after) => ({ name, before, after, ...difference(before, after) });
	const sheets = sortOut([
		row("same", mask(1, 1, 0, 0), mask(1, 1, 0, 0)),
		row("one less", mask(1, 1, 0, 0), mask(1, 0, 0, 0)),
		row("two more", mask(1, 0, 0, 0), mask(1, 1, 1, 0)),
		row("one more", mask(1, 0, 0, 0), mask(1, 1, 0, 0)),
		row("moved", mask(1, 1, 0, 0), mask(0, 0, 1, 1)),
		row("found", null, mask(0, 1, 0, 0)),
		row("lost", mask(0, 1, 0, 0), null),
	]);
	const names = Object.fromEntries(
		Object.entries(sheets).map(([sheet, rows]) => [sheet, rows.map(({ name }) => name)]),
	);
	assert.deepEqual(names, {
		most: ["moved", "two more", "one less", "one more"],
		more: ["two more", "one more"],
		less: ["one less"],
		new: ["found"],
		gone: ["lost"],
	});
	assert.equal(
		sortOut([row("a", mask(1, 0), mask(0, 1)), row("b", mask(1, 0), mask(0, 1))], 1).most.length,
		1,
	);
});
