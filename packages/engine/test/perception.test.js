// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for CanSee / SeeCore (GSUtils.cpp) and the See/Detect/LOS perception
// triggers. These gate what an actor can perceive (validity, area, range, LOS).

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { Actor, canSee, GA, IE, initializeIEScript, Point, seeCore, Table } from "../src/index.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}) {
	const a = new Actor({});
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.setBase(IE.IE_VISUALRANGE, 28);
	return a;
}

// A shared map with controllable LOS; sender/target at the same spot (in range).
function scene({ los = true, targetPos = new Point(0, 0) } = {}) {
	const map = { isVisibleLOS: () => los };
	const sender = mkActor();
	const target = mkActor();
	sender.setPos(new Point(0, 0));
	target.setPos(targetPos);
	sender.area = map;
	target.area = map;
	const runtime = {
		matching: { getScriptableFromObject: () => target },
		hasFeature: () => false,
	};
	return { sender, target, map, runtime };
}
const trig = (o = {}) => ({ int0Parameter: 0, objectParameter: null, flags: 0, ...o });

// --- CanSee ---

test("canSee: same area + in range + LOS -> 1", () => {
	const { sender, target } = scene();
	assert.equal(
		canSee(sender, target, true, 0, () => false),
		1,
	);
});

test("canSee: different area -> 0", () => {
	const { sender, target } = scene();
	target.area = { isVisibleLOS: () => true };
	assert.equal(
		canSee(sender, target, true, 0, () => false),
		0,
	);
});

test("canSee: out of visual range -> 0", () => {
	const { sender, target } = scene({ targetPos: new Point(100000, 0) });
	assert.equal(
		canSee(sender, target, true, 0, () => false),
		0,
	);
});

test("canSee: LOS blocked -> 0", () => {
	const { sender, target } = scene({ los: false });
	assert.equal(
		canSee(sender, target, true, 0, () => false),
		0,
	);
});

test("canSee: range=false skips the range check (LOS still applies)", () => {
	// far target would fail the range check, but range=false skips it; LOS passes
	const { sender, target } = scene({ los: true, targetPos: new Point(100000, 0) });
	assert.equal(
		canSee(sender, target, false, 0, () => false),
		1,
		"range skipped, LOS true",
	);
	// with LOS blocked it still fails (the final LOS check is unconditional)
	const blocked = scene({ los: false, targetPos: new Point(100000, 0) });
	assert.equal(
		canSee(blocked.sender, blocked.target, false, 0, () => false),
		0,
	);
});

test("canSee: invalid target (dead + GA_NO_DEAD) -> 0", () => {
	const { sender, target } = scene();
	target.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(
		canSee(sender, target, true, GA.NO_DEAD, () => false),
		0,
	);
});

test("canSee: non-actor sender uses voodoo range, LOS only under 3ed", () => {
	const { target, map } = scene();
	const area = {
		Type: 6,
		Pos: new Point(0, 0),
		area: map,
		getCurrentArea: () => map,
		SMPos: new Point(0, 0),
	};
	// 2ed: non-actor gets no LOS -> returns 1 after range passes
	assert.equal(
		canSee(area, target, true, 0, () => false),
		1,
	);
	// 3ed: non-actor does the LOS check
	assert.equal(
		canSee(area, target, true, 0, (f) => f === 37),
		1,
	);
});

// --- SeeCore ---

test("seeCore marks LastSeen/LastMarked/LastTrigger on a successful see", () => {
	const { sender, target, runtime } = scene();
	assert.equal(seeCore(sender, trig(), 4, runtime), 1);
	assert.equal(sender.objects.LastSeen, target.getGlobalID());
	assert.equal(sender.objects.LastMarked, target.getGlobalID());
	assert.equal(sender.objects.LastTrigger, target.getGlobalID());
});

test("seeCore extraFlags&1 (just LOS) sets only LastTrigger", () => {
	const { sender, target, runtime } = scene();
	assert.equal(seeCore(sender, trig(), 1, runtime), 1);
	assert.equal(sender.objects.LastTrigger, target.getGlobalID());
	assert.equal(sender.objects.LastSeen, 0, "no LastSeen for pure LOS");
	assert.equal(sender.objects.LastMarked, 0);
});

test("seeCore returns 0 when the target cannot be seen", () => {
	const { sender, runtime } = scene({ los: false });
	assert.equal(seeCore(sender, trig(), 4, runtime), 0);
	assert.equal(sender.objects.LastSeen, 0);
});

test("seeCore int0=0 adds GA_NO_DEAD (dead target unseen)", () => {
	const { sender, target, runtime } = scene();
	target.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	// getScriptableFromObject is mocked to return target regardless, but canSee
	// applies the GA_NO_DEAD veto via validTarget.
	assert.equal(seeCore(sender, trig({ int0Parameter: 0 }), 4, runtime), 0);
	// int0=1 allows seeing dead
	assert.equal(seeCore(sender, trig({ int0Parameter: 1 }), 4, runtime), 1);
});

// --- See / Detect / LOS triggers ---

test("see/detect/los dispatch through SeeCore", () => {
	const { sender, runtime } = scene();
	assert.equal(handlers.see(sender, trig(), runtime), 1);
	assert.equal(handlers.detect(sender, trig(), runtime), 1);
	assert.equal(handlers.los(sender, trig({ int0Parameter: 5 }), runtime), 1, "LOS + range");
	// LOS blocked -> 0
	const blocked = scene({ los: false });
	assert.equal(handlers.see(blocked.sender, trig(), blocked.runtime), 0);
	assert.equal(handlers.los(blocked.sender, trig(), blocked.runtime), 0);
});

test("los also requires the range check to pass", () => {
	// visible but far away -> LOS sees it, but Range fails
	const { sender, target, runtime } = scene({ targetPos: new Point(100000, 0) });
	// canSee fails on range, so see itself returns 0 here
	assert.equal(handlers.los(sender, trig({ int0Parameter: 1 }), runtime), 0);
	void target;
});

// --- integration ---

test("integration: See evaluates through ScriptRuntime", () => {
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
		trigger: "IDS\n0x401C See(O:Object*)\n0x23 True()",
		action: "IDS\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	});
	const { sender, target } = scene();
	sender.services.scriptRuntime = runtime;
	runtime.matching.getScriptableFromObject = () => target;
	// See's symbol 0x401C masks to trigger ID 0x1C (28) — the 0x4000 condition bit.
	assert.equal(
		runtime.evaluateTrigger(
			{ triggerID: 0x1c, int0Parameter: 0, objectParameter: null, flags: 0 },
			sender,
		),
		1,
	);
});
