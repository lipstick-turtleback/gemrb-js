// Wave-10 LOW batch 5 pins (round 1677): CheckPartyAverageLevel computes the party average
// instead of answering "always true" (W10-GS-3), and `DialogMgr::GetCondition` finally has
// an implementor — DLGImporter.getCondition — wired to the store's conditional stock
// (W10-GS-9).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { DiffMode } from "@gemrb-js/formats/core/ie_types.js";
import { getCondition } from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { ParseBCS } from "../src/core/GameScript/ParseBCS.js";
import { TF_NEXT_OBJECT } from "../src/core/GameScript/ScriptFlags.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { storeFromRecord } from "../src/core/StoreSession.js";

const trigger = (name) => statTriggerLinks.find(([n]) => n === name)[1];

// ── W10-GS-3: the average is really computed ───────────────────────────────

test("r1677 W10-GS-3: CheckPartyAverageLevel divides the total party level by the party size (Triggers.cpp:3854–3883)", () => {
	const calls = [];
	const game = {
		getPartySize: (nonPC) => (calls.push(["size", nonPC]), 2),
		getTotalPartyLevel: (nonPC) => (calls.push(["level", nonPC]), 7),
	};
	const runtime = { matching: { game } };
	// average = 7 / 2 = 3 (C++ int division)
	assert.equal(
		trigger("checkpartyaveragelevel")(
			null,
			{ int0Parameter: 3, int1Parameter: DiffMode.EQUALS },
			runtime,
		),
		1,
	);
	assert.deepEqual(
		calls,
		[
			["size", false],
			["level", false],
		],
		"GetPartySize(false) then GetTotalPartyLevel(false), like upstream",
	);
});

test("r1677 W10-GS-3: the three compared modes still fall through to 1, other modes to 0 (upstream's bug)", () => {
	const runtime = {
		matching: { game: { getPartySize: () => 4, getTotalPartyLevel: () => 10 } },
	};
	for (const mode of [DiffMode.EQUALS, DiffMode.LESS_THAN, DiffMode.GREATER_THAN]) {
		assert.equal(
			trigger("checkpartyaveragelevel")(null, { int0Parameter: 99, int1Parameter: mode }, runtime),
			1,
			`${mode}: upstream's fall-through returns 1 even when the comparison fails`,
		);
	}
	assert.equal(
		trigger("checkpartyaveragelevel")(
			null,
			{ int0Parameter: 0, int1Parameter: DiffMode.NOT_EQUALS },
			runtime,
		),
		0,
		"an unhandled mode returns 0 from the switch's default",
	);
});

// ── W10-GS-9: GetCondition exists and feeds conditional stock ───────────────

const runtime = {
	generateTrigger: (text) => (text === "" ? null : { triggerID: 1, text }),
	log: () => {},
};

test("r1677 W10-GS-9: DLGImporter.getCondition compiles trigger text into a Condition (DLGImporter.cpp:131–151)", () => {
	const condition = getCondition('GlobalGT("var",1)', runtime);
	assert.equal(condition.triggers.length, 1);
	assert.equal(condition.triggers[0].text, 'GlobalGT("var",1)');
	assert.deepEqual(getCondition("", runtime).triggers, [], "empty text → no triggers");
});

// NEXTOBJ-DLG-1: EDWINJ.DLG of BG1:EE asks NextTriggerObject("dynaheir") NumTimesTalkedTo(0).
test("a dialogue's NextTriggerObject names who evaluates the next line (DLGImporter.cpp:131–151)", () => {
	const parser = new ParseBCS({ triggerFlags: { 224: TF_NEXT_OBJECT } });
	const generateTrigger = (line) => {
		if (line.startsWith("Bad")) return null;
		const next = line.startsWith("Next");
		return { triggerID: next ? 224 : 1, objectParameter: next ? { objectName: line } : null };
	};
	const who = (text) =>
		getCondition(text, { generateTrigger, parser, log: () => {} }).triggers.map(
			(t) => t.senderObject?.objectName,
		);
	assert.deepEqual(who('Next("dynaheir") Talked(0) Other(1)'), ['Next("dynaheir")', undefined]);
	assert.deepEqual(who('Next("dynaheir") Bad(0) Other(1)'), [undefined], "it went with its line");
});

test("r1677 W10-GS-9: an uncompilable trigger is logged and skipped, not thrown (DLGImporter.cpp:139–144)", () => {
	const logged = [];
	const bad = {
		generateTrigger: (text) => (text === 'Global("a","b")' ? null : { triggerID: 2, text }),
		log: (level, message) => logged.push(`${level}: ${message}`),
	};
	// two statements: the first compiles, the second does not
	const condition = getCondition('GlobalGT("var",1) Global("a","b")', bad);
	assert.deepEqual(
		condition.triggers.map((t) => t.text),
		['GlobalGT("var",1)'],
	);
	assert.deepEqual(logged, ['warning: Can\'t compile trigger: Global("a","b")']);
});

test("r1677 W10-GS-9: conditional stock compiles through GetCondition and evaluates against the shopper (Store.cpp:44–56)", () => {
	const record = {
		version: "STORV1.1",
		saleItems: [
			{ resref: "SWORD", stock: 1, infiniteSupply: 42, charges: [0, 0, 0], flags: 0 },
			{ resref: "SHIELD", stock: 1, infiniteSupply: 0, charges: [0, 0, 0], flags: 0 },
		],
		drinks: [],
		cures: [],
		roomPrices: [],
		purchasedCategories: [],
	};
	const compiled = [];
	const evaluated = [];
	const store = storeFromRecord(record, "STORE", null, {
		getString: (strref) => (strref === 42 ? 'Global("CH1","SEEN")' : ""),
		getCondition: (text) => (compiled.push(text), getCondition(text, runtime)),
		evaluateCondition: (condition, shopper) => {
			evaluated.push([condition.triggers.length, shopper]);
			return shopper.ok;
		},
	});
	assert.deepEqual(compiled, ['Global("CH1","SEEN")'], "the strref text went through GetCondition");
	const sword = store.items.find((it) => it.ItemResRef === "SWORD");
	assert.equal(store.HasTriggers, true);
	assert.equal(sword.TriggerRef, 42);
	assert.equal(sword.triggers.evaluate({ ok: true }), 1, "the shopper's condition holds");
	assert.equal(sword.triggers.evaluate({ ok: false }), 0, "and fails when it does not");
	assert.deepEqual(evaluated, [
		[1, { ok: true }],
		[1, { ok: false }],
	]);
	const shield = store.items.find((it) => it.ItemResRef === "SHIELD");
	assert.equal(shield.triggers, null, "finite stock keeps no condition");
});
