// Synthetic pin for AddXPCore (GSUtils.cpp:2519–2548): xplist value lookup, P_ prefix
// party split, divide flag, no-table noop.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { addXPCore } from "../src/core/GameScript/GSUtils.js";

function mk(xpvalue) {
	const shared = [];
	const shown = [];
	return {
		shared,
		shown,
		runtime: {
			hasFeature: () => false,
			gameData: { loadTable: () => (xpvalue === null ? null : { queryField: () => xpvalue }) },
			matching: { game: { shareXP: (n, d) => shared.push([n, d]) } },
			displaymsg: { displayStringRef: (...args) => shown.push(args) },
			hasFeedback: () => true,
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

test("AddXPCore: the XP message is a strref with GUIColors::XPCHANGE and STRING_FLAGS::SOUND", () => {
	// GSUtils.cpp:2529–2531 — `displaymsg->DisplayString(ieStrRef(int0), XPCHANGE, SOUND)`.
	// The port used to call a one-argument displayString seam, which printed the strref number.
	const t = mk("500");
	addXPCore({ int0Parameter: 4242, string0Parameter: "ROW" }, t.runtime, false);
	assert.deepEqual(t.shown, [[4242, GUIColors.XPCHANGE, STRING_FLAGS.SOUND]]);
	assert.deepEqual(t.shared, [[500, 0]]);
});

test("AddXPCore: no message for a non-positive strref or without FT_MISC", () => {
	const none = mk("500");
	addXPCore({ int0Parameter: 0, string0Parameter: "ROW" }, none.runtime, false);
	assert.deepEqual(none.shown, []);
	const noFeedback = mk("500");
	noFeedback.runtime.hasFeedback = () => false;
	addXPCore({ int0Parameter: 4242, string0Parameter: "ROW" }, noFeedback.runtime, false);
	assert.deepEqual(noFeedback.shown, []);
});
