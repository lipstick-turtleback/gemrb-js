// Interface::UpdateWorldMap (Interface.cpp:2624–2652): the new array replaces
// the store, WorldMapName[0] is re-armed, and previously existing areas keep
// their status (SET). A failed stream/plugin open logs and leaves the old map.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	getToken,
	getWorldMapNames,
	roll,
	setWorldMap,
	updateWorldMap,
} from "../src/core/Interface.js";

function fakeMap(entries) {
	return {
		getEntryCount: () => entries.length,
		getEntry: (i) => entries[i],
		getArea: (ref) => entries.find((e) => e.AreaResRef === ref) ?? null,
	};
}

function entry(ref, status) {
	return {
		AreaResRef: ref,
		getAreaStatus: () => status,
		setAreaStatus(v, op) {
			assert.equal(op, 0); // BitOp.SET (globals.js:125)
			this.status = v;
		},
		status,
	};
}

test("failed open leaves the store untouched", () => {
	const old = { getWorldMap: () => fakeMap([entry("ar0001", 7)]) };
	setWorldMap(old);
	updateWorldMap("wmfail", { getResourceStream: () => null, makeWorldMapMgr: () => null });
	assert.equal(getWorldMapNames()[0], "WORLDMAP"); // :2651 not reached
});

test("carry-over copies area status by resref (:2639–2648)", () => {
	const VISITED = 4;
	const old = { getWorldMap: () => fakeMap([entry("ar0001", VISITED), entry("arzzzz", VISITED)]) };
	setWorldMap(old);
	const next = fakeMap([entry("ar0001", 0), entry("ar0002", 0)]);
	updateWorldMap("wmp2", {
		getResourceStream: () => ({ bytes: 1 }),
		makeWorldMapMgr: () => ({
			open: () => true,
			getWorldMapArray: () => ({ getWorldMap: () => next }),
		}),
	});
	assert.equal(next.getArea("ar0001").status, VISITED); // survived
	assert.equal(next.getArea("ar0002").status, 0); // untouched
	assert.equal(getWorldMapNames()[0], "wmp2"); // :2651
});

test("GetToken fallback (:2021–2029) and Roll guards (:2250–2265)", () => {
	assert.equal(getToken("nope", "fb"), "fb");
	assert.equal(roll(0, 6, 3), 3);
	assert.equal(roll(3, 0, 2), 2);
	assert.equal(roll(101, 6, 0), 303); // dice*size/2 shortcut (:2258–2260)
});
