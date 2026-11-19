// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { listAreaRefs } from "./area-list.js";

test("listAreaRefs: filters KEY keys to the ARE type, sorted", () => {
	const keys = ["AR0602:1010", "SW1H01:1005", "AR0601:1010", "AR0700:1010", "SPWI112:1008"];
	assert.deepEqual(listAreaRefs(keys, 1010), ["AR0601", "AR0602", "AR0700"]);
	assert.deepEqual(listAreaRefs([], 1010), []);
	assert.deepEqual(listAreaRefs(["AR0602:1010"], 9999), [], "wrong type excluded");
});
