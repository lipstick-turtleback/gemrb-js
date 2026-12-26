// What the wizard "Prepare finer pictures" says.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { percent, shareOf, summary, timeLeft } from "./prepare-dialog.js";

test("the time that is left is said in round numbers, and not before it can be known", () => {
	const at = (seconds, part) => timeLeft(seconds * 1000, part);
	assert.match(at(2, 0.5), /^Working out/);
	assert.match(at(10, 0), /^Working out/);
	assert.equal(at(10, 0.5), "About 10 seconds to go");
	assert.equal(at(30, 0.5), "About 30 seconds to go");
	assert.equal(at(30, 0.33), "About 1 minute to go");
	assert.equal(at(60, 0.3), "About 2 minutes to go");
	assert.match(at(60, 1), /^Writing/);
});

test("the words count things, and the bar counts the time that they take", () => {
	const windows = { total: 1, done: 1, work: 420, worked: 420, pictures: 1, bytes: 2_500_000 };
	const icons = { total: 1500, done: 0, work: 580, worked: 0, pictures: 0, bytes: 0 };
	const { part, text } = summary({ kinds: [windows, icons] });
	assert.equal(part, 0.42);
	assert.equal(text, "1 of 1,501 done, 1,500 to go · 1 pictures, 2.5 MB");
	assert.equal(shareOf({ done: 1, total: 4 }), 0.25, "without a known cost each counts the same");
	assert.equal(shareOf({ done: 0, total: 0 }), 1);
});

test("a hundred percent is said only at the end", () => {
	assert.deepEqual([0, 0.29, 0.999, 1].map(percent), ["0%", "29%", "99%", "100%"]);
});
