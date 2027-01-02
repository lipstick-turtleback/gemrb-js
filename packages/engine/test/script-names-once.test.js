// SPDX-License-Identifier: GPL-2.0-or-later
// GAMEOVER-1: "gameover" stood twice in the table of script commands, and the older entry won: the window at the end of a
// lost game was never seen. Every name has one function.
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { dialogActionLinks, dialogTriggerLinks } from "../src/core/GameScript/DialogLinks.js";
import { journalActionLinks } from "../src/core/GameScript/JournalLinks.js";
import {
	actionLinks,
	idsLinks,
	objectLinks,
	triggerLinks,
} from "../src/core/GameScript/ScriptLinks.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
import { variableActionLinks, variableTriggerLinks } from "../src/core/GameScript/VariableLinks.js";

const twice = (links) => {
	const names = links.map(([name]) => name);
	return names.filter((name, index) => names.indexOf(name) !== index);
};

test("no script command, condition or object is registered twice", () => {
	const actions = [
		actionLinks,
		actionLinksBatch,
		variableActionLinks,
		dialogActionLinks,
		journalActionLinks,
		travelActionLinks,
	].flat();
	assert.ok(actions.length > 300, `${actions.length} actions`);
	assert.deepEqual(twice(actions), []);
	assert.deepEqual(
		twice([triggerLinks, statTriggerLinks, variableTriggerLinks, dialogTriggerLinks].flat()),
		[],
	);
	assert.deepEqual(twice(objectLinks), []);
	assert.deepEqual(twice(idsLinks), []);
});

test("GameOver opens the window with the text of the script; -1 is the usual one", () => {
	const [, gameOver] = actionLinksBatch.find(([name]) => name === "gameover");
	const reasons = [];
	const runtime = { matching: { game: { gameOver: (reason) => reasons.push(reason) } } };
	for (const int0Parameter of [103098, -1, 0xffffffff]) gameOver(null, { int0Parameter }, runtime);
	assert.deepEqual(reasons, [103098, undefined, undefined]);
});
