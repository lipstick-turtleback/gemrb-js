// Synthetic pin for InspectEdges (GSUtils.cpp:746–788): the four viewport edges with
// offset bounds; out-of-range offset -> null.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { inspectEdges } from "../src/core/GameScript/ActionLinks.js";

const vp = { x: 100, y: 200, w: 640, h: 480 };

test("InspectEdges: top edge (step 0)", () => {
	assert.deepEqual(inspectEdges(vp, 0, 50), { x: 150, y: 200 });
	assert.equal(inspectEdges(vp, 0, 640), null, "offset >= w -> null");
});

test("InspectEdges: bottom edge (step 1)", () => {
	assert.deepEqual(inspectEdges(vp, 1, 50), { x: 150, y: 680 });
	assert.equal(inspectEdges(vp, 1, 700), null);
});

test("InspectEdges: left edge (step 2)", () => {
	assert.deepEqual(inspectEdges(vp, 2, 50), { x: 100, y: 250 });
	assert.equal(inspectEdges(vp, 2, 480), null, "offset >= h -> null");
});

test("InspectEdges: right edge (step 3)", () => {
	assert.deepEqual(inspectEdges(vp, 3, 50), { x: 740, y: 250 });
	assert.equal(inspectEdges(vp, 3, 500), null);
});

test("InspectEdges: invalid step -> null", () => {
	assert.equal(inspectEdges(vp, 4, 0), null);
});

test("InspectEdges: unknown step logs the upstream bug report (GSUtils.cpp:781)", () => {
	const logs = [];
	assert.equal(
		inspectEdges(vp, 5, 50, { log: (level, msg, owner) => logs.push([level, msg, owner]) }),
		null,
	);
	assert.deepEqual(logs, [["error", "Someone broke FindOffScreenPoint, file a bug!", "GSUtils"]]);
});
