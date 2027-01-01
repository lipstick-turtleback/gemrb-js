// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	ACF_MISSING_OBJECT,
	AF_DIRECT,
	AF_HAS_OBJECT,
	TF_HAS_OBJECT,
	TF_MISSING_OBJECT,
	TF_NEGATE,
} from "../src/core/GameScript/ScriptFlags.js";
import {
	ieVarsMap,
	initializeIEScript,
	ParseText,
	Point,
	Scriptable,
	ScriptableType,
	Table,
} from "../src/index.js";

function fixture() {
	const symbols = Object.fromEntries(
		Object.entries({
			action:
				"1 ActionOverride(O:Actor*,A:Action*)\n2 SetGlobal(S:Name*,S:Scope*,I:Value*)\n3 SetInterrupt(I:Enabled*boolean)\n4 Direct(P:Point*)\n5 Named(O:Target*)\n6 Say(S:Text*)\n7 Move(P:Point*,I:V*,I:A*,I:B*,I:C*)\n8 NoAction()\n9 NoAction()\n10 Absent()\n11 Aimed(O:Target*,I:Time*)",
			trigger:
				"0x4001 Global(S:Name*,S:Scope*,I:Value*)\n0x4002 Seen(O:Target*)\n0x4003 Pair(S:A*,S:B*)\n0x4004 Missing()",
			object: "1 Myself\n2 Nearest\n3 EnemyOf",
			boolean: "0 False\n1 True",
			race: "4 Elf",
			gender: "2 Female",
			gemact: "12 NoAction()",
			instant: "",
		}).map(([name, text]) => [name, parseIds(`IDS\n${text}`, name)]),
	);
	const loadSymbol = (name) => symbols[name];
	const logs = [];
	const compiler = new ParseText({
		loadSymbol,
		actionSymbols: symbols.action,
		triggerSymbols: symbols.trigger,
		overrideActions: symbols.gemact,
		actionFlags: { 2: 8, 4: AF_DIRECT, 10: AF_HAS_OBJECT },
		triggerFlags: { 1: 8, 4: TF_HAS_OBJECT },
		maxObjectNesting: 5,
		dialogIDSTableNames: ["gender", "race"],
		dialogIDSOrder: [1, 0],
		log: (...entry) => logs.push(entry),
	});
	return { compiler, logs, loadSymbol };
}

test("text actions and triggers pack scopes and preserve the negation bit", () => {
	const { compiler } = fixture();
	const action = compiler.generateAction('SetGlobal("MyVar","GLOBAL",-1)');
	assert.equal(action.string0Parameter, "globalmyvar");
	assert.equal(action.int0Parameter, -1);
	assert.equal(action.flags, 0);
	const trigger = compiler.generateTrigger('!Global("MyVar","AR0602",0x2a)');
	assert.equal(trigger.string0Parameter, "ar0602myvar");
	assert.equal(trigger.int0Parameter, 42);
	assert.equal(trigger.triggerID, 1);
	assert.equal(trigger.flags, TF_NEGATE);
	assert.equal(compiler.generateAction('SetGlobal("x","LOCALS",010)').int0Parameter, 8);
});

test("actions prefer overrides while the main table resolves duplicate prototypes backwards", () => {
	const { compiler, loadSymbol } = fixture();
	assert.equal(compiler.generateAction("NoAction()").actionID, 12);
	loadSymbol("gemact").entries.length = 0;
	assert.equal(compiler.generateAction("NoAction()").actionID, 9);
});

test("action capability checks use override-first lookup without logging expected misses", () => {
	const { compiler, loadSymbol, logs } = fixture();
	loadSymbol("gemact").addSymbol("CapabilityOnly(", 40);
	assert.equal(compiler.hasAction("CapabilityOnly()"), true);
	assert.equal(compiler.hasAction("SetGlobal("), true);
	assert.equal(compiler.hasAction("RunToPoint("), false);
	assert.equal(compiler.hasAction("RunToPoint"), false);
	assert.deepEqual(logs, []);
});

test("typed IDS operands accept numeric precedence and distinguish unresolved symbols from zero", () => {
	const { compiler, logs } = fixture();
	assert.equal(compiler.generateAction("SetInterrupt(FALSE)").int0Parameter, 0);
	assert.equal(compiler.generateAction("SetInterrupt(ANYONE)").int0Parameter, 0);
	assert.equal(compiler.generateAction("SetInterrupt(missing)").int0Parameter, -1);
	assert.equal(compiler.generateAction("SetInterrupt(-0x10)").int0Parameter, -16);
	assert.deepEqual(logs, []);
});

test("nested selectors reverse filters, reorder dialog IDS fields, and retain omitted-object fallback", () => {
	const { compiler } = fixture();
	const { objectParameter } = compiler.generateTrigger("Seen(Nearest(EnemyOf([Female.Elf])))");
	assert.deepEqual(objectParameter.objectFilters.slice(0, 3), [3, 2, 0]);
	// NESTOBJ-1: upstream enters ParseIdsTarget on the `[` itself (ParseText.cpp:141–143), reads an
	// empty symbol and leaves [0, -1] here, which names a creature by number and not its kind.
	assert.deepEqual(objectParameter.objectFields.slice(0, 2), [4, 2]);
	assert.equal(compiler.generateAction('Named("Minsc")').objects[1].objectNameVar, "minsc");
	assert.equal(compiler.generateTrigger("Seen()").objectParameter.objectFilters[0], 1);
	assert.equal(compiler.generateTrigger("Missing()").flags, TF_MISSING_OBJECT);
	assert.equal(compiler.generateAction("Absent()").flags, ACF_MISSING_OBJECT);
});

// NESTOBJ-1, as the dialogues of BG1:EE and BG2:EE write it: the crew of KIERES.DLG attack
// LastTalkedToBy("kieres"), and the rest of the line must still be read.
test("a name inside a selector is kept, and the text goes on behind it", () => {
	const { compiler, logs } = fixture();
	const act = compiler.generateAction('ActionOverride("crew",Aimed(Nearest(EnemyOf("kieres")),8))');
	assert.equal(act.objects[0].objectName, "crew");
	assert.equal(act.objects[1].objectName, "kieres");
	assert.deepEqual(act.objects[1].objectFilters.slice(0, 3), [3, 2, 0]);
	assert.equal(act.int0Parameter, 8);
	const kind = compiler.generateAction("Aimed(Nearest([Female.Elf]),8)");
	assert.deepEqual(kind.objects[1].objectFields.slice(0, 2), [4, 2]);
	assert.equal(kind.int0Parameter, 8);
	assert.equal(compiler.generateAction('Aimed(Nearest("open').objects[1].objectName, "open");
	assert.deepEqual(logs, []);
});

// CONFUSE-1: a compiled script drops an object with nothing in it (ParseBCS.cpp:97–99) and flags it.
test("[ANYONE] in text means everyone, as it does in a compiled script", () => {
	const { compiler } = fixture();
	compiler.actionFlags[5] = AF_HAS_OBJECT;
	compiler.triggerFlags[2] = TF_HAS_OBJECT;
	for (const anyone of ["[ANYONE]", "[0]"]) {
		const action = compiler.generateAction(`Named(${anyone})`);
		assert.equal(action.objects[1], null);
		assert.equal(action.flags, ACF_MISSING_OBJECT);
		assert.equal(compiler.generateTrigger(`Seen(${anyone})`).flags, TF_MISSING_OBJECT);
	}
	const elf = compiler.generateAction("Named([0.Elf])");
	assert.deepEqual(elf.objects[1].objectFields.slice(0, 2), [4, 0]);
	assert.equal(elf.flags, 0);
});

test("ActionOverride keeps the inner action and transfers its sender into slot zero", () => {
	const { compiler } = fixture();
	const action = compiler.generateAction('ActionOverride("Imoen",SetGlobal("Door","MYAREA",1))');
	assert.equal(action.actionID, 2);
	assert.equal(action.objects[0].objectName, "imoen");
	assert.deepEqual(action.objects.slice(1), [null, null]);
	assert.equal(action.string0Parameter, "myareadoor");
});

test("points parse decimal coordinates and direct actions fill their global ID", () => {
	const { compiler } = fixture();
	const action = compiler.generateAction("Move([09.-08],1,2,3,4)");
	assert.deepEqual(action.pointParameter, new Point(9, -8));
	assert.deepEqual([action.int0Parameter, action.int1Parameter, action.int2Parameter], [1, 2, 4]);
	const direct = compiler.generateActionDirect("Direct([2.3])", { getGlobalID: () => 0xffffffff });
	assert.deepEqual(direct.pointParameter, new Point(-1, -1));
	assert.deepEqual(direct.objects[1].objectFields.slice(0, 2), [-1, -1]);
});

test("text strings retain hash prefixes and preserve the trigger/action comma distinction", () => {
	const { compiler } = fixture();
	assert.equal(compiler.generateAction('Say("Tash#Prefix")').string0Parameter, "tash#prefix");
	assert.equal(compiler.generateAction("Say(#Title#)").string0Parameter, "title");
	assert.equal(compiler.generateAction('Say("first,second")').string0Parameter, "first");
	const pair = compiler.generateTrigger('Pair("first,second","other")');
	assert.equal(pair.string0Parameter, "first,second");
	assert.equal(pair.string1Parameter, "other");
	assert.equal(compiler.generateAction('Say("unterminated)'), null);
	assert.equal(compiler.generateAction("ActionOverride(Myself,NoAction()"), null);
	assert.equal(compiler.generateTrigger("Unknown()"), null);
});

test("initialized text compilation shares packed variable actions and triggers with the runtime", () => {
	const { loadSymbol } = fixture();
	const { runtime } = initializeIEScript({
		loadSymbol,
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
		game: { locals: new ieVarsMap() },
	});
	const sender = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	runtime.executeString(sender, 'SetGlobal("Ready","GLOBAL",1)');
	sender.processActions();
	assert.equal(runtime.evaluateString(sender, 'Global("Ready","GLOBAL",1)'), 1);
	assert.equal(runtime.evaluateString(sender, '!Global("Ready","GLOBAL",1)'), 0);
});

test("compiles and runs an authored SetGlobal from the BG2 demo dialogue", {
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
	const tables = Object.fromEntries(
		await Promise.all(
			["trigger", "action", "object", "instant"].map(async (name) => [
				name,
				parseIds(await scheduler.getText(name, TYPE_BY_EXT.ids), name),
			]),
		),
	);
	const dialog = parseDlg({
		name: "AJANTI",
		bytes: await scheduler.getBytes("AJANTI", TYPE_BY_EXT.dlg),
	});
	const text = dialog.actions.find((value) => /^SetGlobal\([^\r\n]*\)\s*$/i.test(value ?? ""));
	assert.ok(text);
	const [, key, scope, value] = /SetGlobal\("([^"]+)","([^"]+)",(-?\d+)\)/i.exec(text);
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
		loadSymbol: (name) => tables[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 5"),
	});
	const sender = new Scriptable(ScriptableType.ST_AREA, { scriptRuntime: runtime });
	sender.setMap(loadedArea);
	runtime.executeString(sender, text);
	assert.ok(sender.getNextAction());
	sender.processActions();
	assert.equal(runtime.variables.checkVariable(sender, key, scope), Number(value) >>> 0);
});
