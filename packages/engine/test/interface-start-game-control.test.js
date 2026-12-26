// Interface::StartGameControl pins — Interface.cpp:701–710.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { View } from "../src/core/GUI/View.js";
import { getGameControl, setGameControl, startGameControl } from "../src/core/Interface.js";

test("StartGameControl creates, aliases as GC, and stores (:701–710)", () => {
	const made = [];
	const gc = startGameControl(
		(screen) => {
			made.push(screen);
			return new View(screen);
		},
		1024,
		768,
	);
	assert.deepEqual(made[0], new Region(0, 0, 1024, 768), ":705 screen region");
	assert.equal(getGameControl(), gc, "gamectrl canonical store");
	assert.equal(getScriptingView("GC"), gc, ':707 — AssignScriptingRef(0, "GC")');
	setGameControl(null); // reset the canonical store for other tests
});

test("a second StartGameControl refuses instead of replacing (:703)", () => {
	const first = startGameControl((screen) => new View(screen), 800, 600);
	const second = startGameControl(() => new View(new Region()), 800, 600);
	assert.equal(second, first, "the assert becomes a logged refusal + retained instance");
	setGameControl(null);
});
