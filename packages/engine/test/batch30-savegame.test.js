// Batch 30 SaveGame data shape (round 406, partial): the save-slot fields,
// inline getters, constructor (fs/manager injected) and lazy GetGameDate.
// The resource accessors (GetPortrait/GetGame/...) are stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { SaveGame } from "../src/index.js";

test("SaveGame constructor sets fields (SaveGame.h:62–69, SaveGameIterator.cpp:113–129)", () => {
	const sg = new SaveGame("/saves/slot1", "My Save", "BALDUR", "slot1", 3, 7);
	assert.equal(sg.getPath(), "/saves/slot1");
	assert.equal(sg.getName(), "My Save");
	assert.equal(sg.getPrefix(), "BALDUR");
	assert.equal(sg.getSlotName(), "slot1");
	assert.equal(sg.getPortraitCount(), 3);
	assert.equal(sg.getSaveID(), 7);
	assert.equal(sg.getDate(), "n/a", "no mtime service → n/a");
});

test("SaveGame date + manager source injected (SaveGameIterator.cpp:119–127)", () => {
	const sources = [];
	const sg = new SaveGame("/s", "N", "P", "s", 1, 1, {
		getSaveDate: () => "Wed 01 Jan 2025",
		manager: { addSource: (p, n) => sources.push([p, n]) },
	});
	assert.equal(sg.getDate(), "Wed 01 Jan 2025");
	assert.deepEqual(sources, [["/s", "N"]]);
});

test("SaveGame GetGameDate lazy parse (SaveGameIterator.cpp:167–172)", () => {
	let calls = 0;
	const sg = new SaveGame("/s", "N", "P", "s", 1, 1, {
		parseGameDate: () => {
			calls++;
			return "Day 1";
		},
	});
	assert.equal(sg.getGameDate(), "Day 1");
	assert.equal(sg.getGameDate(), "Day 1");
	assert.equal(calls, 1, "cached after first parse");
});

test("SaveGame ID tag (SaveGameIterator.cpp:39)", () => {
	assert.equal(SaveGame.ID.description, "SaveGame");
});

// ── stage 2: resource accessors ─────────────────────────────────────────────

test("GetPortrait bounds + sprite (SaveGameIterator.cpp:131–141)", () => {
	const sprite = { id: "portrait" };
	const sg = new SaveGame("/s", "N", "P", "s", 2, 1, {
		manager: {
			getResourceHolder: (name) => (name === "PORTRT1" ? { getSprite2D: () => sprite } : null),
		},
	});
	assert.equal(sg.getPortrait(1), sprite);
	assert.equal(sg.getPortrait(3), null, "index > PortraitCount");
	assert.equal(sg.getPortrait(2), null, "missing resource");
});

test("GetPreview / GetGame / GetSave / GetWmap streams (SaveGameIterator.cpp:143–165)", () => {
	const streams = [];
	const sg = new SaveGame("/s", "N", "BALDUR", "s", 1, 1, {
		worldMapName: ["worldmap"],
		manager: {
			getResourceHolder: (name) => (name === "BALDUR" ? { getSprite2D: () => "preview" } : null),
			getResourceStream: (name, classId) => {
				streams.push([name, classId]);
				return { name };
			},
		},
	});
	assert.equal(sg.getPreview(), "preview");
	assert.equal(sg.getGame().name, "BALDUR");
	assert.equal(sg.getSave().name, "BALDUR");
	assert.equal(sg.getWmap(0).name, "worldmap");
	assert.equal(streams.length, 3);
});
