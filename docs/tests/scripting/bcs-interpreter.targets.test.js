// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/scripting/bcs-interpreter.md § 9, "GetScriptableFromObject
// operand law": an EMPTY object operand resolves to the sender, while a NAMED operand that
// fails to resolve is null and every O: trigger answers 0 on it (Matching.cpp:338–391,
// `if (!scr) return 0;` at the trigger handlers). The engine encodes it as
// `Matching.getScriptableFromObject` (Matching.js:348–362) plus the handler's null guard
// (StatTriggerLinks.js:1518–1520).

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { Matching } from "../../../packages/engine/src/core/GameScript/Matching.js";
import { statTriggerLinks } from "../../../packages/engine/src/core/GameScript/StatTriggerLinks.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const { ST_ACTOR } = ScriptableType;

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** A named selector that resolves to nothing: name only, every IDS field empty. */
const namedUnresolved = (name) => ({
	objectName: name,
	objectNameVar: name,
	objectFields: [-1, -1, -1, -1, -1, -1, -1, -1],
	objectFilters: [0, 0, 0, 0, 0],
});

function harness() {
	const other = { Type: ST_ACTOR, getScriptName: () => "OTHER", getGlobalID: () => 2 };
	const sender = {
		Type: ST_ACTOR,
		getScriptName: () => "SENDER",
		getGlobalID: () => 1,
		setLastTrigger: () => {},
	};
	const actors = [sender, other];
	const tileMap = { getDoor: () => null, getContainer: () => null, getInfoPoint: () => null };
	const area = {
		getActorCount: () => actors.length,
		getActor: (i) => actors[i],
		getTileMap: () => tileMap,
		getActorByGlobalID: () => null,
	};
	sender.getCurrentArea = () => area;
	other.getCurrentArea = () => area;
	const game = {
		getGlobalActorByGlobalID: () => null,
		findPC: () => null,
		findNPC: () => null,
	};
	const matching = new Matching({ game });
	return { sender, other, matching, runtime: { matching } };
}

// An empty operand carries no selector at all (a trigger record with objectParameter null).
const emptyOperand = { objectParameter: null, flags: 0 };
const triggerRecord = (objectParameter, int0Parameter) => ({
	objectParameter,
	int0Parameter,
	flags: 0,
});

test("an empty object operand resolves to the sender, not to the nearest other actor (Matching.cpp:338–391)", () => {
	const { sender, matching } = harness();
	// GetAllObjects with no selector lists every actor with the sender at distance 0, and
	// GetTarget(0) takes the head of that distance-sorted list.
	assert.equal(matching.getScriptableFromObject(sender, emptyOperand), sender);
});

test("a named operand that resolves to nothing is null, never the sender (Matching.cpp:376–391)", () => {
	const { sender, matching } = harness();
	assert.equal(matching.getScriptableFromObject(sender, namedUnresolved("NOSUCH")), null);
});

/** 10 / 100 HP: `HPPercentLT 60` answers 1 for the sender and for nobody else. */
function atTenPercentHp(sender) {
	sender.getStat = (stat) => (stat === IE.IE_MAXHITPOINTS ? 100 : 0);
	sender.getBase = (stat) => (stat === IE.IE_HITPOINTS ? 10 : 0);
}

test("an O: trigger answers 0 on an unresolved named target even though its stat test would pass (StatTriggerLinks.js:1518–1520)", () => {
	const { sender, runtime } = harness();
	atTenPercentHp(sender);
	// 10 % < 60 is true for the sender, so only the null target can keep this at 0.
	const missing = handlers.hppercentlt(
		sender,
		triggerRecord(namedUnresolved("NOSUCH"), 60),
		runtime,
	);
	assert.equal(missing, 0);
});

test("the same trigger answers 1 when the operand is empty — the sender is a real target (negative control)", () => {
	const { sender, runtime } = harness();
	let fired = 0;
	sender.setLastTrigger = () => {
		fired += 1;
	};
	atTenPercentHp(sender);
	const result = handlers.hppercentlt(sender, triggerRecord(null, 60), runtime);
	assert.equal(result, 1);
	assert.equal(fired, 1, "the matching branch records the LastTrigger target");
});
