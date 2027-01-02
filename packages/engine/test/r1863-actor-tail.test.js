// Actor's last un-pinned prose claims, part 1 (r1863): the seven whose laws are self-contained.
// DisplayStringOrVerbalConstant (Actor.cpp:3623–3631), Gemrb2IWD2Qslot (:9099–9128),
// GetArmorSound (:11765–11798), PlayCritDamageAnimation (:2420–2430), SetMCFlag (:4093–4098),
// DropItem (:5937–5948) and UnlockPalette (:2313–2318).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { setDisplayMessage } from "../src/core/Interface.js";
import { Actor, CFGCache } from "../src/core/Scriptable/Actor.js";

// ── DisplayStringOrVerbalConstant (:3613) ───────────────────────────────────

test("DisplayStringOrVerbalConstant: a real strref prints, an empty one falls back to the voice (:3615–3620)", (t) => {
	const calls = [];
	const ctx = {
		services: {
			displayStringCore: (...a) => calls.push(["display", ...a]),
		},
		verbalConstant: (...a) => calls.push(["verbal", ...a]),
	};
	// DisplayMessage::GetStringReference (Actor.cpp:3625) is core's DisplayMessage, not a
	// service the actor carries; the one this test used to inject was never set (CHU-98).
	setDisplayMessage({ getStringReference: (s) => (s === "A" ? 42 : -1) });
	t.after(() => setDisplayMessage(null));
	callDisplay(ctx, "A");
	assert.deepEqual(
		calls,
		[["display", ctx, 42, DSF.CONSOLE | DSF.CIRCLE]],
		"DSF_CONSOLE | DSF_CIRCLE (:3617)",
	);

	calls.length = 0;
	callDisplay(ctx, "B");
	assert.deepEqual(calls, [["verbal", 5, 1]], "no strref → VerbalConstant(vcStat, vcCount)");
});

/** Thin call-through so each assertion reads as one line. */
function callDisplay(ctx, str) {
	return Actor.prototype.displayStringOrVerbalConstant.call(ctx, str, 5);
}

test("DisplayStringOrVerbalConstant: the vcCount argument is forwarded, not defaulted", () => {
	const calls = [];
	const ctx = {
		services: { displayStringCore: () => assert.fail("printed") },
		verbalConstant: (...a) => calls.push(a),
	};
	Actor.prototype.displayStringOrVerbalConstant.call(ctx, "X", 9, 3);
	assert.deepEqual(calls, [[9, 3]]);
});

// ── Gemrb2IWD2Qslot (:9099) ─────────────────────────────────────────────────

const qslot = (actslot, slotindex) => Actor.prototype.gemrb2IWD2Qslot.call({}, actslot, slotindex);

test("Gemrb2IWD2Qslot: translation is off for the first three slots and for a raw CFG (:9108)", () => {
	const saved = CFGCache.qSlotTranslation;
	try {
		CFGCache.qSlotTranslation = true;
		assert.equal(qslot(3, 2), 3, "slotindex > 2 gates the whole translation");
		CFGCache.qSlotTranslation = false;
		assert.equal(qslot(3, 5), 3, "no translation → the actslot passes through");
	} finally {
		CFGCache.qSlotTranslation = saved;
	}
});

test("Gemrb2IWD2Qslot: the five IWD2 blocks renumber by 10s (:9110–9126)", () => {
	const saved = CFGCache.qSlotTranslation;
	try {
		CFGCache.qSlotTranslation = true;
		assert.equal(qslot(100, 3), 100, "ACT_NONE is left alone");
		assert.equal(qslot(83, 3), 113, ">= ACT_IWDQSONG (80) → 110 + n%10");
		assert.equal(qslot(72, 3), 92, ">= ACT_IWDQSPEC (70) → 90 + n%10");
		assert.equal(qslot(61, 3), 81, ">= ACT_IWDQITEM (60) → 80 + n%10");
		assert.equal(qslot(54, 3), 74, ">= ACT_IWDQSPELL (50) → 70 + n%10");
		assert.equal(qslot(45, 3), 55, ">= ACT_BARD (40) → 50 + n%10");
	} finally {
		CFGCache.qSlotTranslation = saved;
	}
});

test("Gemrb2IWD2Qslot: below 32 the gemrb2iwd table maps, and 32+ logs the upstream error (:9120–9127)", () => {
	const saved = CFGCache.qSlotTranslation;
	try {
		CFGCache.qSlotTranslation = true;
		// the static table (:9101–9106): 0→11, 3→71, 9→80, 20→2, 26→119
		assert.equal(qslot(0, 3), 11);
		assert.equal(qslot(3, 3), 71);
		assert.equal(qslot(9, 3), 80);
		assert.equal(qslot(20, 3), 2);
		assert.equal(qslot(26, 3), 119);
		// 32 is "here be dragons": the value is returned unchanged (the C++ only logs)
		assert.equal(qslot(32, 3), 32);
	} finally {
		CFGCache.qSlotTranslation = saved;
	}
});

// ── GetArmorSound (:11765) ──────────────────────────────────────────────────

const armorCtx = (code, opts = {}) => ({
	BaseStats: [],
	IWDSound: Boolean(opts.iwd),
	getArmorCode: () => code,
	...opts.ctx,
});

test("GetArmorSound: a mage animation or armor code 1 is silent (:11768–11771)", () => {
	const mage = armorCtx("2");
	mage.BaseStats[IE.IE_ANIMATION_ID] = 0x0200; // (id & 0xF00) == 0x200
	assert.equal(Actor.prototype.getArmorSound.call(mage), "");
	assert.equal(Actor.prototype.getArmorSound.call(armorCtx("1")), "");
});

test("GetArmorSound: BG is ARM_0<code><letter>, with an emulated empty suffix at the last draw (:11793–11796)", () => {
	// `RAND(0, maxChar)` is inclusive, so idx == maxChar is legal and means "no letter" —
	// find seeds that draw each case instead of asserting a distribution.
	seedInstance(1);
	let plain = false;
	let empty = false;
	for (let seed = 1; seed <= 2000 && !(plain && empty); seed++) {
		seedInstance(seed);
		const idx = RAND(0, 6); // the draw GetArmorSound will make for armor code 2
		seedInstance(seed);
		const sound = Actor.prototype.getArmorSound.call(armorCtx("2"));
		if (idx < 6) {
			assert.match(sound, /^ARM_02[a-f]$/, `seed ${seed} (idx ${idx})`);
			plain = true;
		} else {
			assert.equal(sound, "ARM_02", `seed ${seed}: idx == maxChar drops the letter`);
			empty = true;
		}
	}
	assert.ok(plain && empty, "both arms of the suffix rule are reachable");
});

test("GetArmorSound: IWDSound uses a_lthr/a_chain/a_plate with 1-8 (:11779–11790)", () => {
	seedInstance(7);
	assert.match(Actor.prototype.getArmorSound.call(armorCtx("2", { iwd: true })), /^A_LTHR[1-6]$/);
	assert.match(Actor.prototype.getArmorSound.call(armorCtx("3", { iwd: true })), /^A_CHAIN[1-6]$/);
	assert.match(Actor.prototype.getArmorSound.call(armorCtx("4", { iwd: true })), /^A_PLATE[1-8]$/);
	// armor code 4 widens maxChar to 8 for the BG branch too
	for (let i = 0; i < 40; i++) {
		assert.match(Actor.prototype.getArmorSound.call(armorCtx("4")), /^ARM_04([a-h])?$/);
	}
});

test("PLATESTEP-1: a game without ARM_04G and ARM_04H has no silent steps in plate", () => {
	const drawn = (shipped) => {
		const exists = (ref) => /^ARM_04[A-F]?$/i.test(ref) || shipped;
		const actor = { ...armorCtx("4"), services: { gameData: { exists } } };
		const sounds = new Set();
		for (let seed = 1; seed <= 400; seed++) {
			seedInstance(seed);
			sounds.add(Actor.prototype.getArmorSound.call(actor));
		}
		return [...sounds].sort().join(" ");
	};
	const six = "ARM_04 ARM_04a ARM_04b ARM_04c ARM_04d ARM_04e ARM_04f";
	assert.equal(drawn(false), six);
	assert.equal(drawn(true), `${six} ARM_04g ARM_04h`);
	assert.equal(
		Actor.prototype.getArmorSound.call(armorCtx("S")),
		"",
		"armor that looks like nothing",
	);
});

// ── PlayCritDamageAnimation (:2420) ─────────────────────────────────────────

test("PlayCritDamageAnimation: the crits table row feeds AddAnimation(qf(row,0), -1, 45, ONCE|BLEND) (:2424–2429)", () => {
	const added = [];
	const table = {
		findTableValue: (col, type) => (col === 1 && type === 3 ? 2 : -1),
		queryField: (row, col) => `CELL_${row}_${col}`,
	};
	const ctx = {
		services: { gameData: { loadTable: () => table } },
		addAnimation: (...a) => added.push(a),
	};
	Actor.prototype.playCritDamageAnimation.call(ctx, 3);
	assert.deepEqual(added, [["CELL_2_0", -1, 45, 1 | 2]], "AA_PLAYONCE | AA_BLEND");

	added.length = 0;
	Actor.prototype.playCritDamageAnimation.call(ctx, 9); // npos
	assert.deepEqual(added, [], "no row → no animation");
	Actor.prototype.playCritDamageAnimation.call(
		{ services: { gameData: { loadTable: () => null } } },
		3,
	);
});

// ── SetMCFlag (:4093) ───────────────────────────────────────────────────────

test("SetMCFlag: SetBits on IE_MC_FLAGS then SetBase (:4095–4097)", () => {
	const wrote = [];
	const ctx = {
		BaseStats: [],
		setBase: (s, v) => {
			wrote.push([s, v]);
			ctx.BaseStats[s] = v; // SetBase really writes, so the second call sees the first result
		},
	};
	ctx.BaseStats[IE.IE_MC_FLAGS] = 0b0100;
	Actor.prototype.setMCFlag.call(ctx, 0b0001, BitOp.OR);
	assert.deepEqual(wrote, [[IE.IE_MC_FLAGS, 0b0101]]);
	wrote.length = 0;
	Actor.prototype.setMCFlag.call(ctx, 0b0100, BitOp.NAND);
	assert.deepEqual(wrote, [[IE.IE_MC_FLAGS, 0b0001]], "NAND clears");
});

// ── DropItem (:5937) ────────────────────────────────────────────────────────

test("DropItem: a successful drop re-inits the quick slots, a failed one does not (:5939–5947)", () => {
	const order = [];
	const ctx = {
		Pos: "POS",
		area: "AREA",
		inventory: { dropItemAtLocation: (...a) => (order.push(["drop", ...a]), ctx.dropOk) },
		reinitQuickSlots: () => order.push(["reinit"]),
	};
	ctx.dropOk = true;
	Actor.prototype.dropItem.call(ctx, "SW1H01", 4);
	assert.deepEqual(order, [["drop", "SW1H01", 4, "AREA", "POS"], ["reinit"]]);
	order.length = 0;
	ctx.dropOk = false;
	Actor.prototype.dropItem.call(ctx, 3, 0);
	assert.deepEqual(order, [["drop", 3, 0, "AREA", "POS"]], "a refused drop leaves the slots alone");
});

// ── UnlockPalette (:2313) ───────────────────────────────────────────────────

test("UnlockPalette: unlocks and re-applies the seven colour stats (:2315–2317)", () => {
	const seen = [];
	const anims = {
		paletteLocked: true,
		setColors: (c) => seen.push(c),
	};
	const ctx = {
		Modified: [],
		getAnims: () => anims,
	};
	for (let i = 0; i < 7; i++) ctx.Modified[IE.IE_COLORS + i] = 10 + i;
	Actor.prototype.unlockPalette.call(ctx);
	assert.equal(anims.paletteLocked, false);
	assert.deepEqual(seen, [[10, 11, 12, 13, 14, 15, 16]], "&Modified[IE_COLORS], seven entries");

	const noAnims = { getAnims: () => null, Modified: [] };
	assert.equal(Actor.prototype.unlockPalette.call(noAnims), undefined);
});
