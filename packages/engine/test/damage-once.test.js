// SPDX-License-Identifier: GPL-2.0-or-later
// TICKLOG-1: a disease does not fill the log with its hit points.
import assert from "node:assert/strict";
import test from "node:test";
import { DisplayMessage, GUIColors } from "../src/core/DisplayMessage.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { DAMAGE } from "../src/includes/damages.js";

function sick() {
	const lines = [];
	const displaymsg = new DisplayMessage({
		loadTable: () => null,
		displayMarkup: (text) => lines.push(text.replace(/\[[^\]]*\]/g, "")),
	});
	const hero = new Actor({
		displaymsg,
		hasFeature: () => false,
		hasFeedback: () => true,
		hasStringReference: () => false,
		getHCString: () => "Damage Taken",
	});
	hero.getDefaultName = () => "Gorris";
	return { lines, displaymsg, hero };
}

test("the same damage without an attacker is said once, until something else is said", () => {
	const { lines, displaymsg, hero } = sick();
	for (let i = 0; i < 9; i++) hero.displayCombatFeedback(1, 0, DAMAGE.DAMAGE_POISON, null);
	assert.deepEqual(lines, ["Gorris - Damage Taken (1)"]);
	hero.displayCombatFeedback(2, 0, DAMAGE.DAMAGE_POISON, null);
	assert.equal(lines.length, 2, "another amount is news");
	displaymsg.displayStringName("Hello", GUIColors.WHITE, hero);
	hero.displayCombatFeedback(2, 0, DAMAGE.DAMAGE_POISON, null);
	assert.equal(lines.length, 4);
});

test("poison has an attacker and is said once too, each blow every time", () => {
	const { lines, hero } = sick();
	const foe = new Actor({});
	for (let i = 0; i < 3; i++) hero.displayCombatFeedback(1, 0, DAMAGE.DAMAGE_POISON, foe);
	assert.equal(lines.length, 1);
	for (let i = 0; i < 3; i++) hero.displayCombatFeedback(4, 0, DAMAGE.DAMAGE_SLASHING, foe);
	assert.equal(lines.length, 4);
});
