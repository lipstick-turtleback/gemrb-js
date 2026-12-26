// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	DLG_TR_ACTION,
	DLG_TR_TRIGGER,
	splitDialogStatements,
} from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	Dialog,
	GFFlags,
	ieVarsMap,
	importDialog,
	initializeIEScript,
	Scriptable,
	ScriptableType,
	Table,
} from "../src/index.js";

test("dialog splitting follows the two-pass rules for adjacent and malformed statements", () => {
	assert.deepEqual(splitDialogStatements('First()Second("with spaces")'), [
		"First()",
		'Second("withspaces")',
	]);
	assert.deepEqual(splitDialogStatements('Call(\n 13., 2);\r\nSetGlobal("a","GLOBAL",1)'), [
		"Call(13,2)",
		'SetGlobal("a","GLOBAL",1)',
	]);
	assert.deepEqual(splitDialogStatements('Say("unterminated\r\nTrue()'), [
		'Say("unterminated',
		"True()",
	]);
	assert.deepEqual(splitDialogStatements("First()\0Second()"), ["First()"]);
	assert.deepEqual(splitDialogStatements("Incomplete("), []);
	assert.deepEqual(splitDialogStatements("// True()\nFalse()"), ["False()"]);
	assert.deepEqual(splitDialogStatements("// comment\nTrue()"), ["", ""]);
});

test("opening-state selection follows trigger order, while random selection wraps in file order", () => {
	const state = (condition) => ({ condition });
	const dialog = new Dialog(
		"test",
		0,
		[2, 1, 3, 0],
		[state({ id: 0 }), state(null), state({ id: 2 }), state({ id: 3 })],
	);
	const visited = [];
	const runtime = {
		evaluateCondition: (condition, sender) => {
			assert.equal(sender, "speaker");
			visited.push(condition.id);
			return condition.id !== 3;
		},
		rand: (min, max) => {
			assert.deepEqual([min, max], [0, 3]);
			return 3;
		},
	};
	assert.equal(dialog.findFirstState("speaker", runtime), 2);
	assert.equal(dialog.findRandomState("speaker", runtime), 0);
	assert.deepEqual(visited, [2, 3, 0]);
	assert.equal(dialog.getState(-1), null);
	assert.equal(dialog.getState(4), null);
	const empty = new Dialog("", 0, [], []);
	assert.equal(empty.findRandomState("speaker", runtime), -1);
	const fail = { ...runtime, evaluateCondition: () => false };
	assert.equal(dialog.findFirstState("speaker", fail), -1);
	assert.equal(dialog.findRandomState("speaker", fail), -1);
});

function fixture(version) {
	const stateOffset = version === 104 ? 52 : 48;
	const transitionOffset = stateOffset + 3 * 16;
	const stateTable = transitionOffset + 32;
	const transitionTable = stateTable + 16;
	const actionTable = transitionTable + 8;
	const textOffset = actionTable + 8;
	const stateText = "// true condition";
	const actions = "Good()Broken()Good()";
	const bytes = new Uint8Array(textOffset + stateText.length + actions.length);
	const dv = new DataView(bytes.buffer);
	const enc = new TextEncoder();
	const write = (offset, ...values) => {
		for (const [i, value] of values.entries()) dv.setUint32(offset + 4 * i, value, true);
	};
	bytes.set(enc.encode("DLG V1.0"));
	write(8, 3, stateOffset, 1, transitionOffset, stateTable, 2, transitionTable, 1, actionTable, 1);
	if (version === 104) write(48, 7);
	write(stateOffset, 100, 0, 1, 0xffffffff, 101, 0, 1, 0, 102, 1, 1, 1);
	write(transitionOffset, DLG_TR_TRIGGER | DLG_TR_ACTION, 2, 3, 0, 0);
	write(stateTable, textOffset, stateText.length);
	write(actionTable, textOffset + stateText.length, actions.length);
	bytes.set(enc.encode(stateText + actions), textOffset);
	return { bytes, name: "test" };
}

test("import distinguishes absent state conditions from empty transition conditions and compiles per state", () => {
	const logs = [];
	const runtime = {
		hasFeature: () => false,
		generateTrigger: () => assert.fail("comment-only condition should contain no triggers"),
		generateAction: (statement) => (statement === "Good()" ? { actionID: 5 } : null),
		log: (_level, message) => logs.push(message),
	};
	const resource = fixture(100);
	const dialog = importDialog(resource, runtime);
	assert.equal(dialog.Flags, 1);
	assert.deepEqual(dialog.Order, [1, 2, 0]);
	assert.deepEqual(dialog.getState(0).condition, { triggers: [] });
	assert.deepEqual(dialog.getState(1).condition, { triggers: [] });
	assert.equal(dialog.getState(2).condition, null);
	assert.deepEqual(dialog.getState(2).transitions, [null]);
	const first = dialog.getState(0).transitions[0];
	const second = dialog.getState(1).transitions[0];
	assert.deepEqual(first.condition, { triggers: [] });
	assert.deepEqual(first.actions, [{ actionID: 5 }, { actionID: 5 }]);
	assert.notEqual(first.actions[0], second.actions[0]);
	assert.equal(first.textStrRef, 0xffffffff);
	assert.deepEqual(logs, ["Can't compile action: Broken()", "Can't compile action: Broken()"]);
	const bg2 = { ...runtime, hasFeature: (flag) => flag === GFFlags.FORCE_DIALOGPAUSE };
	assert.equal(importDialog(resource, bg2).Flags, 0);
	assert.equal(importDialog(fixture(104), bg2).Flags, 7);
	const dv = new DataView(resource.bytes.buffer);
	dv.setUint32(dv.getUint32(20, true) + 12, 1, true);
	assert.equal(importDialog(resource, runtime).getState(0).transitions[0].condition, null);
});

test("imports BG2 demo AJANTI transitions and executes a compiled dialogue action", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { parseDlg } = await import("@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const ids = Object.fromEntries(
		await Promise.all(
			["trigger", "action", "object", "instant"].map(async (name) => [
				name,
				parseIds(await scheduler.getText(name, TYPE_BY_EXT.ids)),
			]),
		),
	);
	const resource = { name: "AJANTI", bytes: await scheduler.getBytes("AJANTI", TYPE_BY_EXT.dlg) };
	const raw = parseDlg(resource);
	const index = raw.transitions.findIndex((transition) =>
		/^SetGlobal\([^\r\n]*\)\s*$/i.test(transition.actionText ?? ""),
	);
	assert.ok(index >= 0);
	const [, key, scope, value] = /SetGlobal\("([^"]+)","([^"]+)",(-?\d+)\)/i.exec(
		raw.transitions[index].actionText,
	);
	const loadedArea = {
		locals: new ieVarsMap(),
		getCurrentArea() {
			return this;
		},
	};
	const game = {
		locals: new ieVarsMap(),
		findMap: (name) => (name === scope.toUpperCase() ? 0 : -1),
		getMap: () => loadedArea,
	};
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
	});
	const dialog = importDialog(resource, runtime);
	const stateIndex = raw.states.findIndex(
		(state) =>
			index >= state.firstTransition && index < state.firstTransition + state.transitionsCount,
	);
	assert.ok(stateIndex >= 0);
	const transition =
		dialog.getState(stateIndex).transitions[index - raw.states[stateIndex].firstTransition];
	// IDSImporter::GetValue is an exact scan over the verbatim stored symbol
	// (IDSImporter.cpp:36–43); the demo stores "SetGlobal(S:Name*,S:Area*,I:Value*)".
	assert.equal(
		transition.actions[0]?.actionID,
		ids.action.valueOf("SetGlobal(S:Name*,S:Area*,I:Value*)"),
	);
	const target = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	target.setMap(loadedArea);
	for (const action of transition.actions) target.addAction(action);
	target.processActions();
	assert.equal(runtime.variables.checkVariable(target, key, scope), Number(value) >>> 0);
});
