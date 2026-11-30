// r1550 — verify the VVC/overlay cluster in Actor.js against upstream Actor.cpp:
// HasVVCCell (:9241–9244), GetVVCCells (:9252–9256, vfxDict equal_range),
// RemoveVVCells (:9258–9268, SetPhase(P_RELEASE=2) on the whole range),
// FindOverlay (:9272–9278, index >= OVERLAY_COUNT=32 → null, else the first cell of
// OverrideVVC(idx)'s range).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { OVERLAY_COUNT } from "../src/core/Scriptable/Actor.js";
import { Actor } from "../src/index.js";

function mkActor() {
	const a = new Actor({});
	const mkVVC = (name) => ({
		ResName: name,
		phase: 0,
		setPhase(p) {
			this.phase = p;
		},
	});
	const vvcA = mkVVC("BAM3");
	const vvcB = mkVVC("BAM3");
	a.vfxDict = new Map([
		["BAM3", [vvcA, vvcB]],
		["VVC1", [mkVVC("VVC1")]],
	]);
	a.circleSize = 1;
	a.fxqueue = { hasEffectWithParam: () => null };
	a.svc = () => ({
		hcOverlays: Array.from({ length: OVERLAY_COUNT }, (_, i) => ({ bam: `BAM${i}`, flags: 0 })),
	});
	return { a, vvcA, vvcB };
}

test("r1550: HasVVCCell / GetVVCCells — vfxDict equal_range (:9241–9256)", () => {
	const { a, vvcA, vvcB } = mkActor();
	assert.equal(a.hasVVCCell("VVC1"), true);
	assert.equal(a.hasVVCCell("BAM3"), true);
	assert.equal(a.hasVVCCell("NOPE"), false, "find == end → false (:9243)");
	assert.deepEqual(a.getVVCCells("BAM3"), [vvcA, vvcB], "equal_range pair (:9255)");
	assert.deepEqual(a.getVVCCells("NOPE"), [], "missing key → empty range");
});

test("r1550: RemoveVVCells — whole range to P_RELEASE (:9258–9268)", () => {
	const { a, vvcA, vvcB } = mkActor();
	a.removeVVCells(3); // overrideVVC(3) → hcOverlays[3].bam = "BAM3"
	assert.equal(vvcA.phase, 2, "P_RELEASE (:9265)");
	assert.equal(vvcB.phase, 2, "every cell in the range");
	// unknown idx → no crash, nothing set
	a.removeVVCells(9);
	assert.equal(a.vfxDict.get("VVC1")[0].phase, 0);
});

test("r1550: FindOverlay — OVERLAY_COUNT bound + first cell of the override range (:9272–9278)", () => {
	const { a, vvcA } = mkActor();
	assert.equal(a.findOverlay(OVERLAY_COUNT), null, "index >= OVERLAY_COUNT → null (:9274)");
	assert.equal(a.findOverlay(31), null, "no cell for BAM31");
	assert.equal(
		a.findOverlay(3),
		vvcA,
		"returns the vvc (first of the range) for manipulation (:9277–9278)",
	);
});
