// r1438 — rule-12: two more upstream guard logs aligned verbatim.
// ParseText's arg loop now warns "parser was sidetracked: ..." when the char after
// the type letter isn't ':' (ParseText.cpp:178 actions / :350 triggers — fires for
// point args like "p(..." upstream too). TextArea::QueryText logs upstream's
// "QueryText: No selection found!" verbatim (TextArea.cpp:629).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { ParseText } from "../src/index.js";

function parserFixture() {
	const symbols = Object.fromEntries(
		Object.entries({
			action: "1 Sidetracked(P(1,2))\n2 Normal(I:Value*)\n8 NoAction()",
			trigger: "0x4001 Global(S:Name*,S:Scope*,I:Value*)",
			object: "1 Myself",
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
		actionFlags: {},
		triggerFlags: {},
		maxObjectNesting: 5,
		dialogIDSTableNames: [],
		dialogIDSOrder: [],
		log: (...entry) => logs.push(entry),
	});
	return { compiler, logs };
}

test("r1438 ParseText logs 'parser was sidetracked' for a non-colon arg (ParseText.cpp:178)", () => {
	const { compiler, logs } = parserFixture();
	compiler.generateAction("Sidetracked(5,6)");
	assert.ok(
		logs.some(
			([level, msg]) => level === "warning" && String(msg).startsWith("parser was sidetracked: p"),
		),
		`got: ${JSON.stringify(logs)}`,
	);
	// well-formed args do not warn
	const clean = parserFixture();
	clean.compiler.generateAction("Normal(1)");
	assert.ok(
		!clean.logs.some(([, msg]) => String(msg).includes("sidetracked")),
		`got: ${JSON.stringify(clean.logs)}`,
	);
});

test("r1438 TextArea.queryText logs upstream verbatim 'QueryText: No selection found!' (TextArea.cpp:629)", () => {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const ta = new TextArea();
		ta.selectOptions = { selectedSpan: null };
		assert.equal(ta.queryText(), "");
	} finally {
		setMainLogLevel(previous);
	}
	// the ScrollView base ctor's missing-template ERROR is the documented pre-Main.py
	// window law (r1407) — filter it like the EE diagnostics BENIGN list does
	const relevant = lines.filter((l) => !l.includes("missing default scrollbar template"));
	assert.deepEqual(relevant, ["ERROR [TextArea] QueryText: No selection found!"]);
});
