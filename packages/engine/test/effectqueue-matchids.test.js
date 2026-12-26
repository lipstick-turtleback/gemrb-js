// Synthetic pin for match_ids (EffectQueue.cpp:180–243): value 0 always matches;
// EA (table 2) delegates to idAllegiance.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { matchIds } from "../src/core/EffectQueue.js";

test("match_ids: value 0 always matches", () => {
	assert.equal(matchIds({}, 2, 0), true);
});

test("match_ids: EA goes through GameScript::ID_Allegiance on the target's EA (EffectQueue.cpp:193–194)", async () => {
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const actor = (ea) => ({ getStat: (stat) => (stat === IE.IE_EA ? ea : 0) });
	assert.equal(matchIds(actor(IE.EA_ENEMY), 2, IE.EA_EVILCUTOFF), true);
	assert.equal(matchIds(actor(IE.EA_PC), 2, IE.EA_EVILCUTOFF), false);
	assert.equal(matchIds(actor(IE.EA_PC), 2, IE.EA_GOODCUTOFF), true);
	assert.equal(matchIds(actor(IE.EA_NEUTRAL), 2, IE.EA_NEUTRAL), true, "exact EA");
});

test("match_ids: CLASS compares the active class, table 9 the class mask (EffectQueue.cpp:226–238)", () => {
	const actor = { getActiveClass: () => 7, getClassMask: () => 0b11, getStat: () => 0 };
	assert.equal(matchIds(actor, 5, 7), true);
	assert.equal(matchIds(actor, 5, 2), false);
	assert.equal(matchIds(actor, 9, 0b10), true);
	assert.equal(matchIds(actor, 9, 0b100), false);
});
