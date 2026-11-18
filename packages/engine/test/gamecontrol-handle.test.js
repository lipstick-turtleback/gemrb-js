// Synthetic pins for GameControl::HandleContainer (illusion/disabled guards) +
// ShouldTriggerWorldMap (TEAM_MOVEMENT gate) + TryDefaultTalk (selection sound),
// GameControl.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("HandleContainer: illusion + disabled container skip", () => {
	let acted = false;
	const ctx = { targetMode: 0, spellCount: 0, services: {} };
	const illusion = {
		getStat: () => 7,
		commandActor: () => {
			acted = true;
		},
	};
	GameControl.prototype.handleContainer.call(ctx, { Flags: 0 }, illusion);
	assert.equal(acted, false);
	const normal = {
		getStat: () => 0,
		fxqueue: null,
		commandActor: () => {
			acted = true;
		},
	};
	GameControl.prototype.handleContainer.call(ctx, { Flags: 160 }, normal);
	assert.equal(acted, false);
});

test("ShouldTriggerWorldMap: no TEAM_MOVEMENT -> false", () => {
	assert.equal(
		GameControl.prototype.shouldTriggerWorldMap.call({ services: { hasFeature: () => false } }, {}),
		false,
	);
});

test("TryDefaultTalk: plays selection sound", () => {
	let snd = null;
	const ctx = {
		getLastActor: () => ({
			playSelectionSound: (b) => {
				snd = b;
			},
		}),
	};
	GameControl.prototype.tryDefaultTalk.call(ctx);
	assert.equal(snd, true);
});
