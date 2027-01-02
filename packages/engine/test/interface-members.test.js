// SPDX-License-Identifier: GPL-2.0-or-later
// A new Interface has new members (Interface.h): nothing of the game before is left over.
import assert from "node:assert/strict";
import test from "node:test";
import { EventType } from "../src/core/GUI/EventMgr.js";
import {
	destroyInterface,
	getGame,
	getMouseScrollSpeed,
	getPalette16,
	getQuitFlag,
	hasFeedback,
	registerInterfaceHotKeys,
	setFeedbackLevel,
	setGame,
	setMouseScrollSpeed,
	setNextScript,
} from "../src/core/Interface.js";

test("what one game set is back at its beginning for the next", () => {
	destroyInterface();
	const fresh = () => [
		getGame(),
		getQuitFlag(),
		getMouseScrollSpeed(),
		hasFeedback(1),
		getPalette16(0),
	];
	const before = fresh();
	setGame({});
	setNextScript("Start");
	setMouseScrollSpeed(40);
	setFeedbackLevel(1);
	assert.notDeepEqual(fresh(), before);
	destroyInterface();
	assert.deepEqual(fresh(), before);
});

test("the console's key opens it once, also after a new game on the same EventMgr", () => {
	const keys = new Set();
	const events = {
		registerHotKeyCallback: (cb) => Boolean(keys.add(cb)),
		unRegisterHotKeyCallback: (cb) => keys.delete(cb),
	};
	const opened = [];
	registerInterfaceHotKeys(events, () => opened.push("first"));
	destroyInterface();
	assert.equal(keys.size, 0, "the first game is let go");
	registerInterfaceHotKeys(events, () => opened.push("second"));
	registerInterfaceHotKeys(events, () => opened.push("third"));
	assert.equal(keys.size, 1);
	for (const press of keys) press({ type: EventType.KeyDown });
	assert.deepEqual(opened, ["second"]);
	destroyInterface();
});
