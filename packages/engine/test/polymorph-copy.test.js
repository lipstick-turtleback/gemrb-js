// Synthetic pin for PolymorphCopyCore (GSUtils.cpp:732–744): copies animation id, armor
// type, 7 colors, and short/long name from src to tar.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { polymorphCopyCore } from "../src/core/GameScript/GSUtils.js";

test("PolymorphCopyCore: copies stats + names", () => {
	const stats = { [IE.IE_ANIMATION_ID]: 0x6005, [IE.IE_ARMOR_TYPE]: 3 };
	for (let i = 0; i < 7; i++) stats[IE.IE_COLORS + i] = 10 + i;
	const src = {
		getStat: (k) => stats[k] ?? 0,
		getShortName: () => "Short",
		getName: () => "Long Name",
	};
	const set = {};
	const names = {};
	const tar = { setBase: (k, v) => (set[k] = v), setName: (n, w) => (names[w] = n) };
	polymorphCopyCore(src, tar);
	assert.equal(set[IE.IE_ANIMATION_ID], 0x6005);
	assert.equal(set[IE.IE_ARMOR_TYPE], 3);
	for (let i = 0; i < 7; i++) assert.equal(set[IE.IE_COLORS + i], 10 + i);
	assert.equal(names[0], "Short");
	assert.equal(names[1], "Long Name");
});
