// SPDX-License-Identifier: GPL-2.0-or-later
// r2129 — round-36 pin (IWJ36-1), from audit-round36-iwd2-journal-date-2026-12-16.md.
//
// The IWD2 journal's date stamp is Python (`iwd2/GUIJRNL.py:27,66–71`): `GameTime // 4500`
// **floors**, `hours % 24` and `days % 365` are **non-negative**, while `int(hours / 24)` and
// `int(days / 365)` truncate. The port wrote `Math.trunc` and JS `%` for all of them, so a
// `GameTime` whose signed projection is negative — the binding hands the window an `int`
// (`GUIScript.cpp:5055–5057`) — printed a negative HOUR and day-and-month where the oracle's are
// wrapped. It is the same law round 33 fixed in the bg2 copy (JRN30-1); this is the IWD2 home.
import assert from "node:assert/strict";
import { test } from "node:test";
import { getGameTime } from "../src/GUIScripts/iwd2/GUIJRNL.js";

/** Python's `//` and `%` for a positive divisor — the oracle's own arithmetic. */
const pyFloorDiv = (a, b) => Math.floor(a / b);
const pyMod = (a, b) => ((a % b) + b) % b;

/** The oracle's `UpdateJournalWindow` stamp, transcribed from `iwd2/GUIJRNL.py:66–71`. */
function oracle(gameTime, seedTime, seedYear) {
	const time = gameTime | 0; // the binding's int
	const hours = pyFloorDiv(time, 4500);
	const days = Math.trunc(hours / 24); // int(hours/24)
	return {
		GAMEDAY: String(days),
		HOUR: String(pyMod(hours, 24)),
		DAYANDMONTH: Math.trunc(seedTime) + pyMod(days, 365),
		YEAR: String(seedYear + Math.trunc(days / 365)),
	};
}

test("IWJ36-1: the IWD2 journal stamp floors and wraps like Python", () => {
	// the negative-tick vector the JRN30-1 audit used, plus the operator boundaries
	const vectors = [
		0, 4499, 4500, 4501, 108_000, 108_001, -1, -4499, -4500, -4501, -108_000, -108_001, -10_000_000,
		10_000_000, 0x7fffffff, -0x80000000,
	];
	for (const time of vectors) {
		for (const [seedTime, seedYear] of [
			[0, 0],
			[3, 1273],
			[-1, 0],
		]) {
			assert.deepEqual(
				getGameTime(time, seedTime, seedYear),
				oracle(time, seedTime, seedYear),
				`GameTime ${time}, seeds ${seedTime}/${seedYear}`,
			);
		}
	}
});

test("IWJ36-1: the demonstrated divergence — a negative tick count still prints a wrapped clock", () => {
	// 0xFFFFFF01 = -255 ticks: hours = floor(-255 / 4500) = -1, so HOUR = -1 mod 24 = 23.
	// The pre-fix code computed trunc(-255 / 4500) = 0 and printed HOUR "0".
	const stamp = getGameTime(0xffffff01);
	assert.equal(stamp.HOUR, "23");
	// INT32_MIN: hours = floor(-2147483648 / 4500) = -477219, days = trunc(-477219/24) = -19884
	const big = getGameTime(-0x80000000);
	assert.equal(big.HOUR, "21"); // -477219 mod 24 = 21
	assert.equal(big.DAYANDMONTH, 191, "day-and-month is non-negative (Python % of -19884 by 365)");
	assert.equal(
		big.GAMEDAY,
		"-19884",
		"the day count itself is `int()`-truncated and stays negative",
	);
});
