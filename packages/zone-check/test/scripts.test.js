// SPDX-License-Identifier: GPL-2.0-or-later
// The parts of a script sweep that do not need a game: which slots a zone names, what a compiled
// script holds, and what the report says about the sweep.

import assert from "node:assert/strict";
import test from "node:test";
import { scriptSummary, scriptTable } from "../src/report.js";
import { measureScript, namesAScript, scriptRuntimeOf, slotsOf } from "../src/scripts.js";

test("a zone's scripts are its own, its entities' and its actors', from every slot", () => {
	const entities = {
		regions: [{ script: "AREGION" }, { script: "" }],
		doors: [{ script: "ADOOR" }],
		containers: [{ script: "ACHEST" }],
		infoPoints: [{ script: "ATRIG" }],
		actors: [
			// The ARE stub names six slots (scrlev.ids order); the CRE names five more.
			{ creResRef: "CORAN", scripts: { override: "AOA", default: "ACTOR" } },
			{ creResRef: "MISSING", scripts: {} },
		],
	};
	const creOf = (ref) =>
		ref === "CORAN"
			? { scripts: { default: "ACTOR", specifics: "ACTORSP", area: "AREAONE" } }
			: null;
	const slots = slotsOf({ ref: "AR0100", are: { scriptName: "AAREA" }, entities, creOf });
	assert.deepEqual(
		slots.map((slot) => [slot.name, slot.where, slot.namedBy]),
		[
			["AAREA", "AR0100", 1],
			["AREGION", "AR0100:regions[0]", 1],
			["ADOOR", "AR0100:doors[0]", 1],
			["ACHEST", "AR0100:containers[0]", 1],
			["ATRIG", "AR0100:infoPoints[0]", 1],
			["AOA", "AR0100:CORAN.override", 1],
			// Named by the ARE stub and by the CRE: one file, and the count says so.
			["ACTOR", "AR0100:CORAN.default", 2],
			["ACTORSP", "AR0100:CORAN.cre.specifics", 1],
			["AREAONE", "AR0100:CORAN.cre.area", 1],
		],
		"in the order the zone names them, de-duplicated by name",
	);
	// An actor whose CRE the install does not have still contributes its stub's slots.
	assert.equal(
		slots.some((slot) => slot.where.includes("MISSING")),
		false,
		"a missing CRE names nothing",
	);
	assert.deepEqual(slotsOf({ ref: "AR0100" }), [], "an empty zone names no script");
});

test("NONE and an empty field are the same absence, and case folds", () => {
	assert.equal(namesAScript(""), false);
	assert.equal(namesAScript("   "), false);
	assert.equal(namesAScript("none"), false);
	assert.equal(namesAScript(" NONE "), false);
	assert.equal(namesAScript("aar01"), true);
	const slots = slotsOf({
		ref: "AR0100",
		are: { scriptName: "aar01" },
		entities: { doors: [{ script: "AAR01" }, { script: "NONE" }] },
	});
	assert.deepEqual(slots, [{ name: "AAR01", where: "AR0100", namedBy: 2 }]);
});

test("a compiled script is measured by what it holds, [ANYONE] is not a finding", () => {
	const script = {
		responseBlocks: [
			{
				// flags 8 is TF_MISSING_OBJECT, which means [ANYONE] (GameScript.h:83) — not a defect.
				condition: { triggers: [{ flags: 0 }, { flags: 8 }] },
				responseSet: {
					responses: [
						{ actions: [{ flags: 0 }, { flags: 0x2000 }] }, // ACF_MISSING_OBJECT (:71)
						{ actions: [{ flags: 0 }] },
					],
				},
			},
			{ condition: { triggers: [] }, responseSet: { responses: [] } },
		],
	};
	assert.deepEqual(measureScript(script), { blocks: 2, triggers: 2, actions: 3 });
	// A six-byte placeholder parses to no block at all: it is empty, not broken.
	assert.deepEqual(measureScript({ responseBlocks: [] }), { blocks: 0, triggers: 0, actions: 0 });
	assert.deepEqual(measureScript(null), { blocks: 0, triggers: 0, actions: 0 });
});

test("an engine with no ScriptRuntime is named, not swept empty", () => {
	assert.throws(() => scriptRuntimeOf({}), /no ScriptRuntime/u);
	assert.throws(() => scriptRuntimeOf(null), /no ScriptRuntime/u);
	const runtime = { cacheScript() {} };
	assert.equal(scriptRuntimeOf({ game: { services: { scriptRuntime: runtime } } }), runtime);
});

test("the script report says a placeholder is not a missing file", () => {
	const areas = [
		{ ref: "AR0100", ok: true, mentions: 9, distinct: 7, blocks: 41, problems: [], stubs: [] },
		{
			ref: "AR0200",
			ok: false,
			mentions: 2,
			distinct: 2,
			blocks: 0,
			problems: [{ step: "missing", why: "AGONE (AR0200:doors[0])" }],
			stubs: [],
		},
		{
			ref: "AR0300",
			ok: true,
			mentions: 3,
			distinct: 3,
			blocks: 9,
			problems: [],
			stubs: ["ASTUB"],
		},
	];
	const table = scriptTable(areas);
	assert.match(table, /^zone +scripts +distinct +stubs +blocks +verdict$/mu);
	assert.match(table, /^AR0100 +9 +7 +0 +41 +ok$/mu);
	assert.match(table, /^AR0200 +2 +2 +0 +0 +missing: AGONE \(AR0200:doors\[0\]\)$/mu);
	assert.match(table, /^AR0300 +3 +3 +1 +9 +ok$/mu, "a placeholder does not fail a zone");
	const summary = scriptSummary({
		areas,
		ok: 2,
		failed: [areas[1]],
		distinct: 9,
		blocks: 41,
		missing: ["AGONE (AR0200:doors[0])"],
		empty: ["ASTUB (AR0300:regions[2])"],
	});
	assert.match(summary, /3 zones in this install: 2 name only scripts that compile, 1 did not/u);
	assert.match(summary, /1 scripts no file answers:\n {2}AGONE/u);
	assert.match(summary, /1 scripts compile to no block \(placeholders\):\n {2}ASTUB/u);
});
