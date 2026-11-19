// SPDX-License-Identifier: GPL-2.0-or-later
// Activate/Deactivate fall back to AmbientActivateCore when the object resolves to no scriptable
// (Actions.cpp:2764–2815): area animations (and ambients) are toggled by name.
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([n, f]) => [n, f]));
const ACTIVE = 1; // AreaAnimation::Flags::Active / Animation::Flags::Active are bit 0 in the port

function scene() {
	const anim = { flags: 0, animation: [{ flags: 0 }, { flags: 0 }] };
	const sender = {
		getCurrentArea: () => ({ getAnimation: (n) => (n === "FIRE01" ? anim : null) }),
	};
	const runtime = { matching: { getScriptableFromObject: () => null }, log() {} };
	const action = {
		actionID: 0,
		variable0: "",
		objects: [null, { objectNameVar: "FIRE01", objectName: "FIRE01" }],
	};
	return { anim, sender, runtime, action };
}

test("Activate / Deactivate toggle an area animation when no scriptable matches", () => {
	const { anim, sender, runtime, action } = scene();
	handlers.activate(sender, action, runtime);
	assert.ok(anim.flags & ACTIVE, "animation activated");
	assert.ok(
		anim.animation.every((a) => a.flags & ACTIVE),
		"its cycles activated too",
	);
	handlers.deactivate(sender, action, runtime);
	assert.equal(anim.flags & ACTIVE, 0);
	assert.ok(anim.animation.every((a) => !(a.flags & ACTIVE)));
});
