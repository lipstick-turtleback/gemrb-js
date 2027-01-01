// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { DebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	AF_CHASE,
	AF_DLG_INSTANT,
	AF_HAS_OBJECT,
	AF_INSTANT,
	AF_SCR_INSTANT,
	AF_SLEEP,
	TF_CONDITION,
	TF_HAS_OBJECT,
	TF_NEXT_OBJECT,
	TF_SAVED,
} from "../src/core/GameScript/ScriptFlags.js";
import { printFunction } from "../src/core/GameScript/ScriptTables.js";
import {
	GA,
	GFFlags,
	initializeIEScript,
	MemoryStream,
	Scriptable,
	ScriptableType,
	Table,
	TRIGGER,
} from "../src/index.js";

const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
ADDITIONAL_RECT 1
EXTRA_PARAMETERS_COUNT 1
TRIGGER_POINT 1
DIALOG_IDS_COUNT 2 gender race
DIALOG_IDS_ORDER 0 2 1`;

function initialize(symbolText = {}, options = {}) {
	const source = {
		trigger: "IDS\n16401 True()\n18 False()",
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
		...symbolText,
	};
	const tables = Object.fromEntries(
		Object.entries(source)
			.filter(([, text]) => text !== null)
			.map(([name, text]) => [name, parseIds(text, name)]),
	);
	return initializeIEScript({
		loadSymbol: (name) => tables[name],
		loadTable: () => new Table(layout),
		...options,
	});
}

test("BG2 action synonyms share handlers without masking genuine collisions", () => {
	const logs = [];
	initialize(
		{
			action: `IDS
34 UseItem(O:Target*,I:Slot*)
34 UseItemSlot(O:Target*,I:Slot*)
97 UseItemPoint(P:Target*,I:Slot*)
97 UseItemPointSlot(P:Target*,I:Slot*)
138 SetDialog(S:DialogFile*)
138 SetDialogue(S:DialogFile*)
175 SetLeavePartyDialogFile()
175 SetLeavePartyDialogueFile()
108 EscapeArea(S:Area*)
108 EscapeAreaMove(S:Area*)
250 CreateCreatureObjectCopy(S:ResRef*)
250 CreateCreatureObjectCopyEffect(S:ResRef*)
290 PlayDeadInterruptable(I:Time*)
290 PlayDeadInterruptible(I:Time*)`,
		},
		{ log: (...args) => logs.push(args) },
	);
	assert.equal(logs.filter(([, message]) => message.includes("is in collision with")).length, 0);
});

test("setup masks trigger IDs, keeps first actions and triggers, and resolves objects backwards", () => {
	const logs = [];
	const a = () => {};
	const b = () => {};
	const {
		runtime,
		matching,
		layout: parsed,
	} = initialize(
		{
			trigger: "IDS\n16401 Unknown()\n16401 True(O:Target*)\n17 False()\n300 True()",
			action: "IDS\n9 Alp()\n9 Beta()\n500 Alpha()\n-1 Alpha()",
			object: "IDS\n2 Early\n2 Late\n256 Early",
		},
		{
			links: {
				actions: [
					["alpha", a],
					["beta", b],
				],
				objects: [
					["early", a],
					["late", b],
				],
			},
			log: (...args) => logs.push(args),
		},
	);
	assert.equal(runtime.evaluateTrigger({ triggerID: 17 }, null), 1);
	assert.equal(runtime.triggerFlags[17], TF_CONDITION | TF_HAS_OBJECT);
	assert.equal(runtime.actions[9], a);
	assert.equal(matching.objects[2], b);
	assert.equal(logs.filter(([level]) => level === "error").length, 4);
	assert.ok(
		logs.some(([, message]) => message.includes("synonym of")),
		JSON.stringify(logs.filter(([l]) => l === "message")),
	);
	assert.deepEqual(parsed.objectIDSTableNames, ["race", "gender"]);
	assert.deepEqual(parsed.dialogIDSTableNames, ["gender", "race"]);
	assert.deepEqual(parsed.dialogIDSOrder, [1, 0]);
	assert.ok(matching.idTargets[0]({ getStat: () => 21 }, 21));
});

test("object and dialog IDS layout counts follow the script table fields (GameScript.cpp:1666–1734)", () => {
	const { layout: parsed } = initialize();
	assert.equal(parsed.objectIDSCount, 2);
	assert.equal(parsed.dialogObjectIDSCount, 2);
	assert.equal(parsed.objectFieldsCount, 1);
	assert.equal(parsed.maxObjectNesting, 2);
	assert.equal(parsed.extraParametersCount, 1);
	assert.equal(parsed.hasAdditionalRect, true);
	assert.equal(parsed.hasTriggerPoint, true);
	assert.deepEqual(parsed.dialogIDSOrder, [1, 0]);

	const fallback = initialize(
		{},
		{
			loadTable: () =>
				new Table(`2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
EXTRA_PARAMETERS_COUNT 1`),
		},
	);
	assert.equal(fallback.layout.dialogObjectIDSCount, 2);
	assert.deepEqual(fallback.layout.dialogIDSTableNames, ["race", "gender"]);
	assert.deepEqual(fallback.layout.dialogIDSOrder, [0, 1]);
	assert.equal(fallback.layout.hasAdditionalRect, false);
	assert.equal(fallback.layout.hasTriggerPoint, false);
});

test("override tables replace handlers, append symbols only for empty slots and discover the first trigger override", () => {
	const { runtime, symbols } = initialize({
		gemact: "IDS\n9 SetInterrupt(I:Interrupt*)\n10 SmallWait(I:Ticks*)",
		gemtrig:
			"IDS\n0x40e0 NextTriggerObject(O:Object*)\n0x4100 NextTriggerObject(O:Object*)\n0x4011 False()\n0x4013 True(O:Target*)",
	});
	assert.equal(symbols.actions.symbolOf(9), "noaction()"); // stored lower-case (IDSImporter.cpp:32)
	// GetValue is an exact case-insensitive scan (IDSImporter.cpp:36–43): the
	// full prototype-suffixed key resolves, the bare name does not.
	assert.equal(symbols.actions.valueOf("SmallWait(I:Ticks*)"), 10);
	assert.equal(symbols.actions.valueOf("SmallWait"), undefined);
	assert.equal(symbols.actions.prototypeOf("SmallWait"), "i:ticks*");
	assert.equal(symbols.triggers.symbolOf(0x4011), "true()");
	assert.equal(symbols.triggers.valueOf("True(O:Target*)"), 0x4013);
	assert.equal(runtime.evaluateTrigger({ triggerID: 17 }, null), 0);
	assert.equal(runtime.actionFlags[9], AF_INSTANT);
	assert.equal(runtime.triggerFlags[19], TF_CONDITION | TF_HAS_OBJECT);
	for (const id of [224, 256])
		assert.equal(runtime.triggerFlags[id], TF_NEXT_OBJECT | TF_CONDITION | TF_HAS_OBJECT);
});

test("instant, sleep, chase and saved-trigger metadata are loaded only for registered opcodes", () => {
	const { runtime, maxOperatingDistance } = initialize(
		{
			action: "IDS\n9 NoAction()\n10 Wait(I:Time*)",
			dlginst: "IDS\n9 NoAction\n499 Unregistered",
			scrinst: "IDS\n10 Wait",
			actsleep: "IDS\n9 NoAction",
			chase: "IDS\n10 Wait",
			svtriobj: "IDS\n0x4011 True\n0x4130 Unregistered",
		},
		{ hasFeature: (flag) => flag === GFFlags.AREA_OVERRIDE },
	);
	assert.equal(maxOperatingDistance, 120);
	assert.equal(runtime.actionFlags[9], AF_DLG_INSTANT | AF_SLEEP);
	assert.ok(runtime.actionFlags[10] & AF_SCR_INSTANT);
	assert.ok(runtime.actionFlags[10] & AF_CHASE);
	assert.equal(runtime.actionFlags[499], undefined);
	assert.equal(runtime.triggerFlags[17], TF_CONDITION | TF_SAVED);
	const owner = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	owner.setLastTrigger(17, 99);
	owner.setLastTrigger(TRIGGER.oncreation, 88);
	assert.equal(owner.objects.LastTrigger, 99);
	assert.throws(() => initialize({ instant: null }), /instant symbols/);
	assert.throws(() => initialize({ dlginst: "IDS", scrinst: null }), /scrinst symbols/);
	assert.throws(() => initialize({ object: null }), /critical scripting file/);
});

test("initialized runtime decodes IDS-selected action and trigger records and executes SmallWait", () => {
	const nil = '0 0 0 "" 0 OB';
	const bytes = new TextEncoder().encode(
		[
			"SC",
			"CR",
			"CO",
			"TR",
			'16401 0 0 0 0 [0,0] "" "" OB',
			nil,
			"TR",
			"CO",
			"RS",
			"RE",
			"100AC",
			"9OB",
			nil,
			"OB",
			nil,
			"OB",
			nil,
			'2 0 0 0 0"" "" AC',
			"RE",
			"RS",
			"CR",
			"SC",
		].join("\n"),
	);
	const { runtime } = initialize(
		{ action: "IDS\n9 SmallWait(I:Ticks*,O:Object*)" },
		{
			runtimeOptions: { readScriptStream: () => new MemoryStream("wait", bytes) },
		},
	);
	const owner = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	owner.setMap({
		getActorCount: () => 0,
		getScriptableByGlobalID: () => owner,
		isExplored: () => true,
		// SetMap's guard: a real map points to itself (Scriptable.cpp:110, Map.cpp:197).
		getCurrentArea() {
			return this;
		},
	});
	owner.setScript("wait", 0);
	owner.update();
	assert.ok(runtime.actionFlags[9] & AF_HAS_OBJECT);
	// Instant-list membership tries the action as it is added. ProcessActions
	// then runs the still-blocking action a second time in the same update.
	assert.equal(owner.CurrentActionState, 1);
	owner.processActions();
	assert.equal(owner.getCurrentAction(), null);
	assert.equal(
		runtime.matching.getScriptableFromObject(owner, { objectFilters: [1] }, GA.NO_UNSCHEDULED),
		owner,
	);
	owner.setMap(null);
	runtime.matching.game = { getActorByGlobalID: () => owner };
	assert.equal(runtime.matching.getScriptableFromObject(owner, { objectFilters: [1] }), owner);
});

test("initializes against BG2 demo IDS and GemRB's shared override table", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { UNHARDCODED_SHARED } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler, key } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const tables = {};
	for (const name of [
		"trigger",
		"action",
		"object",
		"instant",
		"dlginst",
		"scrinst",
		"actsleep",
		"chase",
		"svtriobj",
	]) {
		if (key.lookup(name, TYPE_BY_EXT.ids)) {
			const bytes = await scheduler.getBytes(name, TYPE_BY_EXT.ids);
			tables[name] = parseIds(new TextDecoder().decode(bytes), name);
		}
	}
	tables.gemtrig = parseIds(UNHARDCODED_SHARED["gemtrig.ids"]);
	const bg2Layout = new Table(`2DA V1.0
0
DATA 1 2 3 4 5 6 7
OBJECT_IDS_COUNT 7 ea general race class specific gender alignmen
MAX_OBJECT_NESTING 5`);
	const { runtime } = initializeIEScript({
		loadSymbol: (name) => tables[name],
		loadTable: () => bg2Layout,
	});
	assert.ok(runtime.triggerFlags[224] & TF_NEXT_OBJECT);
	// IDSImporter::GetValue is an exact case-insensitive scan over the stored symbol
	// (IDSImporter.cpp:36–43) — the demo stores "True()", so the bare name misses.
	assert.equal(tables.trigger.valueOf("True"), undefined);
	assert.equal(
		runtime.evaluateTrigger({ triggerID: tables.trigger.valueOf("True()") & 0x3fff }, null),
		1,
	);
	assert.ok(runtime.actions[tables.action.valueOf("Wait(I:Time*)")]);
	assert.ok(runtime.matching.objects[tables.object.valueOf("Myself")]);
});

test("printFunction prints the symbol whole — the fmt field never truncates (GameScript.cpp:1327–1335)", () => {
	// `AppendFormat("{} {:*^{}}", value, str, len)` with len = index of '(': a centering
	// field narrower than its text only pads a shorter one, so the parameter list stays
	// (W17-S6-09 — the port used to slice at the paren).
	assert.equal(printFunction("True(O:Target*)", 16401), "16401 True(O:Target*)");
	assert.equal(printFunction("Plain", 7), "7 Plain");
	assert.equal(printFunction("(I:*)", 3), "3 (I:*)");
});

test("setup diagnostics print through printFunction (upstream console text)", () => {
	const logs = [];
	const a = () => {};
	const b = () => {};
	initialize(
		{
			// 7: a real collision (two different handlers on one id)
			// 12: a synonym (second name resolves to a handler already at that id)
			// 20: nothing links it -> "Couldn't assign function to"
			action:
				"IDS\n7 Alpha(I:One*)\n7 Beta(I:Two*)\n12 Gamma(I:X*)\n12 Beta(I:Two*)\n20 Nolink(I:X*)",
		},
		{
			links: {
				actions: [
					["alpha", a],
					["beta", b],
				],
			},
			log: (...args) => logs.push(args),
		},
	);
	const messages = logs.map(([, message]) => message);
	// the action block names the NEW symbol (GameScript.cpp:1468), whole
	assert.ok(
		messages.some((m) => m === "beta(i:two*) is in collision with 7 beta(i:two*)"),
		JSON.stringify(messages),
	);
	// W18-S6-05 — the retry pass is CheckSynonym (GameScript.cpp:1377–1385): the symbol and
	// the **link table's** name whose function already owns that id ("beta"), not
	// printFunction(name, i). The debug-mode limb above is the one that prints a number.
	assert.ok(
		messages.some((m) => m === "gamma(i:x*) is a synonym of beta"),
		JSON.stringify(messages),
	);
	assert.ok(
		messages.some((m) => m === "Couldn't assign function to action: 20 nolink(i:x*)"),
		JSON.stringify(messages),
	);
});

test("an override with no link logs instead of vanishing (rule 12 port addition)", () => {
	const logs = [];
	initialize(
		{
			action: "IDS\n9 NoAction()",
			// gemact supplies an override symbol the action table has no handler for
			gemact: "IDS\n3 Unlinked()",
		},
		{ log: (...args) => logs.push(args) },
	);
	assert.ok(
		logs.some(([, m]) => m === "Couldn't assign function to override action: 3 unlinked()"),
		JSON.stringify(logs),
	);
});

test("W17-S6-09: debug mode logs the synonym limb; a trigger collision names the OLD symbol", () => {
	// GameScript.cpp:1411–1415 / :1467–1471 / :1524–1528 — an already-registered id whose
	// same link arrives under a second name logs "{} is a synonym of {}" at DEBUG when the
	// family's DebugMode bit is on. The port had no such limb.
	const logs = [];
	const wait = () => {};
	const zzz = () => {};
	const yes = () => {};
	setDebugMode(DebugMode.ACTIONS | DebugMode.TRIGGERS);
	try {
		initialize(
			{
				// the same id and the same link twice → the synonym limb, not a collision
				action: "IDS\n4 Wait(I:Time*)\n4 Wait(I:Time*)",
				// two different links on one trigger id → the collision limb, which upstream
				// prints with poi->Name (the registered link), not the new symbol
				trigger: "IDS\n9 Zzz()\n9 True()",
			},
			{
				links: {
					actions: [["wait", wait]],
					triggers: [
						["zzz", zzz],
						["true", yes],
					],
				},
				log: (...args) => logs.push(args),
			},
		);
	} finally {
		setDebugMode(DebugMode.ACTIONS | DebugMode.TRIGGERS, BitOp.NAND);
	}
	const messages = logs.map(([, message]) => message);
	assert.ok(
		messages.includes("wait(i:time*) is a synonym of 4 wait(i:time*)"),
		JSON.stringify(messages),
	);
	assert.ok(messages.includes("true() is in collision with 9 true"), JSON.stringify(messages));
});
