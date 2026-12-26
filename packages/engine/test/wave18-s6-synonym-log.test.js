// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-05 — the setup pass's retry diagnostics (W18-S6-05).
//
// Upstream's `CheckSynonym` (GameScript.cpp:1373–1381, called at :1438/:1494/:1546) is a plain
// two-string log: `"{} is a synonym of {}"` with the IDS symbol and the **link table's** name for
// the shared handler (`names[i].Name`). The port printed `<symbol> is a synonym of <id> <symbol>`
// (printFunction) — a number and a duplicate symbol where upstream names the first link whose
// function matches.
//
// The neighbouring "Couldn't assign function to …" limb (printed by
// `printFunction(buffer, table, j)`, GameScript.cpp:1333–1341) uses `table->GetValueIndex(j)`
// **unmasked**, so a condition trigger reports 16404, not the masked 20. The port printed the
// masked id.

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { Table } from "../src/core/Table.js";
import { initializeIEScript } from "../src/index.js";

const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
EXTRA_PARAMETERS_COUNT 1`;

/** Both limbs are pinned on triggers: the condition bit (0x4000) is exactly what the two
 * forms disagree about, since `opcode()` masks it away and `GetValueIndex` does not. */
function initialize(symbolText, options = {}) {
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

test("W18-S6-05: the retry synonym line names the link table's own name (GameScript.cpp:1373–1381)", () => {
	const logs = [];
	const shared = () => {};
	initialize(
		{
			// 20 arrives twice: `zzz` has no link (so it is deferred), `gamma` resolves to a
			// handler. The retry pass then finds the id filled and calls CheckSynonym with the
			// *link* name whose function is that handler — "gamma", not "20 gamma()".
			trigger: "IDS\n16401 True()\n18 False()\n20 Zzz()\n20 Gamma()",
		},
		{ links: { triggers: [["gamma", shared]] }, log: (...args) => logs.push(args) },
	);
	const messages = logs.filter(([level]) => level === "message").map(([, message]) => message);
	assert.ok(
		messages.includes("zzz() is a synonym of gamma"),
		`CheckSynonym prints idx and names[i].Name — got ${JSON.stringify(messages)}`,
	);
	// the old shape must be gone: no number, no repeated symbol
	assert.ok(
		!messages.some((m) => /is a synonym of \d+ /.test(m)),
		`printFunction is not what upstream logs here — got ${JSON.stringify(messages)}`,
	);
});

test("W18-S6-05: an unresolved row prints its unmasked IDS value (GameScript.cpp:1333–1341)", () => {
	const logs = [];
	initialize(
		{
			// 16404 is 0x4014: the condition bit plus trigger id 20. `opcode()` masks to 20, which
			// is under MAX_TRIGGERS, so the row is deferred — and `printFunction(table, j)` then
			// reads 16404 back off the table. The old port printed 20.
			trigger: "IDS\n16401 True()\n18 False()\n16404 Zzz()",
		},
		{ log: (...args) => logs.push(args) },
	);
	const messages = logs.filter(([level]) => level === "warning").map(([, message]) => message);
	assert.ok(
		messages.includes("Couldn't assign function to trigger: 16404 zzz()"),
		`GetValueIndex(j) is unmasked — got ${JSON.stringify(messages)}`,
	);
	assert.ok(
		!messages.some((m) => m === "Couldn't assign function to trigger: 20 zzz()"),
		"the masked id was the bug",
	);
});

test("W18-S6-05: the synonym search is first-match in link order, as upstream's names[] walk", () => {
	const logs = [];
	const shared = () => {};
	initialize(
		{
			trigger: "IDS\n16401 True()\n18 False()\n30 Zzz()\n30 Second()",
		},
		{
			// two link names share one handler; upstream stops at the first (names[i].Function)
			links: {
				triggers: [
					["second", shared],
					["first", shared],
				],
			},
			log: (...args) => logs.push(args),
		},
	);
	const messages = logs.filter(([level]) => level === "message").map(([, message]) => message);
	assert.ok(messages.includes("zzz() is a synonym of second"), `got ${JSON.stringify(messages)}`);
});
