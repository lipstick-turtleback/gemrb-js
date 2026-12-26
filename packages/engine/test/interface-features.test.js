// Interface::GameFeatures (Interface.h:306) — Set/Clear/Has (:1387–1400) and
// the [resources] bulk install from LoadGemRBINI (:1584–1591).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import {
	clearFeature,
	hasFeature,
	loadGemRBFeatures,
	setFeature,
	setGameFeatures,
} from "../src/core/Interface.js";

test("has/set/clear follow the store (:1387–1400)", () => {
	setGameFeatures([]);
	assert.equal(hasFeature(GFFlags.ALL_STRINGS_TAGGED), false);
	setFeature(GFFlags.ALL_STRINGS_TAGGED);
	assert.equal(hasFeature(GFFlags.ALL_STRINGS_TAGGED), true);
	clearFeature(GFFlags.ALL_STRINGS_TAGGED);
	assert.equal(hasFeature(GFFlags.ALL_STRINGS_TAGGED), false);
});

test("LoadGemRBFeatures installs only the keys set in [resources]", () => {
	const ini = {
		getKeyAsBool: (_tag, key, def) => key === "TeamMovement",
		getKeyAsInt: () => 20,
		getKeyAsString: () => "baldur.ini",
	};
	const flags = loadGemRBFeatures(ini);
	setGameFeatures(flags);
	assert.equal(hasFeature(GFFlags.TEAM_MOVEMENT), true);
	assert.equal(hasFeature(GFFlags.HAS_KAPUTZ), false); // default off (:1584–1591)
});
