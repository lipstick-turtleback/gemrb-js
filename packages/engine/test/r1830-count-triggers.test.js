// SPDX-License-Identifier: GPL-2.0-or-later
// r1830 (plan §7.1 step 2): the count/morale trigger family in StatTriggerLinks.js carried
// `verified, unit-tested` markers on bodies no test exercised. Oracles:
// NumCreatures/LT/GT (Triggers.cpp:2406–2470), the *MyLevel trio (:2416–2479),
// NumCreatureVsParty* (:2481–2500) and its PartyLevelVs aliases (GameScript.cpp:384–386),
// Morale/GT/LT (:2502–2545).

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { TRIGGER } from "../src/core/Scriptable/Scriptable.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** A sender actor: the *MyLevel trio reads GetXPLevel(true), morale reads a stat. */
function mkSender({ level = 1, morale = 0 } = {}) {
	const sender = {
		Type: ScriptableType.ST_ACTOR,
		lastTriggers: [],
		getXPLevel: () => level,
		getGlobalID: () => 7,
		getStat: (stat) => (stat === IE.IE_MORALEBREAK ? morale : 0),
		setLastTrigger: (id, gid) => sender.lastTriggers.push([id, gid]),
	};
	return sender;
}

/** A controlled runtime: counts are explicit, so the arithmetic is the only variable. */
function rt({ count = 0, levelCount = 0, party = 0, target = null } = {}) {
	return {
		matching: {
			getObjectCount: () => count,
			getObjectLevelCount: () => levelCount,
			getScriptableFromObject: () => target,
			game: { getPartySize: () => party },
		},
	};
}

const trig = (int0Parameter = 0) => ({ int0Parameter });

test("NumCreatureLT/GT compare the object count against int0 (Triggers.cpp:2433–2438, 2460–2465)", () => {
	assert.equal(handlers.numcreaturelt(mkSender(), trig(4), rt({ count: 3 })), 1);
	assert.equal(handlers.numcreaturelt(mkSender(), trig(4), rt({ count: 4 })), 0, "strictly less");
	assert.equal(handlers.numcreaturegt(mkSender(), trig(4), rt({ count: 5 })), 1);
	assert.equal(
		handlers.numcreaturegt(mkSender(), trig(4), rt({ count: 4 })),
		0,
		"strictly greater",
	);
});

test("the *MyLevel trio compares against GetXPLevel(true) and swaps the count source on int0 (Triggers.cpp:2416–2479)", () => {
	const sender = mkSender({ level: 5 });
	// int0 = 0 reads the plain object count; a non-zero int0 reads the level count.
	assert.equal(handlers.numcreaturesatmylevel(sender, trig(0), rt({ count: 5, levelCount: 1 })), 1);
	assert.equal(
		handlers.numcreaturesatmylevel(sender, trig(1), rt({ count: 1, levelCount: 5 })),
		1,
		"int0 switches to GetObjectLevelCount",
	);
	assert.equal(handlers.numcreaturesltmylevel(sender, trig(0), rt({ count: 4 })), 1);
	assert.equal(handlers.numcreaturesltmylevel(sender, trig(0), rt({ count: 5 })), 0, "not less");
	assert.equal(handlers.numcreaturesgtmylevel(sender, trig(0), rt({ count: 6 })), 1);
	assert.equal(handlers.numcreaturesgtmylevel(sender, trig(0), rt({ count: 5 })), 0, "not greater");

	// A non-actor sender answers 0 without consulting the counters (triggers.cpp casts first).
	const box = { Type: ScriptableType.ST_CONTAINER };
	for (const name of ["numcreaturesatmylevel", "numcreaturesltmylevel", "numcreaturesgtmylevel"]) {
		assert.equal(handlers[name](box, trig(1), rt({ levelCount: 5 })), 0, name);
	}
});

test("NumCreatureVsParty subtracts the party size before comparing (Triggers.cpp:2481–2500)", () => {
	const r = rt({ count: 6, party: 2 });
	assert.equal(handlers.numcreaturevsparty(mkSender(), trig(4), r), 1, "6 − 2 == 4");
	assert.equal(handlers.numcreaturevsparty(mkSender(), trig(5), r), 0);
	assert.equal(handlers.numcreaturevspartygt(mkSender(), trig(3), r), 1, "6 − 2 > 3");
	assert.equal(handlers.numcreaturevspartygt(mkSender(), trig(4), r), 0);
	assert.equal(handlers.numcreaturevspartylt(mkSender(), trig(5), r), 1, "6 − 2 < 5");
	assert.equal(handlers.numcreaturevspartylt(mkSender(), trig(4), r), 0);
});

test("PartyLevelVs/GT/LT are the same handlers as NumCreatureVsParty (GameScript.cpp:384–386)", () => {
	assert.equal(handlers.partylevelvs, handlers.numcreaturevsparty);
	assert.equal(handlers.partylevelvsgt, handlers.numcreaturevspartygt);
	assert.equal(handlers.partylevelvslt, handlers.numcreaturevspartylt);
});

test("Morale/GT/LT compare IE_MORALEBREAK and mark the target (Triggers.cpp:2502–2545)", () => {
	const target = mkSender({ morale: 8 });
	const sender = mkSender();
	assert.equal(handlers.morale(sender, trig(8), rt({ target })), 1);
	assert.deepEqual(sender.lastTriggers, [[TRIGGER.morale, target.getGlobalID()]]);
	assert.equal(handlers.morale(sender, trig(9), rt({ target })), 0);
	assert.equal(handlers.moralegt(sender, trig(7), rt({ target })), 1);
	assert.equal(handlers.moralegt(sender, trig(8), rt({ target })), 0, "strictly greater");
	assert.equal(handlers.moralelt(sender, trig(9), rt({ target })), 1);
	assert.equal(handlers.moralelt(sender, trig(8), rt({ target })), 0, "strictly less");
	assert.equal(handlers.morale(sender, trig(8), rt({ target: null })), 0, "no resolved actor");
});
