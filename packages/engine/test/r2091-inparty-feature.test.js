// SPDX-License-Identifier: GPL-2.0-or-later
// TRG-1 (r2091): InParty passes the game's IN_PARTY_ALLOWS_DEAD feature, not a constant.
// Triggers.cpp:326-329 — the trigger handler is InParty(Sender, parameters,
// core->HasFeature(GFFlags::IN_PARTY_ALLOWS_DEAD)); globals.h:109 documents the flag as
// "all except bg2", which globals.js:96 carries as 70.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** A party PC stub: validTarget(NO_DEAD) answers 0 while dead, like Actor::ValidTarget. */
function mkPC({ dead = false, avatarRemoval = 0, slot = 0 } = {}) {
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		InParty: slot + 1,
		getStat: (stat) => (stat === IE.IE_AVATARREMOVAL ? avatarRemoval : 0),
		validTarget: (mask) => (dead && mask === GA.NO_DEAD ? 0 : 1),
		getGlobalID: () => 11,
		setLastTrigger: () => {
			actor.lastTrigger = true;
		},
	};
	return actor;
}

function rt(actor, { feature }) {
	return {
		matching: {
			getScriptableFromObject: () => actor,
			game: { inParty: () => 0 }, // slot 0: in the party
		},
		hasFeature: (flag) => (flag === GFFlags.IN_PARTY_ALLOWS_DEAD ? feature : false),
	};
}

const trigger = { int0Parameter: 0 };

test("TRG-1: inparty honours IN_PARTY_ALLOWS_DEAD (Triggers.cpp:326-329)", () => {
	// Triggers.cpp:301-329 tests *Sender* unless the trigger names an object, so the PC is the
	// sender here; the object arm is exercised separately below.
	const dead = mkPC({ dead: true });
	// BG2 and ToB are the only games without the feature: a dead PC fails the trigger.
	assert.equal(
		handlers.inparty(dead, trigger, rt(dead, { feature: false })),
		0,
		"no feature - NO_DEAD gate",
	);
	// bg1, how, iwd, iwd2, pst and pstee set it - a dead PC stays a party member.
	assert.equal(
		handlers.inparty(dead, trigger, rt(dead, { feature: true })),
		1,
		"feature on - dead PC counts",
	);
	// The object arm answers for the named object, not the sender.
	assert.equal(
		handlers.inparty(mkPC(), { int0Parameter: 0, objectParameter: 1 }, rt(dead, { feature: true })),
		1,
		"object arm",
	);

	// A live PC passes either way.
	const live = mkPC();
	assert.equal(handlers.inparty(live, trigger, rt(live, { feature: false })), 1);
	assert.equal(handlers.inparty(live, trigger, rt(live, { feature: true })), 1);

	// The maze/removal gate sits inside the same guard: with the feature on it is skipped too.
	const removed = mkPC({ avatarRemoval: 1 });
	assert.equal(
		handlers.inparty(removed, trigger, rt(removed, { feature: true })),
		1,
		"feature on - the AVATARREMOVAL gate is inside the !allowdead branch (:313)",
	);
	assert.equal(
		handlers.inparty(removed, trigger, rt(removed, { feature: false })),
		0,
		"feature off - an avatar-removed actor cannot pass",
	);

	// The always-allow variant ignores the game's feature entirely.
	assert.equal(handlers.inpartyallowdead(dead, trigger, rt(dead, { feature: false })), 1);

	// A non-party NPC fails both.
	const outsider = mkPC();
	const outsiderRuntime = {
		matching: { getScriptableFromObject: () => outsider, game: { inParty: () => -1 } },
		hasFeature: () => true,
	};
	assert.equal(handlers.inparty(outsider, trigger, outsiderRuntime), 0);
});
