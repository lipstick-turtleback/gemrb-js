// r1401 — rule-12: ParseText's parameter parser now logs the upstream per-parameter
// diagnostics (ParseText.cpp) instead of only the caller's generic "Malformed
// scripting": "Invalid type: x" (WARNING for actions :182, ERROR for triggers :354),
// "Invalid object count!" (:245) and "Invalid mergestrings: …" (:298).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { ParseText } from "../src/index.js";

function fixture() {
	const symbols = Object.fromEntries(
		Object.entries({
			action:
				"1 SetGlobal(S:Name*,S:Scope*,I:Value*)\n11 Weird(X:Foo*)\n12 Tri(O:A*,O:B*,O:C*)\n13 BadMerge(S:A*,I:B*)\n8 NoAction()",
			trigger: "0x4001 Global(S:Name*,S:Scope*,I:Value*)\n0x4005 Bad(X:Y*)",
			object: "1 Myself\n2 Nearest\n3 EnemyOf",
			boolean: "0 False\n1 True",
			gemact: "12 NoAction()",
			instant: "",
		}).map(([name, text]) => [name, parseIds(`IDS\n${text}`, name)]),
	);
	const logs = [];
	const compiler = new ParseText({
		loadSymbol: (name) => symbols[name],
		actionSymbols: symbols.action,
		triggerSymbols: symbols.trigger,
		overrideActions: symbols.gemact,
		actionFlags: { 13: 8 }, // AF_MERGESTRINGS
		triggerFlags: {},
		maxObjectNesting: 5,
		dialogIDSTableNames: [],
		dialogIDSOrder: [],
		log: (...entry) => logs.push(entry),
	});
	return { compiler, logs };
}

test("r1401 action with unknown parameter type logs WARNING 'Invalid type' (ParseText.cpp:181–184)", () => {
	const { compiler, logs } = fixture();
	assert.equal(compiler.generateAction("Weird(1)"), null);
	assert.ok(
		logs.some(([level, msg]) => level === "warning" && String(msg).includes("Invalid type: x")),
		`got: ${JSON.stringify(logs)}`,
	);
});

test("r1401 trigger with unknown parameter type logs ERROR 'Invalid type' (ParseText.cpp:353–355)", () => {
	const { compiler, logs } = fixture();
	assert.equal(compiler.generateTrigger("Bad(1)"), null);
	assert.ok(
		logs.some(([level, msg]) => level === "error" && String(msg).includes("Invalid type: x")),
		`got: ${JSON.stringify(logs)}`,
	);
});

test("r1401 action with a 4th object logs ERROR 'Invalid object count!' (ParseText.cpp:244–246)", () => {
	const { compiler, logs } = fixture();
	assert.equal(compiler.generateAction("Tri(O:Myself,O:Nearest,O:EnemyOf,O:Myself)"), null);
	assert.ok(
		logs.some(([level, msg]) => level === "error" && msg === "Invalid object count!"),
		`got: ${JSON.stringify(logs)}`,
	);
});

test("r1401 mergestring expected but missing logs ERROR 'Invalid mergestrings' (ParseText.cpp:297–299)", () => {
	const { compiler, logs } = fixture();
	assert.equal(compiler.generateAction('BadMerge("x",5)'), null);
	assert.ok(
		logs.some(
			([level, msg]) => level === "error" && String(msg).startsWith("Invalid mergestrings:"),
		),
		`got: ${JSON.stringify(logs)}`,
	);
	// control: well-formed SetGlobal still compiles, no parameter diagnostics
	const ok = fixture();
	assert.ok(ok.compiler.generateAction('SetGlobal("MyVar","GLOBAL",-1)'));
	assert.ok(!ok.logs.some(([, msg]) => String(msg).includes("Invalid")));
});
