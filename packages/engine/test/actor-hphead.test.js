// Synthetic pins for Actor::DisplayHeadHPRatio (HP ratio overhead text) +
// ApplyExtraSettings (no PCStats -> noop), Actor.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

test("DisplayHeadHPRatio: name+HP or HP only; hidden -> noop", () => {
	let text = null;
	const ctx = {
		hasVisibleHP: () => true,
		Modified: { [IE.IE_HITPOINTS]: 5, [IE.IE_MAXHITPOINTS]: 10 },
		overHead: {
			setText: (t) => {
				text = t;
			},
		},
		getName: () => "Bob",
	};
	Actor.prototype.displayHeadHPRatio.call(ctx, true);
	assert.equal(text, "Bob\n5/10");
	Actor.prototype.displayHeadHPRatio.call(ctx, false);
	assert.equal(text, "5/10");
	text = null;
	Actor.prototype.displayHeadHPRatio.call({ ...ctx, hasVisibleHP: () => false }, true);
	assert.equal(text, null);
});

test("ApplyExtraSettings: no PCStats -> noop", () => {
	assert.equal(Actor.prototype.applyExtraSettings.call({ PCStats: null }), undefined);
});
