// Target re-evaluation on kill: an actor whose current target died releases it
// and its attack order, so AI can acquire the next foe (AttackReevaluate).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { reevaluateTargets, Scriptable } from "../src/index.js";

test("reevaluateTargets releases attackers whose target died", () => {
	const dead = new Scriptable({ type: 0, scriptName: "DEAD" });
	dead.hp = 0;
	dead.internalFlags = 0x1; // IF_REALLYDIED → dead getter
	const alive = new Scriptable({ type: 0, scriptName: "FOE" });
	const attacker = new Scriptable({ type: 0, scriptName: "PC" });
	attacker.currentTarget = dead;
	attacker.inCombat = true;
	attacker.currentAction = { name: "attack" };
	attacker.actionQueue = [{ action: { name: "attack" } }];
	const map = { actors: [attacker, dead, alive] };
	reevaluateTargets(map);
	assert.equal(attacker.currentTarget, null, "dead target released");
	assert.equal(attacker.currentAction, null, "attack order cleared");
	assert.equal(attacker.actionQueue.length, 0);
	assert.equal(attacker.inCombat, false);
});

test("reevaluateTargets keeps a live target and non-attack orders", () => {
	const foe = new Scriptable({ type: 0, scriptName: "FOE" });
	const attacker = new Scriptable({ type: 0, scriptName: "PC" });
	attacker.currentTarget = foe;
	attacker.currentAction = { name: "attack" };
	const map = { actors: [attacker, foe] };
	reevaluateTargets(map);
	assert.equal(attacker.currentTarget, foe, "live target kept");
	assert.equal(attacker.currentAction.name, "attack");
});
