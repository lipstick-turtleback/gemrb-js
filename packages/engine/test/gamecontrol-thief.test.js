// Synthetic pins for GameControl::TryToDisarm (proximity-only) + TryToPick (actor/door/
// container trap dispatch), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

const mk = () => {
	let cmd = null;
	return {
		cmd: () => cmd,
		ctx: { services: { generateActionDirect: (s) => ({ s }) } },
		source: {
			setModal: () => {},
			commandActor: (a) => {
				cmd = a;
			},
		},
	};
};

test("TryToDisarm: proximity trap only", () => {
	const t = mk();
	GameControl.prototype.tryToDisarm.call(t.ctx, t.source, { Type: 0 });
	assert.equal(t.cmd(), null);
	GameControl.prototype.tryToDisarm.call(t.ctx, t.source, { Type: 1 });
	assert.equal(t.cmd().s, "RemoveTraps([-1])");
});

test("TryToPick: pickpocket / picklock / detected-trap dispatch", () => {
	const t = mk();
	GameControl.prototype.tryToPick.call(t.ctx, t.source, { Type: 0 });
	assert.equal(t.cmd().s, "PickPockets([-1])");
	GameControl.prototype.tryToPick.call(t.ctx, t.source, { Type: 5, Trapped: false });
	assert.equal(t.cmd().s, "PickLock([-1])");
	GameControl.prototype.tryToPick.call(t.ctx, t.source, {
		Type: 5,
		Trapped: true,
		TrapDetected: true,
	});
	assert.equal(t.cmd().s, "RemoveTraps([-1])");
});
