// Typed IDS tables + opcode naming (AR0603 census round). The demo disc's
// real script text calls SetInterrupt(FALSE); the demo ACTION.ids types the
// operand `I:State*Boolean` (line 86), so the symbol must resolve against
// boolean.ids exactly like GemRB's GetIdsValue loads the table named after
// the `*` suffix (ParseText.cpp:55–79 → :30–53) — a missing table yields -1
// (ParseText.cpp:43–45), and a nonzero int0 **enables** interrupts
// (Actions.cpp:6777), so -1 silently flips the opcode's meaning. Also pins
// the EquipRanged/EquipMostDamagingMelee no-op handlers (Actions.cpp:
// 6718–6734 → Inventory.cpp:1784–1823) and the ACTION.ids-named no-handler
// warning. Real-disc proof (demo ships boolean.ids): the GRB_TEST_DATA block
// at the bottom.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LOG_LEVEL, mainLogger, parseIds } from "@grb/core";

import {
	actionSymbolById,
	buildScriptRegistry,
	missingIdsTables,
	Scriptable,
	TYPE,
} from "../src/index.js";
import { compileTextActions } from "../src/script-text.js";

// The AR0603 pair plus SetInterrupt, at their real demo ACTION.ids values
// (probe on the disc table: 149 EQUIPMOSTDAMAGINGMELEE, 174 EQUIPRANGED).
const ACT_IDS = [
	"86 SetInterrupt(I:State*Boolean)",
	"149 EquipMostDamagingMelee(O:OBJECT*)",
	"174 EquipRanged(O:OBJECT*)",
	"300 UnknownThing(O:OBJECT*)",
].join("\n");

// Demo boolean.ids verbatim (first line is its value-count); FALSE/TRUE are
// the only symbols the disc's script text uses.
const BOOLEAN_IDS = "5\r\n0 FALSE\r\n1 TRUE";

/** Capture mainLogger lines at ≥ WARNING for the duration of fn. */
function captureWarnings(fn) {
	const sink0 = mainLogger.sink;
	const level0 = mainLogger.getLevel();
	const lines = [];
	mainLogger.sink = (entry) => lines.push(entry.text);
	mainLogger.setLevel(LOG_LEVEL.DEBUG);
	try {
		fn();
	} finally {
		mainLogger.sink = sink0;
		mainLogger.setLevel(level0);
	}
	return lines;
}

const actor = (opts = {}) => Object.assign(new Scriptable({ type: TYPE.ACTOR }), opts);
const fakeWorld = (registry) => ({
	scriptRegistry: registry,
	resolveObject: () => null,
	gameTime: 0,
	rng: () => 0.5,
});

test("missingIdsTables finds boolean from the prototype and goes quiet when loaded", () => {
	const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
	assert.ok(missingIdsTables(registry).includes("boolean"));
	registry.idsTables.set("boolean", parseIds(BOOLEAN_IDS, "boolean.ids"));
	assert.deepEqual(missingIdsTables(registry), []);
});

test("SetInterrupt(FALSE) compiles to int0=0 once boolean.ids is registered (Actions.cpp:6777 polarity)", () => {
	const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
	registry.idsTables.set("boolean", parseIds(BOOLEAN_IDS, "boolean.ids"));
	const [a] = compileTextActions("SetInterrupt(FALSE)", registry);
	assert.equal(a.id, 86);
	assert.equal(a.int0, 0); // 0 = DISABLE interrupts; the bug was −1 = ENABLE
	const [b] = compileTextActions("SetInterrupt(TRUE)", registry);
	assert.equal(b.int0, 1);
});

test("without the table FALSE parses -1 and warns (deviation: WARNING, upstream ERROR at ParseText.cpp:43)", () => {
	const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
	let action;
	const lines = captureWarnings(() => {
		[action] = compileTextActions("SetInterrupt(FALSE)", registry);
	});
	assert.equal(action.int0, -1);
	assert.ok(
		lines.some((l) => /missing ids table boolean for symbol "false"/.test(l)),
		`expected the missing-table warning, got ${JSON.stringify(lines)}`,
	);
});

test("actionSymbolById names opcodes from ACTION.ids regardless of handler presence", () => {
	const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
	assert.equal(actionSymbolById(registry, 174), "EQUIPRANGED");
	assert.equal(actionSymbolById(registry, 149), "EQUIPMOSTDAMAGINGMELEE");
	assert.equal(actionSymbolById(registry, 4000), undefined);
	assert.equal(actionSymbolById(null, 174), undefined);
});

test("EquipRanged + EquipMostDamagingMelee dispatch cleanly and release the same tick", () => {
	const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
	const w = fakeWorld(registry);
	for (const [id, name] of [
		[149, "EquipMostDamagingMelee"],
		[174, "EquipRanged"],
	]) {
		const a = actor({ globalId: id, areaId: `TESTEQ${id}` });
		const lines = captureWarnings(() => {
			a.queueActions([{ id, int0: 0, int1: 0, int2: 0, str0: "", str1: "", objects: [] }], w);
			a.update(w); // drains the queue and starts the action
			a.update(w);
		});
		assert.ok(!a.currentAction && a.actionQueue.length === 0, `${name} did not release`);
		assert.ok(
			!lines.some((l) => l.includes("no handler for action")),
			`${name} hit the no-handler path: ${JSON.stringify(lines)}`,
		);
	}
});

test("no-handler warning prints the ACTION.ids symbol, not a bare number", () => {
	const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });
	// Drop the handler so id 300 takes the warning path even though it is
	// an IDS symbol — this is exactly the "#174 (DUERGAR#1034)" shape we
	// saw in the AR0603 console dump.
	registry.actionsByName.delete("unknownthing");
	registry.actionsById.delete(300);
	const a = actor({ globalId: 300, areaId: "TESTNOHANDLER" });
	const lines = captureWarnings(() => {
		a.queueActions(
			[{ id: 300, int0: 0, int1: 0, int2: 0, str0: "", str1: "", objects: [] }],
			fakeWorld(registry),
		);
		a.update(fakeWorld(registry));
	});
	assert.ok(
		lines.some((l) => /no handler for action UNKNOWNTHING \(#300\)/.test(l)),
		`expected the IDS-named warning, got ${JSON.stringify(lines)}`,
	);
});

/* ---------------------------------------------------------------------------
 * Real disc (GRB_TEST_DATA=1): the demo ships boolean.ids, and MGAPPR02.dlg
 * action text runs `SetInterrupt(FALSE)` — with the host preload law
 * (missingIdsTables + getText per table) the symbol must resolve to 0 on
 * real disc data, and the disc ACTION.ids must name the AR0603 pair.
 * ------------------------------------------------------------------------- */

const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip =
	process.env.GRB_TEST_DATA === "1" ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo disc ships boolean.ids and ACTION.ids names the AR0603 pair", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression: nodeCompression },
	);
	const [actionText, booleanText] = await Promise.all([
		scheduler.getText("ACTION", 0x03f0),
		scheduler.getText("BOOLEAN", 0x03f0),
	]);
	const registry = buildScriptRegistry({ actionIdsText: actionText, triggerIdsText: "" });
	// The real disc prototypes type many operands (spell/slots/weather/...);
	// the host preloads every one the disc ships and the missing ones keep
	// GemRB's missing-table law (ParseText.cpp:43–45). boolean is the table
	// the AR0603 dump triaged this round.
	assert.ok(
		missingIdsTables(registry).includes("boolean"),
		`boolean must be among the typed tables the real prototypes reference, got ${JSON.stringify(missingIdsTables(registry))}`,
	);
	// Host preload law (apps/web/main.js): fetch each missing table and register.
	registry.idsTables.set("boolean", parseIds(booleanText, "boolean.ids"));
	assert.equal(registry.idsTables.get("boolean").valueOf("FALSE"), 0);
	assert.equal(actionSymbolById(registry, 174), "EQUIPRANGED");
	assert.equal(actionSymbolById(registry, 149), "EQUIPMOSTDAMAGINGMELEE");
	// And the real opcode compiles to the real polarity on real data.
	const [a] = compileTextActions("SetInterrupt(FALSE)", registry);
	assert.equal(a.int0, 0);
});
