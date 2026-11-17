// Synthetic pin for match_ids (EffectQueue.cpp:180–243): value 0 always matches;
// EA (table 2) delegates to idAllegiance.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { matchIds } from "../src/core/EffectQueue.js";

test("match_ids: value 0 always matches", () => {
	assert.equal(matchIds({}, 2, 0), true);
});

test("match_ids: EA delegates to idAllegiance", () => {
	const yes = matchIds({}, 2, 5, { idAllegiance: () => true });
	const no = matchIds({}, 2, 5, { idAllegiance: () => false });
	assert.equal(yes, true);
	assert.equal(no, false);
});
