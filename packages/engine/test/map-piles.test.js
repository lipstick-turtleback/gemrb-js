// Synthetic pins for Map::ConsolidateContainers (item count) + ActorSpottedByPlayer
// (bestiary known), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";
import { IE } from "../src/includes/ie_stats.js";

test("ConsolidateContainers: sums slot counts of live containers", () => {
	const c = (n) => ({ inventory: { getSlotCount: () => n } });
	const ctx = { tileMap: { getContainers: () => [c(3), c(2)], cleanupContainer: () => false } };
	assert.equal(AreaMap.prototype.consolidateContainers.call(ctx), 5);
});

test("ActorSpottedByPlayer: marks bestiary known", () => {
	let known = null;
	const ctx = {
		services: {
			hasFeature: () => true,
			getAvatarsCount: () => 10,
			getAvatarStruct: () => ({ Bestiary: 7 }),
			game: {
				setBeastKnown: (b) => {
					known = b;
				},
			},
		},
	};
	AreaMap.prototype.actorSpottedByPlayer.call(ctx, { BaseStats: { [IE.IE_ANIMATION_ID]: 5 } });
	assert.equal(known, 7);
});
