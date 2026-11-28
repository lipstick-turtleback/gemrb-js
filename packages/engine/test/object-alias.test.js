// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the pst "marked" object selector: GameScript.cpp:1169 binds it to the same
// GameScript::LastMarkedObject function as "lastmarkedobject" (:1161).

import assert from "node:assert/strict";
import test from "node:test";
import { objectLinks } from "../src/core/GameScript/ScriptLinks.js";

test('objectLinks: "marked" shares the LastMarkedObject handler', () => {
	const find = (name) => objectLinks.filter(([n]) => n === name);
	assert.equal(find("marked").length, 1);
	assert.equal(find("lastmarkedobject").length, 1);
	assert.equal(find("marked")[0][1], find("lastmarkedobject")[0][1]);
	const names = objectLinks.map(([n]) => n);
	assert.deepEqual(names, [...names].sort(), "the table stays sorted for lookup");
});
