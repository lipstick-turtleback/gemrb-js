// Synthetic pins for GameControl::TryToAttack (illusion skip; NIDSpecial3) +
// SelectActor (-1 deselect), GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("TryToAttack: illusion skips; else NIDSpecial3 command", () => {
	let cmd = null;
	const ctx = { services: { generateActionDirect: (s, t) => ({ s, t }) } };
	{
		const illusion = {
			getStat: () => 7,
			commandActor: (a) => {
				cmd = a;
			},
		};
		GameControl.prototype.tryToAttack.call(ctx, illusion, {});
		assert.equal(cmd, null);
	}
	const normal = {
		getStat: () => 0,
		commandActor: (a) => {
			cmd = a;
		},
	};
	GameControl.prototype.tryToAttack.call(ctx, normal, {});
	assert.equal(cmd.s, "NIDSpecial3()");
});

test("SelectActor: -1 deselects all", () => {
	let sel = null;
	const ctx = {
		services: {
			game: {
				selectActor: (a, b, c) => {
					sel = { a, b, c };
				},
			},
		},
	};
	GameControl.prototype.selectActor.call(ctx, -1);
	assert.equal(sel.a, null);
	assert.equal(sel.b, true);
});
