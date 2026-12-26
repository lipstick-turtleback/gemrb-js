// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the second action batch (ActionLinks.js): SetFaction/SetTeam/SetHP,
// SetSavedLocation, SetAreaScript, SetMusic, Start/EndCutSceneMode.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor, IE, initializeIEScript, Point, Table } from "../src/index.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}
function rt({ target = null, cutscene } = {}) {
	const modes = [];
	return {
		matching: { getScriptableFromObject: () => target },
		setCutSceneMode: (m) => {
			modes.push(m);
			cutscene?.(m);
		},
		_modes: modes,
	};
}
const act = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [null, null, null],
	flags: 0,
	...o,
});

test("setfaction/setteam/sethp set the stat on self when no object", () => {
	const sender = mkActor();
	handlers.setfaction(sender, act({ int0Parameter: 7 }), rt());
	assert.equal(sender.getBase(IE.IE_FACTION), 7);
	handlers.setteam(sender, act({ int0Parameter: 3 }), rt());
	assert.equal(sender.getBase(IE.IE_TEAM), 3);
	handlers.sethp(sender, act({ int0Parameter: 25 }), rt());
	assert.equal(sender.getBase(IE.IE_HITPOINTS), 25);
});

test("setfaction/setteam/sethp target objects[1] when present", () => {
	const sender = mkActor();
	const target = mkActor();
	const r = rt({ target });
	const a = act({ int0Parameter: 9, objects: [null, { objectName: "tgt" }, null] });
	handlers.setfaction(sender, a, r);
	assert.equal(target.getBase(IE.IE_FACTION), 9);
	assert.equal(sender.getBase(IE.IE_FACTION), 0, "sender untouched");
	handlers.setteam(sender, act({ int0Parameter: 4, objects: [null, {}, null] }), r);
	assert.equal(target.getBase(IE.IE_TEAM), 4);
	// non-actor target is a no-op
	handlers.sethp(
		sender,
		act({ int0Parameter: 5, objects: [null, {}, null] }),
		rt({ target: { Type: 6 } }),
	);
});

test("setsavedlocation: iwd2 zero point saves current pos/facing", () => {
	const sender = mkActor();
	sender.setPos(new Point(11, 22));
	sender.setOrientation(5, false);
	handlers.setsavedlocation(sender, act({ pointParameter: new Point(0, 0) }), rt());
	assert.equal(sender.getBase(IE.IE_SAVEDXPOS), 11);
	assert.equal(sender.getBase(IE.IE_SAVEDYPOS), 22);
	assert.equal(sender.getBase(IE.IE_SAVEDFACE), 5);
});

test("setsavedlocation: pst non-zero point saves the given point + int0 facing", () => {
	const sender = mkActor();
	sender.setPos(new Point(1, 2));
	handlers.setsavedlocation(
		sender,
		act({ pointParameter: new Point(30, 40), int0Parameter: 8 }),
		rt(),
	);
	assert.equal(sender.getBase(IE.IE_SAVEDXPOS), 30);
	assert.equal(sender.getBase(IE.IE_SAVEDYPOS), 40);
	assert.equal(sender.getBase(IE.IE_SAVEDFACE), 8);
	// non-actor sender is a no-op
	handlers.setsavedlocation({ Type: 6 }, act(), rt());
});

test("setareascript calls map.setScript with the resref and the level of its ASCRLEV slot", () => {
	const calls = [];
	const map = { setScript: (name, idx, ai) => calls.push([name, idx, ai]) };
	const sender = mkActor();
	sender.area = map;
	// ASCRLEV.IDS: 0 DEFAULT … 4 OVERRIDE; the area's own script sits in level 7 (ASCRLEV-1)
	for (let slot = 0; slot <= 5; slot++)
		handlers.setareascript(
			sender,
			act({ string0Parameter: `s${slot}`, int0Parameter: slot }),
			rt(),
		);
	assert.deepEqual(calls, [
		["s0", 7, false],
		["s1", 6, false],
		["s2", 5, false],
		["s3", 4, false],
		["s4", 0, false],
	]);
	// no map -> no-op
	handlers.setareascript(mkActor(), act({ string0Parameter: "x" }), rt());
});

test("setmusic writes the song slot, guards int0>=10 and missing map", () => {
	const map = {};
	const sender = mkActor();
	sender.area = map;
	handlers.setmusic(sender, act({ int0Parameter: 3, int1Parameter: 42 }), rt());
	assert.equal(map.SongList[3], 42);
	// int0 >= 10 is ignored
	handlers.setmusic(sender, act({ int0Parameter: 10, int1Parameter: 99 }), rt());
	assert.equal(map.SongList[10], undefined);
	// no map -> no-op (no throw)
	handlers.setmusic(mkActor(), act({ int0Parameter: 1, int1Parameter: 5 }), rt());
});

test("startcutscenemode/endcutscenemode toggle the host seam", () => {
	const r = rt();
	handlers.startcutscenemode(mkActor(), act(), r);
	handlers.endcutscenemode(mkActor(), act(), r);
	assert.deepEqual(r._modes, [true, false]);
});

test("integration: SetFaction executes through ScriptRuntime", () => {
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
		action: "IDS\n120 SetFaction(O:Object*,I:Value*)\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
	});
	const sender = mkActor();
	runtime.executeAction(sender, {
		actionID: 120,
		objects: [null, null, null],
		int0Parameter: 12,
		flags: 0,
	});
	assert.equal(sender.getBase(IE.IE_FACTION), 12, "SetFaction dispatched to the handler");
});
