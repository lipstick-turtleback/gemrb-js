// Interface::DeathVarFormat (Interface.cpp:169, 584–586, 919–922): the
// default SPRITE_IS_DEAD{} and the IWD2 "_DEAD{}" arm from the game feature.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { getDeathVarFormat, setDeathVarFormatFromFeature } from "../src/core/Interface.js";

test("default format is SPRITE_IS_DEAD{} (:169)", () => {
	setDeathVarFormatFromFeature(() => false);
	assert.equal(getDeathVarFormat(), "SPRITE_IS_DEAD{}");
});

test("IWD2_DEATHVARFORMAT arms _DEAD{} (:584–586)", () => {
	setDeathVarFormatFromFeature((flag) => flag === GFFlags.IWD2_DEATHVARFORMAT);
	assert.equal(getDeathVarFormat(), "_DEAD{}");
	setDeathVarFormatFromFeature(() => false); // LoadGame re-arms the default
	assert.equal(getDeathVarFormat(), "SPRITE_IS_DEAD{}");
});
