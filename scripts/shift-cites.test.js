// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { moveCites, moveLoose, mover } from "./shift-cites.mjs";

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
		moveCites(text, "apps/game/hall.js", mover(DIFF), { alone, lost: (cite) => lost.push(cite) });
	assert.equal(
		move("`hall.js:11`, apps/game/hall.js:9–12 and game/hall.js:22-31"),
		"`hall.js:13`, apps/game/hall.js:9–14 and game/hall.js:23-32",
	);
	for (const other of ["cli/hall.js:11", "dohall.js:11", "hall.js", "Hall.js:11"])
		assert.equal(move(other), other);
	assert.equal(move("hall.js:11 game/hall.js:11", false), "hall.js:11 game/hall.js:13");
	assert.equal(move("hall.js:20"), "hall.js:20");
	assert.deepEqual(lost, ["hall.js:20"]);
});

test("spans that do not repeat their file follow the one named last in the paragraph", () => {
	const move = (line) => (line === 40 ? null : line + 2);
	const lost = [];
	const text = [
		"`packages/engine/src/core/Map.js` — `getLighting` (`:10–12`), `getWeather` (`:20`, `:40`);",
		"`Map.cpp:5,6` and there (`:30`); again `Map.js:8,9–11,13`, 14 of them, at 10:30 (`:50`)",
		"",
		"another paragraph (`:50`)",
	].join("\n");
	assert.equal(
		moveLoose(text, "packages/engine/src/core/Map.js", move, { lost: (cite) => lost.push(cite) }),
		[
			"`packages/engine/src/core/Map.js` — `getLighting` (`:12–14`), `getWeather` (`:22`, `:40`);",
			"`Map.cpp:5,6` and there (`:30`); again `Map.js:8,11–13,15`, 14 of them, at 10:30 (`:50`)",
			"",
			"another paragraph (`:50`)",
		].join("\n"),
		"the first span after a name is moved with its name",
	);
	assert.deepEqual(lost, ["packages/engine/src/core/Map.js :40"]);
});
