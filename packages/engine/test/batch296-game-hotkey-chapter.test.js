// Round 673 (Batch 296): Game SendHotKey + IncrementChapter.
// Faithful pins for SendHotKey (Game.cpp:526–533) and IncrementChapter
// (Game.cpp:1378–1388).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, PCStatsStruct, TRIGGER } from "../src/index.js";

const mkActor = (o = {}) => ({
	Selected: 1,
	triggers: [],
	isSelected() {
		return this.Selected === 1;
	},
	addTrigger(t) {
		this.triggers.push(t);
	},
	...o,
});

test("SendHotKey: queues a hotkey trigger on each selected actor (Game.cpp:1333–1340)", () => {
	const g = new Game();
	const a = mkActor();
	const b = mkActor({ Selected: 0 }); // not selected
	g.selected = [a, b];
	g.sendHotKey(42);
	assert.equal(a.triggers.length, 1);
	assert.equal(a.triggers[0].triggerID, TRIGGER.hotkey);
	assert.equal(a.triggers[0].param1, 42);
	assert.equal(b.triggers.length, 0, "non-selected actor skipped");
});

test("SendHotKey: empty selection is a no-op (Game.cpp:1334)", () => {
	const g = new Game();
	g.selected = [];
	assert.doesNotThrow(() => g.sendHotKey(7));
});

test("IncrementChapter: bumps CHAPTER and clears per-chapter kill stats (Game.cpp:1378–1388)", () => {
	const g = new Game();
	g.locals.set("CHAPTER", 2);
	const stats = new PCStatsStruct();
	stats.KillsChapterXP = 100;
	stats.KillsChapterCount = 5;
	stats.KillsTotalXP = 999; // must be preserved
	g.pcs = [{ PCStats: stats }];
	g.incrementChapter();
	assert.equal(g.locals.find("CHAPTER").value, 3, "CHAPTER incremented");
	assert.equal(stats.KillsChapterXP, 0);
	assert.equal(stats.KillsChapterCount, 0);
	assert.equal(stats.KillsTotalXP, 999, "total stats preserved");
});

test("IncrementChapter: creates CHAPTER when absent (Game.cpp:1381)", () => {
	const g = new Game();
	g.pcs = [];
	g.incrementChapter();
	assert.equal(g.locals.find("CHAPTER").value, 1, "created at 1");
});

test("IncrementChapter (Game.cpp:1378–1389): NO_NEW_VARIABLES does not create CHAPTER", () => {
	const g = new Game({ hasFeature: (f) => f === 60 /* GFFlags.NO_NEW_VARIABLES */ });
	g.pcs = [];
	g.incrementChapter();
	assert.equal(g.locals.find("CHAPTER"), undefined, "noCreate blocks creation");
});
