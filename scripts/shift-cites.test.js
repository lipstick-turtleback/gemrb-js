// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { moveCites, mover } from "./shift-cites.mjs";

// two lines added after line 10; lines 20-21 became one; line 30 was rewritten in place
const DIFF = "@@ -10,0 +11,2 @@\n+a\n+b\n@@ -20,2 +22 @@\n-x\n-y\n+z\n@@ -30 +31 @@\n-p\n+q\n";

test("a line moves by what was added and removed before it", () => {
	const move = mover(DIFF);
	assert.deepEqual([9, 10, 11, 19, 20, 21, 22, 30, 31].map(move), [
		9,
		10,
		13,
		21,
		null,
		null,
		23,
		31,
		32,
	]);
	assert.equal(mover("")(7), 7);
});

test("only cites of that very file move, spans at both ends", () => {
	const lost = [];
	const move = (text, alone) =>
		moveCites(text, "apps/game/main.js", mover(DIFF), { alone, lost: (cite) => lost.push(cite) });
	assert.equal(
		move("`main.js:11`, apps/game/main.js:9–12 and game/main.js:22-31"),
		"`main.js:13`, apps/game/main.js:9–14 and game/main.js:23-32",
	);
	for (const other of ["cli/main.js:11", "domain.js:11", "main.js", "Main.js:11"])
		assert.equal(move(other), other);
	assert.equal(move("main.js:11 game/main.js:11", false), "main.js:11 game/main.js:13");
	assert.equal(move("main.js:20"), "main.js:20");
	assert.deepEqual(lost, ["main.js:20"]);
});
