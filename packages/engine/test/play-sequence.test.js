// PlaySequenceCore law (GSUtils.cpp:294–349): animation-target arm, AWAKE↔EMERGE
// swap, stance set, then the one-cycle blocking wait unless ONE_BYTE_ANIMID.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { IE_ANI } from "../src/core/Scriptable/Movable.js";

const handler = actionLinksBatch.find(([n]) => n === "playsequence")[1];

function mkActor(name = "pc") {
	const stances = [];
	return {
		Type: 0, // ST_ACTOR
		Name: name,
		stance: 0,
		wait: 0,
		anims: { getAnimation: (v) => [{ getFrameCount: () => 10, fps: 5 }] },
		setStance(v) {
			stances.push(v);
			this.stance = v;
		},
		setWait(w) {
			this.wait = w;
		},
		getAnims() {
			return this.anims;
		},
		getOrientation: () => 0,
		stances,
	};
}

function runtimeFor({ hasFeature = () => false, target = null, logs = [] }) {
	return {
		hasFeature,
		timeStruct: { defaultTicksPerSec: 15 },
		matching: { getScriptableFromObject: () => target },
		log: (level, msg) => logs.push([level, msg]),
	};
}

test("PlaySequence swaps AWAKE to EMERGE and waits one stance cycle (GSUtils.cpp:333–349)", () => {
	const actor = mkActor();
	const runtime = runtimeFor({});
	handler(actor, { objects: [], int0Parameter: IE_ANI.AWAKE }, runtime);
	assert.equal(actor.stance, IE_ANI.EMERGE, "iwd2 swap: AWAKE plays EMERGE");
	// 10 frames * 15 ticks/sec / 5 fps = 30 ticks
	assert.equal(actor.wait, 30);
});

test("ONE_BYTE_ANIMID (pst) skips the blocking wait (GSUtils.cpp:338)", () => {
	const actor = mkActor();
	const runtime = runtimeFor({ hasFeature: (f) => f === 9 /* ONE_BYTE_ANIMID */ });
	handler(actor, { objects: [], int0Parameter: IE_ANI.TWITCH }, runtime);
	assert.equal(actor.stance, IE_ANI.TWITCH);
	assert.equal(actor.wait, 0, "non-blocking family on pst");
});

test("an unresolved object can name an area animation (GSUtils.cpp:298–311)", () => {
	const anim = {
		sequence: 0,
		frame: 4,
		animation: ["x"],
		initialized: false,
		initAnimation() {
			this.initialized = true;
		},
	};
	const sender = {
		Type: 2, // ST_TRIGGER
		getCurrentArea: () => ({ getAnimation: (name) => (name === "ANIM" ? anim : null) }),
	};
	const runtime = runtimeFor({ target: null });
	handler(sender, { objects: [null, { objectNameVar: "ANIM" }], int0Parameter: 3 }, runtime);
	assert.equal(anim.sequence, 3);
	assert.equal(anim.frame, 0);
	assert.equal(anim.animation.length, 0, "animation cleared before InitAnimation");
	assert.equal(anim.initialized, true);
});

test("missing stance animation is reported, not dereferenced silently (rule 12)", () => {
	const actor = mkActor("djinni");
	actor.anims = { getAnimation: () => [] };
	const logs = [];
	const runtime = runtimeFor({ logs });
	handler(actor, { objects: [], int0Parameter: IE_ANI.TWITCH }, runtime);
	assert.equal(actor.stance, IE_ANI.TWITCH);
	assert.deepEqual(logs, [
		["warning", `PlaySequence: stance animation ${IE_ANI.TWITCH} missing for djinni`],
	]);
});
