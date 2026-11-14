// Game selection/reputation/XP tests — port of GemRB core/Game.cpp (round 493).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, IE, JournalSection, SX } from "../src/index.js";

const mkPC = (o = {}) => ({
	stats: { [IE.IE_SEX]: 1, [IE.IE_STATE_ID]: 0, ...o.stats },
	getStat(s) {
		return this.stats[s] ?? 0;
	},
	setBase(s, v) {
		this.stats[s] = v;
	},
	xp: 0,
	addExperience(v) {
		this.xp += v;
	},
	...o,
});

test("OnlyNPCsSelected / AnyPCInCombat (Game.cpp:1515–1534)", () => {
	const g = new Game();
	g.selected = [mkPC({ stats: { [IE.IE_SEX]: 1 } })]; // male PC
	assert.equal(g.onlyNPCsSelected(), false);
	g.selected = [mkPC({ stats: { [IE.IE_SEX]: IE.SEX_BOTH } })]; // NPC
	assert.equal(g.onlyNPCsSelected(), true);
	assert.equal(g.anyPCInCombat(), false);
	g.combatCounter = 5;
	assert.equal(g.anyPCInCombat(), true);
});

test("SetReputation clamps and syncs PCs (Game.cpp:1536–1551)", () => {
	const g = new Game();
	const pc = mkPC();
	g.pcs = [pc];
	g.setReputation(250);
	assert.equal(g.reputation, 200, "clamped to 200");
	assert.equal(pc.getStat(IE.IE_REPUTATION), 200);
	g.setReputation(-5, 10);
	assert.equal(g.reputation, 10, "clamped to min");
});

test("GetXPFromCR moncrate lookup (Game.cpp:1553–1571)", () => {
	const g = new Game();
	assert.equal(g.getXPFromCR(1), 0, "no crtable");
	g.pcs = [mkPC(), mkPC()];
	g.getTotalPartyLevel = () => 10; // avg level 5
	g.crtable = Array.from({ length: 32 }, () => new Array(32).fill(0));
	g.crtable[4][0] = 100; // level 5, cr 1
	assert.equal(g.getXPFromCR(1), 50, "halved");
	assert.equal(g.getXPFromCR(0), 50, "cr clamped to 1");
});

test("ShareXP divide among alive PCs (Game.cpp:1573–1605)", () => {
	const g = new Game();
	const a = mkPC();
	const b = mkPC();
	const dead = mkPC({ stats: { [IE.IE_STATE_ID]: IE.STATE_DEAD } });
	g.pcs = [a, b, dead];
	g.shareXP(100, SX.DIVIDE);
	assert.equal(a.xp, 50, "100 / 2 alive");
	assert.equal(b.xp, 50);
	assert.equal(dead.xp, 0, "dead skipped");
});

test("ShareXP no-divide gives full to each (Game.cpp:1573–1605)", () => {
	const g = new Game();
	const a = mkPC();
	g.pcs = [a];
	g.shareXP(30, 0);
	assert.equal(a.xp, 30);
});

test("GetSelectedPCSingle alive filter (Game.cpp:1503–1513)", () => {
	const g = new Game();
	const pc = mkPC({ InParty: 0 });
	g.pcs = [pc];
	g.selectedSingle = 0;
	assert.equal(g.getSelectedPCSingle(), pc);
	pc.stats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(g.getSelectedPCSingle(true), null, "dead filtered");
	assert.equal(g.getSelectedPCSingle(false), pc, "dead kept when not onlyAlive");
});

// ── party management (round 498) ────────────────────────────────────────────

test("DelPC removes by slot (Game.cpp:1607–1624)", () => {
	const g = new Game();
	const a = mkPC({ InParty: 1 });
	const b = mkPC({ InParty: 2 });
	g.pcs = [a, b];
	const deselected = [];
	g.services = { selectActor: (actor, sel) => deselected.push([actor, sel]) };
	assert.equal(g.delPC(0), 0);
	assert.equal(g.pcs.length, 1);
	assert.equal(g.pcs[0], b);
	assert.deepEqual(deselected[0], [a, false]);
	assert.equal(g.delPC(5), -1, "out of range");
});

test("ReversePCs inverts party order (Game.cpp:1626–1632)", () => {
	const g = new Game();
	g.pcs = [mkPC({ InParty: 1 }), mkPC({ InParty: 2 }), mkPC({ InParty: 3 })];
	g.reversePCs();
	assert.deepEqual(
		g.pcs.map((p) => p.InParty),
		[3, 2, 1],
	);
});

test("SwapPCs swaps party slots (Game.cpp:1634–1652)", () => {
	const g = new Game();
	const a = mkPC({ InParty: 1 });
	const b = mkPC({ InParty: 2 });
	g.pcs = [a, b];
	g.swapPCs(1, 2);
	assert.equal(a.InParty, 2);
	assert.equal(b.InParty, 1);
	g.swapPCs(1, 99); // no-op, 99 not found
	assert.equal(a.InParty, 2);
});

test("SelectPCSingle sets the selection (Game.cpp:1654–1662)", () => {
	const g = new Game();
	const pc = mkPC({ InParty: 1 });
	g.pcs = [pc];
	assert.equal(g.selectPCSingle(1), true);
	assert.equal(g.selectedSingle, 1);
	assert.equal(g.selectPCSingle(99), false, "not found");
});

// ── join/leave party (round 503) ────────────────────────────────────────────

test("JoinParty adds actor and assigns InParty (Game.cpp:1671–1730)", () => {
	const g = new Game();
	const a = mkPC({ InParty: 0 });
	a.setBase = () => {};
	a.setPersistent = () => {};
	const slot = g.joinParty(a, 0);
	assert.equal(slot, 0, "returns prior size");
	assert.equal(g.pcs.length, 1);
	assert.equal(a.InParty, 1);
	// already in party → returns existing slot
	assert.equal(g.joinParty(a, 0), 0);
	assert.equal(g.pcs.length, 1);
});

test("LeaveParty removes and renumbers (Game.cpp:1732–1770)", () => {
	const g = new Game();
	const a = mkPC({ InParty: 1 });
	const b = mkPC({ InParty: 2 });
	const c = mkPC({ InParty: 3 });
	for (const p of [a, b, c]) {
		p.setBase = () => {};
		p.setPersistent = () => {};
	}
	g.pcs = [a, b, c];
	g.services = { selectActor: () => {} };
	assert.equal(g.leaveParty(b), 0);
	assert.equal(g.pcs.length, 2);
	assert.equal(g.npcs.length, 1);
	assert.equal(g.npcs[0], b);
	assert.equal(c.InParty, 2, "renumbered down");
	assert.equal(a.InParty, 1, "lower slot unchanged");
});

// ── rest dream (round 511) ──────────────────────────────────────────────────

test("GetDream area dream + area-type fallback (Game.cpp:1772–1781)", () => {
	const g = new Game();
	g.isDay = () => true;
	const area = { dreams: ["nightdream", "daydream"], AreaType: 0 };
	assert.equal(g.getDream(area), "daydream", "day dream");
	g.isDay = () => false;
	assert.equal(g.getDream(area), "nightdream", "night dream");
	// no area dream → restmovies by area type (FOREST=0x10 → index 2)
	const area2 = { dreams: ["", ""], AreaType: 0x10 };
	g.restmovies = ["m0", "m1", "forestmovie"];
	assert.equal(g.getDream(area2), "forestmovie");
});

// ── journal delegation (round 515) ──────────────────────────────────────────

test("Game journal methods delegate to Journal (Game.cpp:1783–1864)", () => {
	const g = new Game();
	assert.equal(g.getJournalCount(), 0);
	assert.equal(g.addJournalEntry(100, JournalSection.Unsolved, 0), true);
	assert.equal(g.getJournalCount(), 1);
	const entry = g.findJournalEntry(100);
	assert.ok(entry);
	assert.equal(entry.strRef, 100);
	// same section again → false
	assert.equal(g.addJournalEntry(100, JournalSection.Unsolved, 0), false);
	g.deleteJournalEntry(100);
	assert.equal(g.getJournalCount(), 0);
});

// ── global tint (round 520) ─────────────────────────────────────────────────

test("GetGlobalTint dream/night/dusk (Game.cpp:2197–2224)", () => {
	const g = new Game();
	g.getCurrentArea = () => null;
	assert.equal(g.getGlobalTint(), null, "no area");
	// dream area
	g.getCurrentArea = () => ({ AreaFlags: 8, AreaType: 0 });
	assert.ok(g.getGlobalTint(), "dream tint");
	// outdoor day/night at hour 23 → night
	g.getCurrentArea = () => ({ AreaFlags: 0, AreaType: 1 | 2 });
	g.services = { getHour: () => 23 };
	assert.ok(g.getGlobalTint(), "night tint");
	// hour 21 → dusk
	g.services = { getHour: () => 21 };
	assert.ok(g.getGlobalTint(), "dusk tint");
	// hour 12 → no tint
	g.services = { getHour: () => 12 };
	assert.equal(g.getGlobalTint(), null, "daytime no tint");
});

// ── plane locations (round 525) ─────────────────────────────────────────────

test("GetPlaneLocationCount/Entry growth + party limit (Game.cpp:2226–2245)", () => {
	const g = new Game();
	g.pcs = [mkPC({}), mkPC({})]; // party size 2
	assert.equal(g.getPlaneLocationCount(), 0);
	const e0 = g.getPlaneLocationEntry(0);
	assert.ok(e0);
	assert.equal(g.getPlaneLocationCount(), 1);
	const e2 = g.getPlaneLocationEntry(2); // grows to index 2 (<= party size)
	assert.ok(e2);
	assert.equal(g.getPlaneLocationCount(), 3);
	assert.equal(g.getPlaneLocationEntry(5), null, "beyond party size");
});
