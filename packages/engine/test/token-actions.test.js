// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the dialog token actions (SetToken/SetTokenGlobal/SetTokenObject).
// Tokens substitute into dialog/text; the dictionary is engine state, TLK
// resolution is a host seam.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor, initializeIEScript, Table } from "../src/index.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

function mkActor(shortName) {
	const a = new Actor({});
	a.activate();
	if (shortName !== undefined) a.ShortName = shortName;
	return a;
}
function rt({ target = null, vars = {}, getString = (s) => `str${s}` } = {}) {
	return {
		tokenDictionary: new Map(),
		getString,
		variables: { checkVariable: (_s, name) => (name in vars ? vars[name] : null) },
		matching: { getScriptableFromObject: () => target },
	};
}
const act = (o = {}) => ({
	int0Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	objects: [null, null, null],
	flags: 0,
	...o,
});

test("settoken stores the resolved strref text under the token", () => {
	const r = rt();
	handlers.settoken(mkActor(), act({ string0Parameter: "TOKEN", int0Parameter: 42 }), r);
	assert.equal(r.tokenDictionary.get("TOKEN"), "str42");
});

test("settokenglobal stores the variable value as a string", () => {
	const r = rt({ vars: { COUNTER: 7 } });
	handlers.settokenglobal(
		mkActor(),
		act({ string0Parameter: "COUNTER", string1Parameter: "NUM" }),
		r,
	);
	assert.equal(r.tokenDictionary.get("NUM"), "7");
	// unset variable reads as 0
	handlers.settokenglobal(
		mkActor(),
		act({ string0Parameter: "MISSING", string1Parameter: "Z" }),
		r,
	);
	assert.equal(r.tokenDictionary.get("Z"), "0");
});

test("settokenobject stores the target's short name", () => {
	const target = mkActor("Imoen");
	const r = rt({ target });
	handlers.settokenobject(mkActor(), act({ string0Parameter: "NAME" }), r);
	assert.equal(r.tokenDictionary.get("NAME"), "Imoen");
});

test("settokenobject is a no-op for a non-actor target", () => {
	const r = rt({ target: { Type: 6 } });
	handlers.settokenobject(mkActor(), act({ string0Parameter: "NAME" }), r);
	assert.equal(r.tokenDictionary.size, 0);
});

test("integration: SetToken executes through ScriptRuntime", () => {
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
	const source = {
		trigger: "IDS\n0x23 True()",
		action: "IDS\n140 SetToken(S:Token*,I:StrRef*)\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
		runtimeOptions: { getString: (s) => `resolved:${s}` },
	});
	runtime.executeAction(mkActor(), {
		actionID: 140,
		objects: [null, null, null],
		string0Parameter: "TK",
		int0Parameter: 99,
		flags: 0,
	});
	assert.equal(runtime.tokenDictionary.get("TK"), "resolved:99");
});
