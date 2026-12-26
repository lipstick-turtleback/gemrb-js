// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the party-gold actions (GivePartyGold/DestroyPartyGold/TakePartyGold)
// and Game.addGold. Gold is a shared party pool with per-actor contributions.

import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { Actor, Game, IE, initializeIEScript, Table } from "../src/index.js";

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
function rt(game) {
	return { matching: { game } };
}
const act = (o = {}) => ({ int0Parameter: 0, objects: [null, null, null], flags: 0, ...o });

// --- Game.addGold ---

test("addGold accumulates, clamps at 0, ignores 0", () => {
	const g = new Game({});
	g.addGold(100);
	assert.equal(g.partyGold, 100);
	g.addGold(-30);
	assert.equal(g.partyGold, 70);
	g.addGold(-999);
	assert.equal(g.partyGold, 0, "clamped at 0");
	g.addGold(0);
	assert.equal(g.partyGold, 0, "0 is a no-op");
});

test("addGold shows GotGold/LostGold in the gold colour (Game.cpp:1414–1427)", () => {
	const events = [];
	const displaymsg = {
		displayConstantStringValue: (idx, color, value) => events.push([idx, color, value]),
	};
	const g = new Game({ displaymsg });
	g.addGold(50);
	g.addGold(-20);
	g.addGold(-999); // clamped: only what was there is lost
	assert.deepEqual(events, [
		[HCStrings.GotGold, GUIColors.GOLD, 50],
		[HCStrings.LostGold, GUIColors.GOLD, 20],
		[HCStrings.LostGold, GUIColors.GOLD, 30],
	]);
});

// --- GivePartyGold ---

test("givepartygold: actor contributes min(requested, own gold)", () => {
	const g = new Game({});
	const sender = mkActor({ [IE.IE_GOLD]: 30 });
	handlers.givepartygold(sender, act({ int0Parameter: 50 }), rt(g));
	assert.equal(g.partyGold, 30, "only what the actor has");
	assert.equal(sender.getBase(IE.IE_GOLD), 0, "actor gold spent");
	// requested less than owned
	const s2 = mkActor({ [IE.IE_GOLD]: 100 });
	handlers.givepartygold(s2, act({ int0Parameter: 40 }), rt(g));
	assert.equal(g.partyGold, 70);
	assert.equal(s2.getBase(IE.IE_GOLD), 60);
});

test("givepartygold: non-actor sender gives the full amount", () => {
	const g = new Game({});
	handlers.givepartygold({ Type: 6 }, act({ int0Parameter: 25 }), rt(g));
	assert.equal(g.partyGold, 25);
});

// --- DestroyPartyGold ---

test("destroypartygold removes min(partyGold, requested)", () => {
	const g = new Game({});
	g.addGold(100);
	handlers.destroypartygold(mkActor(), act({ int0Parameter: 30 }), rt(g));
	assert.equal(g.partyGold, 70);
	handlers.destroypartygold(mkActor(), act({ int0Parameter: 999 }), rt(g));
	assert.equal(g.partyGold, 0, "cannot destroy more than the pool");
});

// --- TakePartyGold ---

test("takepartygold: non-party sender receives the taken gold", () => {
	const g = new Game({});
	g.addGold(100);
	const sender = mkActor({ [IE.IE_GOLD]: 5 }); // not InParty
	handlers.takepartygold(sender, act({ int0Parameter: 40 }), rt(g));
	assert.equal(g.partyGold, 60);
	assert.equal(sender.getBase(IE.IE_GOLD), 45, "5 + 40 received");
});

test("takepartygold: party sender does NOT receive the gold", () => {
	const g = new Game({});
	g.addGold(100);
	const sender = mkActor({ [IE.IE_GOLD]: 5 });
	sender.InParty = true;
	handlers.takepartygold(sender, act({ int0Parameter: 40 }), rt(g));
	assert.equal(g.partyGold, 60);
	assert.equal(sender.getBase(IE.IE_GOLD), 5, "party member gets nothing");
});

test("takepartygold caps at the pool size", () => {
	const g = new Game({});
	g.addGold(10);
	const sender = mkActor({ [IE.IE_GOLD]: 0 });
	handlers.takepartygold(sender, act({ int0Parameter: 999 }), rt(g));
	assert.equal(g.partyGold, 0);
	assert.equal(sender.getBase(IE.IE_GOLD), 10, "only the available 10");
});

// --- integration ---

test("integration: GivePartyGold executes through ScriptRuntime", () => {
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
		action: "IDS\n130 GivePartyGold(I:Amount*)\n9 NoAction()",
		object: "IDS\n1 Myself",
		instant: "IDS\n9 NoAction",
	};
	const tables = Object.fromEntries(Object.entries(source).map(([n, t]) => [n, parseIds(t, n)]));
	const game = new Game({});
	const { runtime } = initializeIEScript({
		loadSymbol: (n) => tables[n],
		loadTable: () => new Table(layout),
		game,
	});
	const sender = mkActor({ [IE.IE_GOLD]: 20 });
	runtime.executeAction(sender, {
		actionID: 130,
		objects: [null, null, null],
		int0Parameter: 15,
		flags: 0,
	});
	assert.equal(game.partyGold, 15);
	assert.equal(sender.getBase(IE.IE_GOLD), 5);
});
