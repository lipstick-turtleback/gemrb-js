// W18-S3-01 (Wave-18 S3-01) — the doc block above `Actor.checkOnDeath`.
//
// Wave 17 (W17-S3-01) fixed the body: `${scriptName}_DEAD` now goes through `deathVariable`,
// i.e. `ieVariable`'s 32-character buffer plus upstream's ERROR line (Actor.cpp:5905–5914,
// CString.h:156–165). The comment above it was never rewritten, so it still called the method
// "known divergent", quoted the pre-r2190 body, pointed at a ledger row that has been closed
// (`fixed r2190`) and declared that the method deliberately carried no tier marker.
//
// Pinned here: (a) the law the block now documents really holds — an over-long script name is
// logged and its `${scriptName}_DEAD` key is truncated to 32 characters in the game's variable
// store; (b) the block no longer claims the divergence and carries the house tier marker.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	removeLogWriter,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Actor, IE, IE_ANI } from "../src/index.js";

const source = readFileSync(new URL("../src/core/Scriptable/Actor.js", import.meta.url), "utf8");

toggleLogging(true);
const lines = [];
const writer = {
	writeLogMessage(msg) {
		if (msg.owner === "Actor") lines.push([msg.level, msg.message]);
	},
	flush() {},
};
addLogWriter(writer);

/** A spent, non-party corpse whose only interesting property is its script name. */
function deadActor(scriptName) {
	const updates = [];
	const locals = {
		updateOrCreate: (key, value) => updates.push([key, value]),
		incrementOrCreate: (key) => updates.push([key, null]),
	};
	const kaputz = { updateOrCreate: () => {}, incrementOrCreate: () => {} };
	const game = { protagonistMode: 1, getPC: () => null, gameTime: 100, locals, kaputz };
	const actor = new Actor({
		game,
		gameControl: { dialogHandler: { inDialog: () => false } },
		hasFeature: () => false,
		loadSymbol: () => -1,
	});
	actor.svc = () => ({
		gameDifficulty: 2,
		pstflags: false,
		getTime: () => ({ day_size: 21600, defaultTicksPerSec: 15 }),
	});
	actor.InternalFlags = IF.REALLYDIED;
	actor.LastDamageType = 0;
	actor.CurrentAction = null;
	actor.getNextAction = () => null;
	actor.getStance = () => IE_ANI.AWAKE;
	actor.getScriptName = () => scriptName;
	actor.AppearanceFlags = 0;
	actor.KillVar = "KillVar";
	actor.IncKillVar = "IncKill";
	actor.SetDeathVar = 1;
	actor.IncKillCount = 0;
	actor.DeathCounters = [];
	actor.Timers = { removalTime: 0 };
	actor.AreaName = "AR0001";
	actor.inventory = { destroyItem: () => {}, getSlotItem: () => null };
	actor.dropItem = () => {};
	actor.clearCurrentStanceAnims = () => {};
	actor.clearActions = () => {};
	actor.getDeathVarFormat = () => "DEAD_{}";
	actor.persistent = () => false;
	return { actor, updates, kaputz };
}

const DEAD_KEY = (name) => `${name}_DEAD`;

test("checkOnDeath truncates an over-long death key and logs it (Actor.cpp:5905–5914)", () => {
	lines.length = 0;
	const scriptName = "A".repeat(40);
	const game2 = deadActor(scriptName);
	game2.actor.checkOnDeath();
	const written = game2.updates.find(([key]) => key.startsWith("A"));
	assert.ok(written, "the death global is written");
	assert.equal(written[0].length, 32, "ieVariable is FixedSizeString<32> (CString.h:156–165)");
	assert.equal(written[0], DEAD_KEY(scriptName).slice(0, 32), "and it is the truncated key");
	assert.equal(written[1], 1, "always set to 1 (Actor.cpp:5912)");
	const logged = lines.find(
		([level, text]) => level === LogLevel.MESSAGE && /death globals/.test(text),
	);
	assert.ok(logged, "the over-long name is noted, not a silent different key");
	assert.match(logged[1], /is too long for generating death globals/);
});

test("a name that fits is written whole and stays silent", () => {
	lines.length = 0;
	const game3 = deadActor("IMOEN");
	game3.actor.checkOnDeath();
	const written = game3.updates.find(([key]) => key === DEAD_KEY("IMOEN"));
	assert.deepEqual(written, [DEAD_KEY("IMOEN"), 1]);
	assert.deepEqual(lines, [], "no ERROR for a name ieVariable can hold");
});

test("the doc block states the current law, not the pre-r2190 divergence", () => {
	const block = source.slice(0, source.indexOf("\tcheckOnDeath()"));
	const blockStart = block.lastIndexOf("\n\t/**", block.length - 2000);
	const doc = block.slice(blockStart);
	assert.match(doc, /Actor\.cpp:5826–5960/, "the method keeps its oracle span");
	assert.match(doc, /Actor\.cpp:5905–5914/, "the guarded limb cites its lines");
	assert.match(doc, /deathVariable/, "and names the helper that carries the law");
	assert.match(doc, /— verified, unit-tested \(/, "the house tier marker is back");
	assert.doesNotMatch(doc, /known divergent/, "the method is not divergent any more");
	assert.doesNotMatch(doc, /still builds/, "the pre-r2190 body is not described as current");
	assert.doesNotMatch(doc, /\bW17-S3-01\b/, "the closed ledger row is not the reader's pointer");
	assert.doesNotMatch(doc, /found-issues\.md/, "nor does it point into the ledger");
});

test.after(() => removeLogWriter(writer));
