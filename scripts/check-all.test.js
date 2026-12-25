// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { whatFailed } from "./check-all.mjs";

test("a failed part shows its failing tests, or its end", () => {
	const log = [
		"✖ early (1ms)",
		...Array(40).fill("noise"),
		"✖ failing tests:",
		"",
		"✖ early (1ms)",
		"Tests: 1",
	];
	assert.deepEqual(whatFailed("test", `${log.join("\n")}\n`), log.slice(41));
	assert.equal(whatFailed("check", log.join("\n")).length, 25);
	assert.deepEqual(whatFailed("test", "killed\n"), ["killed"]);
});
