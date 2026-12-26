// r1448 — verbatim fidelity: ScriptTables' oversized-symbol guard now logs upstream's
// exact "action/​Trigger {} ({}) is too high, ignoring" (GameScript.cpp:1359/:1395/
// :1456/:1511/:1562/:1601, ERROR) — was rephrased "is out of range, ignoring".
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { initializeIEScript, Table } from "../src/index.js";

const layout = `2DA V1.0
DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
ADDITIONAL_RECT 1
EXTRA_PARAMETERS_COUNT 1
TRIGGER_POINT 1
DIALOG_IDS_COUNT 2 gender race
DIALOG_IDS_ORDER 0 2 1`;

function fixture() {
	const logs = [];
	const source = {
		trigger: "IDS\n0x23 True()\n9999 WeirdT()",
		action: "IDS\n120 SetFaction(O:Object*,I:Value*)\n9 NoAction()\n9998 WeirdA(I:Int*)",
		object: "IDS\n1 Myself\n9997 WeirdO",
		gemact: "IDS\n9996 WeirdG()",
		gemtrig: "IDS\n9995 WeirdGT()",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
		log: (...entry) => logs.push(entry),
	});
	return logs;
}

test("r1448 oversized action/trigger/object/gemact/gemtrig ids log upstream 'too high, ignoring' (GameScript.cpp)", () => {
	const logs = fixture();
	const errors = logs.filter(([lvl]) => lvl === "error").map(([, msg]) => String(msg));
	assert.ok(
		errors.includes("action 9998 (weirda(i:int*)) is too high, ignoring"),
		JSON.stringify(errors),
	);
	assert.ok(
		errors.includes("Trigger 9999 (weirdt()) is too high, ignoring"),
		JSON.stringify(errors),
	);
	assert.ok(errors.includes("object 9997 (weirdo) is too high, ignoring"), JSON.stringify(errors));
	assert.ok(
		errors.includes("action 9996 (weirdg()) is too high, ignoring"),
		JSON.stringify(errors),
	);
	assert.ok(
		errors.includes("Trigger 9995 (weirdgt()) is too high, ignoring"),
		JSON.stringify(errors),
	);
	assert.ok(!errors.some((m) => m.includes("out of range")), "old rephrased text is gone");
});
