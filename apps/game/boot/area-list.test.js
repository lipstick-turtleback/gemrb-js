// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { keyIndexView } from "@gemrb-js/engine/core/Resources/game-sources.js";
import { listAreaRefs } from "./area-list.js";

const entry = (resRef, type) => ({ resRef, type });

test("listAreaRefs: filters KEY entries to the ARE type, sorted and de-duplicated", () => {
	const entries = [
		entry("AR0602", 1010),
		entry("SW1H01", 1005),
		entry("AR0601", 1010),
		entry("ar0700", 1010),
		entry("AR0601", 1010),
		entry("SPWI112", 1008),
	];
	assert.deepEqual(listAreaRefs(entries, 1010), ["AR0601", "AR0602", "AR0700"]);
	assert.deepEqual(listAreaRefs([], 1010), []);
	assert.deepEqual(listAreaRefs([entry("AR0602", 1010)], 9999), [], "wrong type excluded");
});

test("listAreaRefs: reads the engine's real KEY index (regression: empty picker after the NUL key format)", () => {
	const keySource = {
		resources: new Map([
			["AR0602\u00001010", 1],
			["SW1H01\u00001005", 2],
			["AR0601\u00001010", 3],
		]),
		biffiles: [],
	};
	const view = keyIndexView(keySource);
	assert.deepEqual(listAreaRefs(view.resources.values(), 1010), ["AR0601", "AR0602"]);
});
