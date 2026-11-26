// Interface.h vocabularies: STAT_CON_* (:204–209), STAT_INT_* (:215–217),
// AUTOPAUSE (:170–182). Pinned values — table modes must match upstream.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AUTOPAUSE, STAT_CON, STAT_INT } from "../src/index.js";

test("STAT_CON modes (:204–209)", () => {
	assert.deepEqual(STAT_CON, {
		HP_NORMAL: 0,
		HP_WARRIOR: 1,
		HP_MIN: 2,
		HP_REGEN: 3,
		FATIGUE: 4,
		TNO_REGEN: 4,
	});
});

test("STAT_INT modes (:215–217)", () => {
	assert.deepEqual(STAT_INT, { LEARN: 0, MAXLEVEL: 1, MAXNUMBER: 2 });
});

test("AUTOPAUSE bit numbers (:170–182)", () => {
	assert.equal(AUTOPAUSE.UNUSABLE, 0);
	assert.equal(AUTOPAUSE.SPELLCAST, 9);
	assert.equal(AUTOPAUSE.GENERIC, 10);
});
