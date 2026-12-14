// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spell-protection.md §"Overlays": the globe overlays are driven by
// the **whole-word PCF** of the marker stats, and that PCF only reads bit 0.
//   pcf_minorglobe / pcf_shieldglobe (Actor.cpp:1385–1409): `if (newValue & 1) handle_overlay`
//   else `if (oldValue & 1) RemoveVVCells` — so op 102's `1 << value` write for a level >= 1
//   changes the stat word without ever raising the globe, and only a level-0 protection (or
//   op 155's `STAT_BIT_OR_PCF(IE_MINORGLOBE, 1)`) turns the animation on. Clearing bit 0 takes it
//   down. This is the half of the page that the opcode tests cannot see: they assert the stat
//   write, not what the stat write does to the overlay.
import assert from "node:assert/strict";
import test from "node:test";
import {
	pcf_minorglobe,
	pcf_shieldglobe,
} from "../../../packages/engine/src/core/Scriptable/Actor.js";

/** Overlay indices (overlays.h:19–21), as literals — note they are not the stat numbers. */
const OV_SHIELDGLOBE = 3; // IE_SHIELDGLOBE is stat 65
const OV_MINORGLOBE = 6; // IE_MINORGLOBE is stat 64; OV_GLOBE is 7

/**
 * An actor whose overlay bookkeeping is observable: `handle_overlay` needs the overlay table, a
 * scripted-animation factory and `addVVCell`; the down edge is `removeVVCells`.
 */
function scene() {
	const added = [];
	const removed = [];
	const overlays = Array.from({ length: 32 }, (_, i) => ({ bam: `OVL${i}` }));
	const actor = {
		InParty: true, // the invisible-skip arm is not under test
		circleSize: 0,
		Modified: new Array(300).fill(0),
		fxqueue: { hasEffectWithParam: () => null },
		services: {
			gameData: {
				getScriptedAnimation: (ref) => ({ ref, ZOffset: 0, setBlend() {} }),
			},
		},
		svc: () => ({ hcOverlays: overlays, hcLocations: 0 }),
		findOverlay: () => false,
		addVVCell: (sca) => added.push(sca.ref),
		removeVVCells: (idx) => removed.push(idx),
	};
	return { actor, added, removed };
}

test("a lone high bit never raises the globe: only bit 0 does (the op-102 level >= 1 case)", () => {
	const { actor, added, removed } = scene();
	// op 102 registers a level by setting 1 << value. Level 3 is bit 3 — no overlay.
	pcf_minorglobe(actor, 0, 0b1000);
	assert.deepEqual(added, [], "bit 3 is not the overlay marker");
	assert.deepEqual(removed, []);
	// Level 0 is bit 0, and that is the marker op 155 writes too.
	pcf_minorglobe(actor, 0b1000, 0b1001);
	assert.equal(added.length, 1, "bit 0 raises the minor-globe overlay");
});

test("clearing bit 0 takes the globe down; the shield globe has the same twin", () => {
	const { actor, added, removed } = scene();
	pcf_minorglobe(actor, 1, 0);
	assert.deepEqual(removed, [OV_MINORGLOBE]);
	assert.deepEqual(added, []);

	const shield = scene();
	pcf_shieldglobe(shield.actor, 0, 1);
	assert.equal(shield.added.length, 1);
	pcf_shieldglobe(shield.actor, 1, 0);
	assert.deepEqual(shield.removed, [OV_SHIELDGLOBE], "the shield globe is overlay 3, not stat 65");
});

test("the raise is re-entrant-safe: a second bit-0 write does not stack a second VVC", () => {
	const { actor, added } = scene();
	pcf_minorglobe(actor, 0, 1);
	// handle_overlay is guarded by findOverlay; once the cell exists nothing more is added.
	actor.findOverlay = () => true;
	pcf_minorglobe(actor, 0, 1);
	assert.equal(added.length, 1);
});
