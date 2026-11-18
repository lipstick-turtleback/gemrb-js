// Synthetic pin for AddXPCore (GSUtils.cpp:2519–2548): xplist value lookup, P_ prefix
// party split, divide flag, no-table noop.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { addXPCore } from "../src/core/GameScript/ActionLinks.js";

function mk(xpvalue) {
	const shared = [];
	return {
		shared,
		runtime: {
			hasFeature: () => false,
			gameData: { loadTable: () => (xpvalue === null ? null : { queryField: () => xpvalue }) },
			matching: { game: { shareXP: (n, d) => shared.push([n, d]) } },
			displayString: () => {},
			playDefaultSound: () => {},
		},
	};
}

test("AddXPCore: plain value not divided", () => {
	const t = mk("500");
	addXPCore({ int0Parameter: 0, string0Parameter: "ROW" }, t.runtime, false);
	assert.deepEqual(t.shared, [[500, 0]]);
});

test("AddXPCore: P_ prefix divides among party", () => {
	const t = mk("P_600");
	addXPCore({ int0Parameter: 0, string0Parameter: "ROW" }, t.runtime, false);
	assert.deepEqual(t.shared, [[600, 1]]);
});

test("AddXPCore: divide flag forces split", () => {
	const t = mk("300");
	addXPCore({ int0Parameter: 0, string0Parameter: "ROW" }, t.runtime, true);
	assert.deepEqual(t.shared, [[300, 1]]);
});

test("AddXPCore: missing table noop", () => {
	const t = mk(null);
	addXPCore({ int0Parameter: 0, string0Parameter: "ROW" }, t.runtime, false);
	assert.deepEqual(t.shared, []);
});
