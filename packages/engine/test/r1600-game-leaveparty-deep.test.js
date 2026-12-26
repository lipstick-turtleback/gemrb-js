// SPDX-License-Identifier: GPL-2.0-or-later
// r1600 — Game::LeaveParty deep branches (Game.cpp:335–388). batch60 pinned the
// remove/renumber/EA_NEUTRAL/return-index law; this pins the rest, audited 1:1 this
// round: EF_PORTRAIT + CreateStats + IE_EXPLORE=0 prologue, reselect when the party
// selection empties, SelectPCSingle fallback, HAS_DPLAYER script resets + MULTIJ
// dialog for exportable actors, the SELLABLE_CRITS_NO_CONV critical-item return loop
// (MoveItemCore to PCs[0] until none left), and the trigger_leaves trigger.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { SELECT_NORMAL } from "../src/core/Game.js";
import { EventFlags } from "../src/core/Interface.js";
import { IE_INV_ITEM, ieInventoryType } from "../src/core/Inventory.js";
import { SCR } from "../src/core/Scriptable/Scriptable.js";
import { Actor, Game, IE, Inventory, TRIGGER } from "../src/index.js";

const mkActor = (inParty, name = "") => {
	const a = new Actor({ hasPCStats: true });
	a._persistent = [];
	a.setPersistent = (v) => a._persistent.push(v);
	a._scripts = [];
	a.setScript = (s2, lvl) => a._scripts.push([s2, lvl]);
	a.getScript = (lvl) => a._scripts.filter((x) => x[1] === lvl).at(-1)?.[0] ?? "";
	a.inventory = new Inventory();
	a.inventory.setInventoryType(ieInventoryType.CREATURE);
	a.inventory.setOwner(a);
	a.inventory.setSlotCount(39);
	a.InParty = inParty;
	a.setScriptName?.(name);
	return a;
};

const mkGame = ({ features = [], moveItemCore } = {}) => {
	const events = [];
	const triggers = [];
	const g = new Game({
		setEventFlag: (f) => events.push(["flag", f]),
		moveItemCore: moveItemCore ?? (() => {}),
	});
	g.svc = () => ({ hasFeature: (f) => features.includes(f) });
	g.addTrigger = (t) => triggers.push(t);
	g.services.setEventFlag = (f) => events.push(["flag", f]);
	g._events = events;
	g._triggers = triggers;
	return g;
};

test("r1600 LeaveParty prologue + reselect laws (Game.cpp:337–356)", () => {
	const g = mkGame();
	const a = mkActor(1);
	const b = mkActor(2);
	let created = 0;
	b.createStats = () => created++;
	g.pcs = [a, b];
	g.selected = [b];
	const selectedCalls = [];
	g.selectActor = (actor, sel, flags) => {
		selectedCalls.push([actor, sel, flags]);
		if (sel) g.selected.push(actor);
		else g.selected = g.selected.filter((x) => x !== actor);
		if (flags === 1) g.selected = [actor]; // SELECT_REPLACE
	};
	g.getSelectedPCSingle = () => null;
	g.selectPCSingle = (n) => selectedCalls.push(["pc", n]);
	g.leaveParty(b);
	assert.deepEqual(g._events, [["flag", EventFlags.PORTRAIT]], "EF_PORTRAIT (Interface.h:156 = 4)");
	assert.equal(created, 1, "CreateStats");
	assert.equal(b.getBase(IE.IE_EXPLORE), 0);
	assert.deepEqual(
		selectedCalls.map((c) => (c[0] === "pc" ? c : [c[0] === b ? "b" : "a", c[1], c[2]])),
		[
			["b", false, SELECT_NORMAL], // SelectActor(actor, false, SELECT_NORMAL) — deselect first
			["a", true, SELECT_NORMAL], // selected emptied → reselect PCs[0]
			["pc", 1], // no selected PC single → SelectPCSingle(1)
		],
	);
});

test("r1600 LeaveParty HAS_DPLAYER: script resets + MULTIJ for exportable (Game.cpp:372–378)", () => {
	const g = mkGame({ features: [GFFlags.HAS_DPLAYER] });
	const a = mkActor(1);
	const b = mkActor(2);
	b._scripts.push(
		["OLD", SCR.DEFAULT],
		["OLD", SCR.CLASS],
		["OLD", SCR.RACE],
		["OLD", SCR.GENERAL],
	);
	b.setBase(IE.IE_MC_FLAGS, IE.MC_EXPORTABLE); // MC_EXPORTABLE = 0x800 (ie_stats.js:202)
	const dialogs = [];
	b.setDialog = (d) => dialogs.push(d);
	g.pcs = [a, b];
	g.leaveParty(b);
	assert.equal(b.getScript(SCR.DEFAULT), "", "SCR_DEFAULT cleared");
	assert.equal(b.getScript(SCR.CLASS), "", "SCR_CLASS cleared");
	assert.equal(b.getScript(SCR.RACE), "", "SCR_RACE cleared");
	assert.equal(b.getScript(SCR.GENERAL), "WTASIGHT", "SCR_GENERAL → WTASIGHT");
	assert.deepEqual(dialogs, ["MULTIJ"], "exportable actor gets the MULTIJ dialog");
});

test("r1600 LeaveParty SELLABLE_CRITS_NO_CONV: all critical items move to PCs[0] (Game.cpp:380–386)", () => {
	const moved = [];
	const g = mkGame({
		features: [GFFlags.SELLABLE_CRITS_NO_CONV],
		moveItemCore: (from, to, ref) => moved.push([from, to, ref]),
	});
	const a = mkActor(1);
	const b = mkActor(2);
	// two critical items + one non-critical in the leaver's inventory
	const crit1 = { ItemResRef: "CRIT1", Flags: IE_INV_ITEM.CRITICAL };
	const crit2 = { ItemResRef: "CRIT2", Flags: IE_INV_ITEM.CRITICAL };
	const crits = [crit1, crit2];
	b.inventory.findItem = (ref, flags) =>
		flags & IE_INV_ITEM.CRITICAL ? (crits.length ? 0 : -1) : -1;
	b.inventory.getSlotItem = () => crits[0];
	// MoveItemCore consumes the item: drop it from the critical list
	g.services.moveItemCore = (from, to, ref) => {
		moved.push([from === b ? "b" : "a", to === a ? "a" : "?", ref]);
		crits.shift();
	};
	g.pcs = [a, b];
	g.leaveParty(b, true);
	assert.deepEqual(
		moved,
		[
			["b", "a", "CRIT1"],
			["b", "a", "CRIT2"],
		],
		"both criticals returned to the protagonist",
	);
	// without the feature, nothing moves
	const g2 = mkGame({ features: [], moveItemCore: (f, t, r) => moved.push(["x", "x", r]) });
	const c = mkActor(1);
	const d = mkActor(2);
	d.inventory.findItem = (ref, flags) => (flags & IE_INV_ITEM.CRITICAL ? 0 : -1);
	d.inventory.getSlotItem = () => crit1;
	g2.pcs = [c, d];
	g2.leaveParty(d, true);
	assert.equal(moved.length, 2, "no critical return without SELLABLE_CRITS_NO_CONV");
});

test("r1600 LeaveParty fires trigger_leaves with the leaver's global ID and returns NPC index (Game.cpp:387–388)", () => {
	const g = mkGame();
	const a = mkActor(1);
	const b = mkActor(2);
	b.getGlobalID = () => 99;
	g.pcs = [a, b];
	const ret = g.leaveParty(b);
	assert.equal(ret, 0);
	assert.equal(g._triggers.length, 1);
	assert.equal(g._triggers[0].triggerID, TRIGGER.leaves);
	assert.equal(g._triggers[0].param1, 99);
	// not in party → returns -1, no trigger
	const c = mkActor(0);
	const ret2 = g.leaveParty(c);
	assert.equal(ret2, -1);
	assert.equal(g._triggers.length, 1);
});
