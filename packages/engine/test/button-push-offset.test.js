// Button::SetPushOffset pin — Button.cpp:685–688, draw offset (:315–316 equiv).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";

test("SetPushOffset replaces the pressed-state offset (Button.cpp:685–688)", () => {
	const button = new Button(new Region(0, 0, 30, 30));
	assert.equal(button.pushOffset.x, 2);
	assert.equal(button.pushOffset.y, 2, "default PushOffset (Button.h:174)");
	button.setPushOffset(0, 0); // FloatMenuWindow.py:190
	assert.equal(button.pushOffset.x, 0);
	assert.equal(button.pushOffset.y, 0);
	button.setPushOffset(-3, 4);
	assert.equal(button.pushOffset.x, -3);
	assert.equal(button.pushOffset.y, 4);
});
