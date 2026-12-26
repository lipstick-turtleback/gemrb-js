// SPDX-License-Identifier: GPL-2.0-or-later
// r2143 — round-49 pins: a ground pile's name field, the merge guard and the clock seam's
// diagnostic (round-48 audit, GP48-1/GP48-2/GT48-2; GP48-3 was disproven while pinning it).
//
// A ground pile is a plain `Container` with `containerType == IE_CONTAINER_PILE`; there is no
// ground-pile API in GemRB (see the audit's disproven premises). These cases pin the four places
// the port disagreed with `AREImporter.cpp` / `Map.cpp` / `Scriptable.cpp`.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { AreaMap } from "../src/core/Map.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const container = (over = {}) => ({
	name: "",
	pos: { x: 1, y: 1 },
	type: 0,
	lockDifficulty: 0,
	flags: 0,
	trapDetectionDifficulty: 0,
	trapRemovalDifficulty: 0,
	trapped: 0,
	trapDetected: 0,
	launchPos: { x: 0, y: 0 },
	bbox: { x: 0, y: 0, w: 0, h: 0 },
	itemIndex: 0,
	itemCount: 0,
	script: "",
	vertexCount: 0,
	triggerRange: 0,
	keyResRef: "",
	openFailureText: 0,
	...over,
});

const entities = (over = {}) => ({
	actors: [],
	infoPoints: [],
	spawns: [],
	entrances: [],
	containers: [],
	doors: [],
	items: [],
	animations: [],
	ambients: [],
	notes: [],
	variables: [],
	traps: [],
	vertices: [],
	...over,
});

/** PutContainers/PutItems round trip (AREImporter.cpp:2035–2109). */
const roundTrip = (e) => {
	const bytes = serializeAre({ entities: e, are: {}, version: 0 });
	return parseAreEntities(bytes, parseAre({ name: "t.are", bytes }));
};

test("GP48-1: a container's 32-byte name field is the editor name alone", () => {
	// PutContainers (AREImporter.cpp:2069) writes `GetOriginalName()`. The port appended
	// `|| getScriptName()`, which saved a heap-composed `heap_77.79` for a pile `Map::GetPile`
	// created at runtime where GemRB writes 32 zero bytes. The serialization itself is one line,
	// so the case pins the shape: no `getScriptName` on the name path.
	const source = readFileSync(join(SRC, "plugins/AREImporter/AREImporter.js"), "utf8");
	const at = source.indexOf('name: c.OriginalName ?? ""');
	assert.ok(at > 0, "the container name is the original name, with no script-name fallback");
	const around = source.slice(at - 400, at + 60);
	assert.ok(
		!around.includes("getScriptName()"),
		"no getScriptName fallback sits on the container-name path",
	);
	// and a named container still carries its name through the file
	const back = roundTrip(entities({ containers: [container({ name: "CHEST_01" })] }));
	assert.equal(back.containers[0].name, "CHEST_01");
});

test("GP48-2: an undroppable duplicate logs and takes a new slot instead of throwing (Map.cpp:3171)", () => {
	const writer = {
		messages: [],
		writeLogMessage(message) {
			this.messages.push(message);
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		const map = new AreaMap("pile-merge", null, {});
		map.isExplored = () => true;
		// the receiving pile already holds two copies that FindItem cannot reach: `CountItems`
		// counts by resref, `FindItem(resref, 0, skip)` also skips IE_INV_ITEM_UNDROPPABLE
		const undroppable = (resref) => ({
			ItemResRef: resref,
			Usages: [1, 0, 0],
			MaxStackAmount: 1,
			Flags: 0x00000100, // IE_INV_ITEM_UNDROPPABLE
		});
		const pile = {
			Pos: { x: 10, y: 10 },
			containerType: 4,
			items: [undroppable("REGHP1"), undroppable("REGHP1")],
		};
		// Container::AddItem is the pile's own method (it refreshes the ground icons)
		pile.addItem = (item) => {
			pile.items.push(item);
			return 0;
		};
		// the post-merge reshuffle removes and re-adds copies (Map.cpp:3199–3210)
		pile.removeItem = (i) => pile.items.splice(i, 1)[0];
		pile.inventory = {
			items: pile.items,
			getSlotCount: () => pile.items.length,
			getSlotItem: (i) => pile.items[i],
			countItems: (resref) => pile.items.filter((i) => i.ItemResRef === resref).length,
			findItem: (resref, _flags, skip = 0) => {
				// the oracle's FindItem skips undroppables, so a skip past the droppable set is -1
				const matches = pile.items.filter(
					(i) => i.ItemResRef === resref && !(i.Flags & 0x00000100),
				);
				return matches[skip] ? pile.items.indexOf(matches[skip]) : -1;
			},
			mergeItems: () => 1,
			addItem: (item) => {
				pile.items.push(item);
				return 0;
			},
		};
		const donor = {
			Pos: { x: 10, y: 10 },
			containerType: 4,
			items: [{ ItemResRef: "REGHP1", Usages: [0, 0, 0], MaxStackAmount: 1, Flags: 0 }],
		};
		donor.inventory = {
			getSlotCount: () => donor.items.length,
			getSlotItem: (i) => donor.items[i],
		};
		// Container::RemoveItem is the pile's own method, not the inventory's
		donor.removeItem = (i) => donor.items.splice(i, 1)[0];
		map.tileMap = { getContainers: () => [donor], cleanupContainer: () => true };
		map.objectStencils = new Map();
		map.getPile = () => pile;

		assert.doesNotThrow(() => map.moveVisibleGroundPiles({ x: 10, y: 10 }));
		assert.equal(pile.items.length, 3, "the donor's item got a slot of its own");
		const warned = writer.messages.filter(
			(m) => m.level === LogLevel.WARNING && /MergePiles/.test(m.message),
		);
		assert.equal(warned.length, 1, "the unreconciled count is logged (rule 12)");
		assert.match(warned[0].message, /REGHP1/);
	} finally {
		removeLogWriter(writer);
	}
});

test("GT48-2: a Scriptable with no clock seam answers 0 and says so once", () => {
	const writer = {
		messages: [],
		writeLogMessage(message) {
			this.messages.push(message);
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		const first = new Scriptable(0, {}); // (type, services)
		assert.equal(first.svc().getGameTime(), 0, "the fallback is still 0");
		const second = new Scriptable(0, {});
		assert.equal(second.svc().getGameTime(), 0, "the value does not change");
		const warnings = writer.messages.filter(
			(m) => m.level === LogLevel.WARNING && /getGameTime/.test(m.message),
		);
		assert.equal(warnings.length, 1, "one diagnostic per process, not one per scriptable");

		// a supplied game wins, and nothing is logged
		const before = writer.messages.length;
		const withGame = new Scriptable(0, { game: { gameTime: 4242 } });
		assert.equal(withGame.svc().getGameTime(), 4242);
		assert.equal(writer.messages.length, before, "a live seam is silent");
	} finally {
		removeLogWriter(writer);
	}
});
