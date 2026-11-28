// SPDX-License-Identifier: GPL-2.0-or-later
// Pins Actor::SetCircleSize reading core->GroundCircles (Actor.cpp:528) — the table
// Interface::LoadSprites fills from LoadGemRBINI's GroundCircleBAM keys.

import assert from "node:assert/strict";
import test from "node:test";
import { loadSprites, setGroundCircle } from "../src/core/Interface.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("SetCircleSize hands SetCircle the canonical ground-circle frames", () => {
	const anim = (name, cycles) => ({
		getCycleCount: () => cycles,
		getFrame: (_f, cycle) => `${name}:${cycle}`,
	});
	setGroundCircle(1, "circ2");
	try {
		loadSprites({
			cursorResref: "CURSORS",
			bamFactory: (ref) => (ref === "CURSORS" ? anim(ref, 50) : anim(ref, 6)),
		});
		const actor = new Actor();
		actor.getAnims = () => ({ getCircleSize: () => 2 });
		const calls = [];
		actor.setCircle = (...args) => calls.push(args);
		actor.setCircleSize();
		assert.equal(calls.length, 1);
		const [size, , , normal, selected] = calls[0];
		assert.equal(size, 2);
		// a non-party default-EA actor: cyan, normal/selected index 2 (Actor.cpp:511–514)
		assert.equal(normal, "circ2:2");
		assert.equal(selected, "circ2:2");
	} finally {
		setGroundCircle(1, null);
	}
});
