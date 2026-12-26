// Actor's last two un-pinned prose claims (r1866): CreateDerivedStats (Actor.cpp:10586–10647) and
// ReinitQuickSlots (:5993–6099). Both were "verified r1332" doc-blocks that no test named.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor, SAVING_THROWS } from "../src/core/Scriptable/Actor.js";

// ── CreateDerivedStats (:10586) ─────────────────────────────────────────────

/**
 * The dispatcher and the HoF block. `createDerivedStatsBG/IWD2` are stubs here — their own arms are
 * pinned elsewhere (derived-stats.test.js) — so what is under test is the ORDER and the HoF law.
 */
const statsCtx = (over = {}) => {
	const order = [];
	const ctx = {
		order,
		InParty: Boolean(over.inParty),
		third: Boolean(over.third),
		BaseStats: [],
		ToHit: { bonuses: [], HandleFxBonus: (v, l) => ctx.ToHit.bonuses.push([v, l]) },
		services: { game: { hofMode: Boolean(over.hof) } },
		getClassLevel: (i) => over.levels?.[i] ?? 0,
		resetMC: () => order.push("resetMC"),
		createDerivedStatsBG: () => order.push("BG"),
		createDerivedStatsIWD2: () => order.push("IWD2"),
	};
	ctx.BaseStats[IE.IE_EA] = over.ea ?? 2;
	ctx.BaseStats[IE.IE_MAXHITPOINTS] = over.maxhp ?? 10;
	ctx.BaseStats[IE.IE_HITPOINTS] = over.hp ?? 10;
	ctx.BaseStats[IE.IE_MC_FLAGS] = over.mcFlags ?? 0;
	ctx.BaseStats[IE.IE_NUMBEROFATTACKS] = 1;
	ctx.BaseStats[IE.IE_XPVALUE] = over.xp ?? 0;
	ctx.BaseStats[IE.IE_GOLD] = over.gold ?? 0;
	ctx.BaseStats[IE.IE_LEVEL] = over.level ?? 0;
	ctx.BaseStats[IE.IE_LEVEL2] = 0;
	ctx.BaseStats[IE.IE_LEVEL3] = 0;
	for (const s of SAVING_THROWS) ctx.BaseStats[s] = 10;
	// IE_CR and IE_XPVALUE share stat id 43 (Actor.h), so the attributes are only preset for the
	// 3rd-edition test, where the xp block never runs.
	if (over.third) {
		for (const s of [IE.IE_CR, IE.IE_STR, IE.IE_DEX, IE.IE_CON, IE.IE_INT, IE.IE_WIS, IE.IE_CHR]) {
			ctx.BaseStats[s] = 9;
		}
	}
	ctx.BaseStats[IE.IE_SPECFLAGS] = 0;
	return ctx;
};

test("CreateDerivedStats: ResetMC, then the 3rd-edition or BG derivation (:10588–10593)", () => {
	const bg = statsCtx();
	Actor.prototype.createDerivedStats.call(bg);
	assert.deepEqual(bg.order, ["resetMC", "BG"]);
	const iwd2 = statsCtx({ third: true });
	Actor.prototype.createDerivedStats.call(iwd2);
	assert.deepEqual(iwd2.order, ["resetMC", "IWD2"]);
});

test("CreateDerivedStats: the HoF upgrade needs !InParty, HoFMode and no upgrade flag (:10596)", () => {
	const noHof = statsCtx({ hof: false, ea: 5 });
	Actor.prototype.createDerivedStats.call(noHof);
	assert.equal(noHof.BaseStats[IE.IE_MAXHITPOINTS], 10, "no HoF mode → untouched");
	const party = statsCtx({ hof: true, inParty: true, ea: 5 });
	Actor.prototype.createDerivedStats.call(party);
	assert.equal(party.BaseStats[IE.IE_MAXHITPOINTS], 10, "party members never get the boost");
	for (const flag of [IE.MC_HOF_UPGRADED, IE.MC_NO_NIGHTMARE_MODS]) {
		const done = statsCtx({ hof: true, ea: 5, mcFlags: flag });
		Actor.prototype.createDerivedStats.call(done);
		assert.equal(done.BaseStats[IE.IE_MAXHITPOINTS], 10, `flag ${flag.toString(16)} blocks it`);
	}
});

test("CreateDerivedStats: summons get 2*hp+20, everyone else 3*hp+80, and the flag is set (:10601–10608)", () => {
	const summon = statsCtx({ hof: true, ea: IE.EA_CONTROLLABLE });
	Actor.prototype.createDerivedStats.call(summon);
	assert.equal(summon.BaseStats[IE.IE_MAXHITPOINTS], 40, "2*10 + 20");
	assert.equal(summon.BaseStats[IE.IE_HITPOINTS], 40);
	assert.ok(summon.BaseStats[IE.IE_MC_FLAGS] & IE.MC_HOF_UPGRADED, "MC_HOF_UPGRADED is written");

	const other = statsCtx({ hof: true, ea: IE.EA_CONTROLLABLE + 1 });
	Actor.prototype.createDerivedStats.call(other);
	assert.equal(other.BaseStats[IE.IE_MAXHITPOINTS], 110, "3*10 + 80");
});

test("CreateDerivedStats: the BG HoF block is APR +1, to-hit, xp/gold/levels and saves (:10615–10635)", () => {
	const ctx = statsCtx({ hof: true, ea: 5, xp: 100, gold: 50, level: 3 });
	Actor.prototype.createDerivedStats.call(ctx);
	assert.equal(ctx.BaseStats[IE.IE_NUMBEROFATTACKS], 3, "+= 2 (half attacks per round)");
	assert.deepEqual(ctx.ToHit.bonuses, [[5, true]], "ToHit.HandleFxBonus(5, true)");
	assert.equal(ctx.BaseStats[IE.IE_XPVALUE], 2 * 100 + 1000);
	assert.equal(ctx.BaseStats[IE.IE_GOLD], 125, "+= 75");
	assert.equal(ctx.BaseStats[IE.IE_LEVEL], 15, "+= 12");
	for (const s of SAVING_THROWS) assert.equal(ctx.BaseStats[s], 9, "every save improves by 1");
});

test("CreateDerivedStats: a zero xp/gold/level is left alone (:10621–10631)", () => {
	const ctx = statsCtx({ hof: true, ea: 5 });
	Actor.prototype.createDerivedStats.call(ctx);
	assert.equal(ctx.BaseStats[IE.IE_XPVALUE], 0);
	assert.equal(ctx.BaseStats[IE.IE_GOLD], 0);
	assert.equal(ctx.BaseStats[IE.IE_LEVEL], 0);
	assert.equal(ctx.BaseStats[IE.IE_LEVEL2], 0);
});

test("CreateDerivedStats: the IWD2 HoF block is +10 stats, +12 per class level, SPECF_DRIVEN (:10610–10614)", () => {
	const ctx = statsCtx({ hof: true, ea: 5, third: true, levels: [2, 0, 1] });
	for (let i = 0; i < 19; i++) ctx.BaseStats[i * 1000] = 0; // room for the level stats
	Actor.prototype.createDerivedStats.call(ctx);
	for (const s of [IE.IE_CR, IE.IE_STR, IE.IE_DEX, IE.IE_CON, IE.IE_INT, IE.IE_WIS, IE.IE_CHR]) {
		assert.equal(ctx.BaseStats[s], 19, "+= 10 each");
	}
	assert.ok(ctx.BaseStats[IE.IE_SPECFLAGS] & IE.SPECF_DRIVEN);
	assert.equal(ctx.ToHit.bonuses.length, 0, "the BG to-hit bonus does not apply in IWD2");
	assert.equal(ctx.BaseStats[IE.IE_NUMBEROFATTACKS], 1, "nor the APR bonus");
});

// ── ReinitQuickSlots (:5993) ────────────────────────────────────────────────

/**
 * A PC with the given translated buttons. `pairs` is `[qslotIndex, translatedWhich]`; the array is
 * padded to five entries with ACT_WEAPON3/4 (18, 19) at 3 and 4 so the "disable the extra weapon
 * buttons" tail (:6101–6107) stays quiet unless a test means to exercise it.
 */
const qsCtx = (over = {}) => {
	const setups = [];
	const weaponChecks = [];
	const QUICKSLOT = 30;
	const tail = over.tail ?? [18, 19]; // ACT_WEAPON3/4 already in place quietens :6101–6107
	const qslots = [0, 0, 0, tail[0], tail[1]];
	const translate = [0, 0, 0, 0, 0];
	for (const [i, which] of over.pairs ?? []) {
		qslots[i] = which;
		translate[i] = which;
	}
	const ctx = {
		setups,
		weaponChecks,
		PCStats: {
			QSlots: qslots,
			getSlotAndIndex: (which) => over.stored?.[which] ?? { slot: 0, headerindex: 0xffff },
		},
		weapSlotCount: over.weapSlotCount ?? 2,
		inventory: {
			constructor: { getQuickSlot: () => QUICKSLOT },
			isSlotEmpty: (slot) => over.empty?.(slot) ?? true,
		},
		iWD2GemrbQslot: (i) => translate[i],
		checkWeaponQuickSlot: (i) => weaponChecks.push(i),
		setupQuickSlot: (...a) => setups.push(a),
	};
	return ctx;
};

test("ReinitQuickSlots: no PCStats is a no-op (:5995)", () => {
	const ctx = qsCtx();
	ctx.PCStats = null;
	assert.equal(Actor.prototype.reinitQuickSlots.call(ctx), undefined);
	assert.deepEqual(ctx.setups, []);
	assert.deepEqual(ctx.weaponChecks, [], "not even the always-present weapon checks");
});

test("ReinitQuickSlots: an empty inventory slot resets the button to 0xffff/0xffff (:6087)", () => {
	// qslots[0] translates to ACT_QSLOT1 (9) → inventory slot 30, which is empty
	const ctx = qsCtx({ pairs: [[0, 9]], empty: () => true });
	Actor.prototype.reinitQuickSlots.call(ctx);
	assert.deepEqual(ctx.setups, [[9, 0xffff, 0xffff]]);
});

test("ReinitQuickSlots: a filled slot with a stale header rewrites slot 0 (:6090–6093)", () => {
	const ctx = qsCtx({
		pairs: [[0, 9]],
		empty: () => false,
		stored: { 9: { slot: 0, headerindex: 0xffff } },
	});
	Actor.prototype.reinitQuickSlots.call(ctx);
	assert.deepEqual(ctx.setups, [[9, 30, 0]], "setupQuickSlot(which, inventory slot, 0)");

	// already correct → no rewrite
	const ok = qsCtx({
		pairs: [[0, 9]],
		empty: () => false,
		stored: { 9: { slot: 30, headerindex: 0 } },
	});
	Actor.prototype.reinitQuickSlots.call(ok);
	assert.deepEqual(ok.setups, []);
});

test("ReinitQuickSlots: the QSLOT1-5 buttons map to GetQuickSlot()+0..4, in reverse iteration order (:6011–6033)", () => {
	const ctx = qsCtx({
		pairs: [
			[0, 9],
			[1, 11],
			[2, 12],
		],
		empty: () => true,
	});
	Actor.prototype.reinitQuickSlots.call(ctx);
	assert.deepEqual(
		ctx.setups.map((s) => s[0]),
		[12, 11, 9],
		"while (i--) walks the array backwards",
	);
	// with a filled inventory the *slot* argument shows the GetQuickSlot()+n mapping
	const filled = qsCtx({
		pairs: [
			[0, 9],
			[1, 11],
			[2, 12],
		],
		empty: () => false,
	});
	Actor.prototype.reinitQuickSlots.call(filled);
	assert.deepEqual(
		filled.setups,
		[
			[12, 32, 0],
			[11, 31, 0],
			[9, 30, 0],
		],
		"ACT_QSLOT3/2/1 → GetQuickSlot()+2/+1/+0, walked backwards",
	);
	// ACT_QSLOT4 (10) and ACT_QSLOT5 (31) take the last two inventory slots
	const tail = qsCtx({
		pairs: [
			[0, 10],
			[1, 31],
		],
		empty: () => true,
	});
	Actor.prototype.reinitQuickSlots.call(tail);
	assert.deepEqual(tail.setups, [
		[31, 0xffff, 0xffff],
		[10, 0xffff, 0xffff],
	]);
});

test("ReinitQuickSlots: ACT_WEAPON1-3 call the weapon check and skip the slot reset (:6005–6009)", () => {
	const ctx = qsCtx({
		pairs: [
			[0, 16],
			[1, 17],
			[2, 19],
		],
		empty: () => true,
	});
	Actor.prototype.reinitQuickSlots.call(ctx);
	assert.deepEqual(
		ctx.weaponChecks.slice(0, 3),
		[3, 1, 0],
		"which-16, in reverse order (19, 17, 16)",
	);
	assert.deepEqual(ctx.setups, [], "slot = 0 makes the loop body skip");
});

test("ReinitQuickSlots: slots 0 and 1 are always checked, and weapSlotCount extends the walk (:6096–6099)", () => {
	const two = qsCtx({ weapSlotCount: 2 });
	Actor.prototype.reinitQuickSlots.call(two);
	assert.deepEqual(two.weaponChecks, [0, 1], "always present");
	const four = qsCtx({ weapSlotCount: 4 });
	Actor.prototype.reinitQuickSlots.call(four);
	assert.deepEqual(four.weaponChecks, [0, 1, 2, 3]);
});

test("ReinitQuickSlots: with two weapon slots, ACT_WEAPON3/4 are disabled when they are not in QSlots (:6101–6107)", () => {
	const mismatch = qsCtx({ tail: [0, 0], weapSlotCount: 2 }); // qslots[3]/[4] are 0 → not 18/19
	Actor.prototype.reinitQuickSlots.call(mismatch);
	assert.deepEqual(mismatch.setups, [
		[18, 0xffff, 0xffff],
		[19, 0xffff, 0xffff],
	]);

	const matching = qsCtx({ weapSlotCount: 2 }); // the fixture's 18/19 tail
	Actor.prototype.reinitQuickSlots.call(matching);
	assert.deepEqual(matching.setups, [], "already disabled → nothing to rewrite");
});
