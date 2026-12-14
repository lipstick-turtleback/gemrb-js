// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/presentation/avatar-selection.md § "Post-load merges":
// the walksnd.2da law (CharAnimations.cpp:127–154). A row is
// [sound, rmin, rmax, range]; it is applied to every avatar row whose AnimID lies in
// [rmin, rmax] (defaults 0 and 0xffff), the sound is a ResRef that a `*` cell clears
// together with the range (:139–143), the range is stored as an ieByte (:134), and an
// inverted span is logged and skipped rather than applied (:144–146).

import assert from "node:assert/strict";
import test from "node:test";

import { parseAvatarTables } from "../../../packages/engine/src/core/Avatars.js";

// CharAnimations.h:20–27 column order: AT_1..AT_4, TYPE, SPACE (circle), PALETTE, SIZE.
const AVATARS = `2DA V1.0
*
           AT_1       AT_2       AT_3       AT_4       TYPE       SPACE      PALETTE    SIZE
0x0100     A1         A2         A3         A4         1          0          0          *
0x0200     B1         B2         B3         B4         1          0          0          *
0x0300     C1         C2         C3         C4         1          0          0          *
`;

// The walksnd row *name* is not the sound: `QueryField(i, 0)` reads column 0
// (CharAnimations.cpp:133), so the row name here is just an index.
function walksnd(...rows) {
	return `2DA V1.0\n*\n           SOUND      MIN        MAX        RANGE\n${rows.join("\n")}\n`;
}

function rowsFor(walksndText) {
	return parseAvatarTables({ avatarsText: AVATARS, walksndText });
}

const seen = (row) => [row.walkSound, row.walkSoundCount];

test("a walksnd span covers [rmin, rmax] inclusive and leaves outside rows alone (CharAnimations.cpp:146–151)", () => {
	const rows = rowsFor(walksnd("1          WSND1      0x0100     0x0200     4"));
	assert.deepEqual(
		rows.map((r) => r.animId),
		[0x100, 0x200, 0x300],
	);
	assert.deepEqual(seen(rows[0]), ["WSND1", 4]);
	assert.deepEqual(seen(rows[1]), ["WSND1", 4]);
	// 0x300 is past rmax: untouched, i.e. the `if (rmin > row.AnimID) continue` arm and
	// the loop's stop at `rmax < row.AnimID` both hold.
	assert.deepEqual(seen(rows[2]), ["", 0]);
});

test("a `*` sound clears the sound and zeroes the range, and rows apply in table order (CharAnimations.cpp:139–143)", () => {
	// RANGE is a real 7 here, so the zero can only come from the IsStar branch.
	const rows = rowsFor(
		walksnd(
			"1          WSND1      0x0100     0x0300     4",
			"2          *          0x0200     0x0200     7",
		),
	);
	// The second row overwrites the first inside its span...
	assert.deepEqual(seen(rows[1]), ["", 0]);
	// ...and only inside it.
	assert.deepEqual(seen(rows[0]), ["WSND1", 4]);
	assert.deepEqual(seen(rows[2]), ["WSND1", 4]);
});

test("the range is an ieByte: 0x1ff stores 0xff (CharAnimations.cpp:134)", () => {
	const rows = rowsFor(walksnd("1          WSND2      0x0300     0x0300     0x1ff"));
	assert.deepEqual(seen(rows[2]), ["WSND2", 0xff]);
});

test("a row with only a sound spans every avatar row and defaults its range to 0 (CharAnimations.cpp:129–133)", () => {
	const rows = rowsFor(walksnd("1          WSND5      0x0100"));
	for (const row of rows) assert.deepEqual(seen(row), ["WSND5", 0]);
});

test("a span past 0xffff is refused, not applied, and does not stop the table (CharAnimations.cpp:144–146)", () => {
	// Without the refusal this row would cover every avatar row; with it, nothing changes.
	// (The `rmin > rmax` arm is refused by the same test but is not observable through the
	// row loop, which is sorted: `rmax < row.AnimID` breaks before `rmin` can match.)
	const rows = rowsFor(
		walksnd(
			"1          BAD        0x0100     0x10000    4",
			"2          WSND4      0x0200     0x0200     2",
		),
	);
	const byId = new Map(rows.map((r) => [r.animId, seen(r)]));
	assert.deepEqual(byId.get(0x100), ["", 0]);
	assert.deepEqual(byId.get(0x300), ["", 0]);
	// The `continue` (not a throw) lets the next row land.
	assert.deepEqual(byId.get(0x200), ["WSND4", 2]);
});
