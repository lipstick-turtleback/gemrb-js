// SPDX-License-Identifier: GPL-2.0-or-later
// The gemact/gemtrig LoadSymbol law: GemRB mounts unhardcoded/shared as the last
// resource source (Interface.cpp:328–401) and the ResourceManager resolves per
// *resource*, not line by line (ResourceManager.cpp:166) — so a game table wins whole
// and only a missing one falls back to the vendored shared copy. Merging gemtrig would
// silently move NextTriggerObjectID, which SetupOverrideTriggers takes from the first
// matching entry in table order (GameScript.cpp:1604).
import assert from "node:assert/strict";
import test from "node:test";
import { loadScriptSymbolTable } from "../src/boot.js";
import { initializeIEScript } from "../src/core/GameScript/ScriptTables.js";
import { Table } from "../src/core/Table.js";
import { UNHARDCODED_SHARED } from "../src/data/unhardcoded/index.js";
import { parseIds } from "../src/plugins/IDSImporter/IDSImporter.js";

const shared = UNHARDCODED_SHARED;

test("a missing game table falls back to the vendored shared table", () => {
	const table = loadScriptSymbolTable("gemtrig", null, shared, parseIds);
	assert.ok(table, "the shared gemtrig.ids is used");
	assert.equal(table.valueToSymbol.get(0x40e0), "NEXTTRIGGEROBJECT(O:OBJECT*)");
	assert.equal(table.valueToSymbol.get(0x4100), "NEXTTRIGGEROBJECT(O:OBJECT*)");
});

test("an empty game table shadows the shared table whole (BG2:EE ships an empty gemtrig)", () => {
	const empty = parseIds("", "gemtrig");
	const table = loadScriptSymbolTable("gemtrig", empty, shared, parseIds);
	assert.equal(table, empty, "the game's table is returned untouched");
	assert.equal(table.entries.length, 0, "no shared entry leaks in");
});

test("a partial game table is never line-merged for triggers", () => {
	// IWD2's shared gemtrig declares only 0x4100; the shared copy also carries 0x40e0.
	const iwd2 = parseIds("IDS\n0x4100 NextTriggerObject(O:Object*)\n", "gemtrig");
	const table = loadScriptSymbolTable("gemtrig", iwd2, shared, parseIds);
	assert.equal(table.entries.length, 1);
	assert.equal(
		table.valueToSymbol.get(0x40e0),
		undefined,
		"the shared 0x40e0 line does not leak in",
	);
	assert.equal(table.valueToSymbol.get(0x4100), "NEXTTRIGGEROBJECT(O:OBJECT*)");
});

test("a partial gemact keeps the documented merge, the game's entries winning", () => {
	const partial = parseIds("IDS\n0x1234 ForceSpellRES(S:Spell*)\n", "gemact");
	const table = loadScriptSymbolTable("gemact", partial, shared, parseIds);
	assert.ok(table.entries.length > 1, "the shared actions are filled in");
	assert.ok(table.findString("forcespellres(") >= 0, "the game's own entry survives");
	// the game text is appended last, so its value wins for a colliding symbol
	const collided = parseIds("IDS\n0x9999 Spell(S:Spell*,O:Target*)\n", "gemact");
	const merged = loadScriptSymbolTable("gemact", collided, shared, parseIds);
	assert.equal(merged.symbolToValue.get("SPELL(S:SPELL*,O:TARGET*)") ?? 0x9999, 0x9999);
});

test("NextTriggerObjectID follows the game's own gemtrig id, not the merged one", () => {
	const layout = {
		objectIDSCount: 7,
		actionFlags: [],
		triggerFlags: [],
	};
	const runtime = (gameTrigText) => {
		const tables = loadSymbolFor(gameTrigText);
		return initializeIEScript({
			loadSymbol: (name) => tables[name] ?? null,
			// script.2da is mandatory (GameScript.cpp:1752–1762); the default row is enough.
			loadTable: () =>
				new Table("2DA V1.0\n0\nDATA 1 2\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1"),
			...layout,
		});
	};
	// a game that declares only the IWD2 spelling: id 0x4100 & 0x3fff = 256
	assert.equal(runtime("IDS\n0x4100 NextTriggerObject(O:Object*)\n").nextTriggerObjectID, 256);
	// no game table at all: the shared 0x40e0 line gives 224
	assert.equal(runtime(null).nextTriggerObjectID, 224);
});

/** Minimal symbol set: the real trigger/action IDS plus one gemtrig/gemact table. */
function loadSymbolFor(gameTrigText) {
	return {
		trigger: parseIds(
			"IDS\n1 MYSELF\n0x40e0 NextTriggerObject(O:Object*)\n0x4100 NextTriggerObject(O:Object*)\n",
			"trigger",
		),
		action: parseIds("IDS\n1 NoAction()\n", "action"),
		object: parseIds("IDS\n1 Myself\n", "object"),
		gemtrig: loadScriptSymbolTable(
			"gemtrig",
			gameTrigText === null ? null : parseIds(gameTrigText, "gemtrig"),
			shared,
			parseIds,
		),
		gemact: loadScriptSymbolTable("gemact", null, shared, parseIds),
		instant: parseIds("IDS\n1 NoAction()\n", "instant"),
		dlginst: null,
	};
}
