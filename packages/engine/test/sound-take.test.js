// SPDX-License-Identifier: GPL-2.0-or-later
// SOUNDTAKE-1: a recording that the game has only as takes with a letter more.
import assert from "node:assert/strict";
import test from "node:test";
import { soundTake } from "../src/boot.js";

const has = (...names) => {
	const all = new Set(names);
	return (ref) => all.has(ref);
};

test("SOUNDTAKE-1: one of the takes stands in for the recording that is missing", () => {
	const exists = has("ETTER03A", "ETTER03B");
	assert.equal(
		soundTake("ETTER03", exists, (min) => min),
		"ETTER03A",
	);
	assert.equal(
		soundTake("ETTER03", exists, (_min, max) => max),
		"ETTER03B",
	);
});

test("SOUNDTAKE-1: a recording that is there is played itself, and one without takes keeps its name for the log", () => {
	assert.equal(soundTake("WOLF01", has("WOLF01", "WOLF01A")), "WOLF01");
	assert.equal(soundTake("ALORA01", has()), "ALORA01");
	assert.equal(soundTake("LONGNAME", has("LONGNAMEA")), "LONGNAME", "a name has no ninth letter");
	assert.equal(soundTake("", has("A")), "");
});
