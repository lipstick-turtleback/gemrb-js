// r1548 — verify the XP/effects cluster in Actor.js against upstream Actor.cpp:
// AddExperience (:8172–8208, WIS bonus + difficulty % on combat unless suppressed,
// favored penalties, TNO protagonist XP-stat switch, trunc-toward-zero XP math, per-class
// xpCap), AddEffects (:2702–2718, resetStats → setOwner → addAllEffects → spellStates
// rebuild → spellbook clearBonus → refreshEffects).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Actor, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

function xpActor({
	wis = 16,
	difficulty = 10,
	noExtra = false,
	pst = false,
	favored = 0,
	xpCap = [],
	classcount = 11,
	cls = 1,
	baseXP = 0,
} = {}) {
	const a = mkActor(
		{
			getWisdomBonus: (col, w) => (w >= 15 ? 5 : 0),
			xpCap,
			classcount,
			game: { getPC: () => (pst ? a : null) },
			gameData: { getDifficultyMod: (col, diff) => difficulty },
		},
		{ [IE.IE_WIS]: wis, [IE.IE_XP]: baseXP, [IE.IE_CLASS]: cls },
	);
	a.svc = () => ({ gameDifficulty: 2, noExtraDifficultyDmg: noExtra, pstflags: pst });
	a.getFavoredPenalties = () => favored;
	a.getActiveClass = () => cls;
	return a;
}

test("r1548: AddExperience — WIS + difficulty + favored, trunc math, cap (:8172–8208)", () => {
	// WIS16 → +5; combat difficulty +10 (not suppressed); favored -20 → bonus -5
	let a = xpActor({ favored: -20 });
	a.addExperience(100, 1);
	assert.equal(
		a.BaseStats[IE.IE_XP],
		Math.trunc((100 * 95) / 100),
		"trunc((100*(100-5))/100) (:8201)",
	);

	// combat=0 → no difficulty bonus: 5 - 20 = -15
	a = xpActor({ favored: -20, baseXP: 10 });
	a.addExperience(100, 0);
	assert.equal(a.BaseStats[IE.IE_XP], 10 + 85, "no combat → no difficulty mod (:8184–8187)");

	// noExtraDifficultyDmg + adjustment >= 0 → suppressed; adjustment < 0 still applies
	a = xpActor({ favored: 0, noExtra: true, difficulty: 10 });
	a.addExperience(100, 1);
	assert.equal(a.BaseStats[IE.IE_XP], 105, "suppressed: only WIS +5 (:8186)");
	a = xpActor({ favored: 0, noExtra: true, difficulty: -10 });
	a.addExperience(100, 1);
	assert.equal(
		a.BaseStats[IE.IE_XP],
		95,
		"negative adjustment still applies despite suppression (:8186)",
	);

	// negative xp: C++ int division truncates toward zero — exp -7 with +5% bonus is
	// -7.35 → trunc -7 (floor would give -8); stored unsigned in the ieDword stat
	a = xpActor({ wis: 16, favored: 0, difficulty: 0 });
	a.addExperience(-7, 0);
	assert.equal(a.BaseStats[IE.IE_XP], -7 >>> 0, "trunc(-7*105/100) = -7 stored unsigned (:8201)");
	assert.notEqual(a.BaseStats[IE.IE_XP], -8 >>> 0, "floor would have given -8");

	// xpCap per active class
	a = xpActor({ wis: 10, difficulty: 0, xpCap: [50, 0], classcount: 11, baseXP: 40, cls: 1 });
	a.addExperience(100, 0);
	assert.equal(a.BaseStats[IE.IE_XP], 50, "140 > xpCap[0]=50 → capped (:8203–8205)");
	a = xpActor({ wis: 10, difficulty: 0, xpCap: [0, 0], baseXP: 40, cls: 1 });
	a.addExperience(100, 0);
	assert.equal(a.BaseStats[IE.IE_XP], 140, "xpCap 0 → no cap (:8204)");

	// TNO protagonist: class 4 → XP goes to IE_XP_THIEF, not IE_XP
	a = xpActor({ pst: true, cls: 4, wis: 10, difficulty: 0, baseXP: 7 });
	a.addExperience(10, 0);
	assert.equal(
		a.BaseStats[IE.IE_XP_THIEF],
		10,
		"class 4 → xpStat IE_XP_THIEF, base read from it (0) + 10 (:8193–8201)",
	);
	assert.equal(a.BaseStats[IE.IE_XP], 7, "IE_XP untouched");
	// TNO non-protagonist → IE_XP
	a = xpActor({ pst: true, cls: 4, wis: 10, difficulty: 0, baseXP: 7 });
	a.services.game = { getPC: () => null };
	a.addExperience(10, 0);
	assert.equal(a.BaseStats[IE.IE_XP], 17);
});

test("r1548: AddEffects — reset/setOwner/addAllEffects/spellStates/clearBonus/refresh (:2702–2718)", () => {
	const a = mkActor({
		spellbook: {
			cleared: 0,
			clearBonus() {
				this.cleared++;
			},
		},
	});
	a.spellStatesSize = 4;
	a.InternalFlags = 0; // not INITIALIZED → first = true
	const calls = [];
	a.resetStats = (first) => (calls.push(["resetStats", first]), "prev");
	a.refreshEffects = (first, prev) => calls.push(["refreshEffects", first, prev]);
	const fx = {
		owner: null,
		setOwner(o) {
			this.owner = o;
		},
		addAllEffects(target, pos) {
			calls.push(["addAllEffects", target === a, pos]);
		},
	};
	a.Pos = { x: 3, y: 4 };
	a.addEffects(fx);
	assert.deepEqual(
		calls,
		[
			["resetStats", true],
			["addAllEffects", true, a.Pos],
			["refreshEffects", true, "prev"],
		],
		"order: resetStats → setOwner/addAllEffects → refreshEffects (:2704–2717)",
	);
	assert.equal(fx.owner, a, "fx.setOwner(this) (:2706)");
	assert.deepEqual(
		a.spellStates,
		[0, 0, 0, 0],
		"spellStates rebuilt to spellStatesSize zeros (:2709)",
	);
	assert.equal(a.spellbook.cleared, 1, "book->ClearBonus (:2711)");

	// already initialized → first = false
	const b = mkActor({ spellbook: { clearBonus() {} } });
	b.spellStatesSize = 2;
	b.InternalFlags = IF.INITIALIZED;
	const calls2 = [];
	b.resetStats = (first) => (calls2.push(first), null);
	b.refreshEffects = () => {};
	b.addEffects({ setOwner() {}, addAllEffects() {} });
	assert.deepEqual(calls2, [false], "INITIALIZED → first=false (:2703)");
});
