// Synthetic pin for EscapeAreaCore (GSUtils.cpp:1007–1042): Destroy flag queues
// DestroySelf; otherwise MoveBetweenAreas; wait sets the speaker wait.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { escapeAreaCore } from "../src/core/GameScript/ActionLinks.js";

function mkSender() {
	return {
		CurrentActionTicks: 200, // skip the approach gate
		CurrentActionInterruptible: true,
		Pos: { x: 0, y: 0 },
		Type: 0,
		getCurrentArea: () => null,
		released: false,
		queued: null,
		wait: 0,
		releaseCurrentAction() {
			this.released = true;
		},
		addActionInFront(a) {
			this.queued = a;
		},
		setWait(w) {
			this.wait = w;
		},
	};
}

test("EscapeAreaCore: Destroy flag queues DestroySelf", () => {
	const s = mkSender();
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0602", { x: 0, y: 0 }, 1, 0, runtime);
	assert.ok(s.released);
	assert.equal(s.queued.text, "DestroySelf()");
});

test("EscapeAreaCore: normal escape queues MoveBetweenAreas", () => {
	const s = mkSender();
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0603", { x: 10, y: 20 }, 0, 0, runtime);
	assert.ok(s.queued.text.startsWith('MoveBetweenAreas("AR0603"'));
	assert.ok(s.queued.text.includes("[10.20]"));
});

test("EscapeAreaCore: wait sets speaker wait", () => {
	const s = mkSender();
	const runtime = { generateAction: (t) => ({ text: t }), maxOperatingDistance: 40 };
	escapeAreaCore(s, { x: -1, y: -1 }, "AR0603", { x: 0, y: 0 }, 0, 5, runtime);
	assert.equal(s.wait, 5);
});
