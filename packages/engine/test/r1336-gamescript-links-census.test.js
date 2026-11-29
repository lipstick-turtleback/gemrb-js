// r1336 pins: the GameScript.h residue census. Every link symbol in upstream
// GameScript.cpp's trigger/action/object/IDS tables (1189 names) must resolve to an
// engine-registered link (template-generated entries like `${ord}nearest` expand at
// module load; EE synonyms resolve through actionAliases). Reads the oracle checkout
// like the other _blobs_-backed tests; see decisions.md r1336.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
import { actionAliases } from "../src/core/GameScript/ScriptTables.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
import { variableActionLinks, variableTriggerLinks } from "../src/core/GameScript/VariableLinks.js";

const ORACLE = new URL(
	"../../../_blobs_/gemrb-master/gemrb/core/GameScript/GameScript.cpp",
	import.meta.url,
).pathname;

function engineLinkNames() {
	const names = new Set();
	for (const arr of [
		triggerLinks,
		statTriggerLinks,
		variableTriggerLinks,
		dialogTriggerLinks,
		actionLinks,
		actionLinksBatch,
		variableActionLinks,
		dialogActionLinks,
		journalActionLinks,
		travelActionLinks,
		objectLinks,
		idsLinks,
	]) {
		for (const e of arr) names.add(String(e[0]).toLowerCase());
	}
	for (const alias of actionAliases.keys()) names.add(alias);
	return names;
}

function upstreamLinkNames() {
	const cpp = readFileSync(ORACLE, "utf8");
	// Case-insensitive: the actionnames table carries mixed-case oddities like
	// "createvisualeffectobjectSticky" (GameScript.cpp:599) that a lowercase-only
	// pattern silently skipped (round 1461). FindLink compares case-insensitively
	// (GameScript.cpp:1284–1298), so the engine registers the lowercased symbol.
	return new Set([...cpp.matchAll(/\{\s*"([A-Za-z0-9_]+)"/g)].map((m) => m[1].toLowerCase()));
}

test("every upstream GameScript.cpp link symbol resolves to an engine link (r1336 census)", () => {
	const upstream = upstreamLinkNames();
	const engine = engineLinkNames();
	const missing = [...upstream].filter((n) => !engine.has(n));
	assert.ok(upstream.size > 1100, `oracle table parsed (${upstream.size} names)`);
	assert.deepEqual(missing, [], `unregistered upstream symbols: ${missing.join(" ")}`);
});

test("engine registers the ordinal/Player template families the header declares (GameScript.h)", () => {
	const engine = engineLinkNames();
	for (const ord of [
		"second",
		"third",
		"fourth",
		"fifth",
		"sixth",
		"seventh",
		"eighth",
		"ninth",
		"tenth",
	]) {
		for (const suffix of [
			"nearest",
			"nearestdoor",
			"nearestenemyof",
			"farthestenemyof",
			"nearestenemyoftype",
			"nearestmygroupoftype",
			"nearestallyof",
		]) {
			assert.ok(engine.has(`${ord}${suffix}`), `${ord}${suffix}`);
		}
	}
	for (let i = 1; i <= 10; i++) {
		assert.ok(engine.has(`player${i}`), `player${i}`);
		assert.ok(engine.has(`player${i}fill`), `player${i}fill`);
		assert.ok(engine.has(`partyslot${i}`), `partyslot${i}`);
	}
});

test("GameScript class methods live in GameScript.js (ScriptRuntime) / ParseBCS.js", () => {
	const gs = readFileSync(
		new URL("../src/core/GameScript/GameScript.js", import.meta.url).pathname,
		"utf8",
	);
	const parse = readFileSync(
		new URL("../src/core/GameScript/ParseBCS.js", import.meta.url).pathname,
		"utf8",
	);
	for (const m of [
		"update",
		"evaluateAllBlocks",
		"executeString",
		"evaluateString",
		"executeAction",
		"cacheScript",
		"getName",
	]) {
		assert.match(gs, new RegExp(`\\b${m}\\b`, "i"), `GameScript.js: ${m}`);
	}
	for (const m of ["readResponseBlock", "readResponseSet", "readResponse"]) {
		assert.match(parse, new RegExp(`\\b${m}\\b`), `ParseBCS.js: ${m}`);
	}
});
