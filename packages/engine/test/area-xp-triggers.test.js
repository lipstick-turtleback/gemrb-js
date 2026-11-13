// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the area/XP triggers: AreaCheck, AreaType, XP/XPGT/XPLT.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@grb/core";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { Actor, AreaMap, IE, initializeIEScript, Table } from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}) {
	const a = new Actor({});
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}
function rt({ target = null } = {}) {
	return { matching: { getScriptableFromObject: () => target }, hasFeature: () => false };
}
const trig = (o = {}) => ({
	int0Parameter: 0,
	string0Parameter: "",
	objectParameter: null,
	flags: 0,
	...o,
});

test("areacheck matches the current area's script ref (case-insensitive)", () => {
	const sender = mkActor();
	sender.area = new AreaMap("AR0602", null);
	assert.equal(handlers.areacheck(sender, trig({ string0Parameter: "ar0602" }), rt()), 1);
	assert.equal(handlers.areacheck(sender, trig({ string0Parameter: "AR0602" }), rt()), 1);
	assert.equal(handlers.areacheck(sender, trig({ string0Parameter: "ar0700" }), rt()), 0);
	// no area -> 0
	assert.equal(handlers.areacheck(mkActor(), trig({ string0Parameter: "ar0602" }), rt()), 0);
});

test("areatype tests the area flags; no map returns 1", () => {
	const sender = mkActor();
	sender.area = new AreaMap("ar0602", null, { AreaType: 0b101 });
	assert.equal(handlers.areatype(sender, trig({ int0Parameter: 0b001 }), rt()), 1);
	assert.equal(handlers.areatype(sender, trig({ int0Parameter: 0b100 }), rt()), 1);
	assert.equal(handlers.areatype(sender, trig({ int0Parameter: 0b010 }), rt()), 0);
	// upstream returns 1 when there is no map
	assert.equal(handlers.areatype(mkActor(), trig({ int0Parameter: 0 }), rt()), 1);
});

test("xp/xpgt/xplt compare unsigned IE_XP on the target", () => {
	const target = mkActor({ [IE.IE_XP]: 1000 });
	const sender = mkActor();
	const r = rt({ target });
	assert.equal(handlers.xp(sender, trig({ int0Parameter: 1000 }), r), 1);
	assert.equal(handlers.xp(sender, trig({ int0Parameter: 999 }), r), 0);
	assert.equal(handlers.xpgt(sender, trig({ int0Parameter: 999 }), r), 1);
	assert.equal(handlers.xpgt(sender, trig({ int0Parameter: 1000 }), r), 0);
	assert.equal(handlers.xplt(sender, trig({ int0Parameter: 1001 }), r), 1);
	assert.equal(handlers.xplt(sender, trig({ int0Parameter: 1000 }), r), 0);
	// no actor -> 0
	assert.equal(handlers.xp(sender, trig(), rt({ target: null })), 0);
});

test("integration: AreaCheck evaluates through ScriptRuntime", () => {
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
		trigger: "IDS\n0x100 AreaCheck(S:Area*)\n0x23 True()",
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	});
	const sender = mkActor();
	sender.area = new AreaMap("AR0602", null);
	// AreaCheck's symbol 0x100 has no high condition bit; ID stays 0x100 (256).
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x100, string0Parameter: "ar0602", flags: 0 }, sender),
		1,
	);
	assert.equal(
		runtime.evaluateTrigger({ triggerID: 0x100, string0Parameter: "ar9999", flags: 0 }, sender),
		0,
	);
});
