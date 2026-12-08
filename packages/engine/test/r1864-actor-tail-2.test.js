// Actor's last un-pinned prose claims, part 2 (r1864): AddAnimation (Actor.cpp:2320–2337),
// GetActionButtonRow (:9088–9097) and GetItemSlotInfo (:5955–5991). The last one carried a real
// divergence — the port never released the cached Item that upstream frees on both exit paths.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor } from "../src/core/Scriptable/Actor.js";

// ── AddAnimation (:2320) ────────────────────────────────────────────────────

const animCtx = (sca = {}) => {
	const calls = [];
	const ctx = {
		calls,
		services: { gameData: { getScriptedAnimation: () => (sca ? { ...sca, calls } : null) } },
		addVVCell: (c) => calls.push(["addVVCell", c]),
	};
	return ctx;
};

test("AddAnimation: AA_PLAYONCE/AA_BLEND set, gradient 4, then the cell is added (:2326–2336)", () => {
	const ctx = animCtx({
		playOnce: () => ctx.calls.push(["playOnce"]),
		setBlend: () => ctx.calls.push(["setBlend"]),
		setPalette: (...a) => ctx.calls.push(["setPalette", ...a]),
	});
	Actor.prototype.addAnimation.call(ctx, "SPWI304", 7, 45, 1 | 2);
	const named = ctx.calls.map((c) => c[0]);
	assert.deepEqual(named.slice(0, 4), ["playOnce", "setBlend", "setPalette", "addVVCell"]);
	assert.deepEqual(ctx.calls[2], ["setPalette", 7, 4], "SetPalette(gradient, 4) (:2333)");
});

test("AddAnimation: flags are independent, and gradient -1 skips the palette (:2332)", () => {
	const ctx = animCtx({
		playOnce: () => ctx.calls.push(["playOnce"]),
		setBlend: () => ctx.calls.push(["setBlend"]),
		setPalette: () => ctx.calls.push(["setPalette"]),
	});
	Actor.prototype.addAnimation.call(ctx, "X", -1, 22, 1);
	assert.deepEqual(
		ctx.calls.map((c) => c[0]),
		["playOnce", "addVVCell"],
		"only AA_PLAYONCE, no blend and no palette at gradient -1",
	);
	ctx.calls.length = 0;
	Actor.prototype.addAnimation.call(ctx, "X", -1, 22, 2);
	assert.deepEqual(
		ctx.calls.map((c) => c[0]),
		["setBlend", "addVVCell"],
	);
});

test("AddAnimation: an unknown resource is a no-op (:2324)", () => {
	const ctx = animCtx(null);
	assert.equal(Actor.prototype.addAnimation.call(ctx, "MISSING", 0, 0, 3), undefined);
	assert.deepEqual(ctx.calls, []);
});

test("AddAnimation: ZOffset takes the height argument (:2327)", () => {
	let cell;
	const sca = {};
	Actor.prototype.addAnimation.call(
		{ services: { gameData: { getScriptedAnimation: () => sca } }, addVVCell: (c) => (cell = c) },
		"X",
		-1,
		45,
		0,
	);
	assert.equal(cell, sca);
	assert.equal(sca.ZOffset, 45);
});

// ── GetActionButtonRow (:9088) ──────────────────────────────────────────────

test("GetActionButtonRow: creates the stats, inits the buttons and fills every GUIBT slot (:9091–9095)", () => {
	const calls = [];
	const ctx = {
		createStats: () => calls.push(["createStats"]),
		getActiveClass: () => "FIGHTER",
		initButtons: (...a) => calls.push(["initButtons", ...a]),
		iWD2GemrbQslot: (i) => {
			calls.push(["qslot", i]);
			return 100 + i;
		},
	};
	const ar = [];
	const out = Actor.prototype.getActionButtonRow.call(ctx, ar);
	assert.equal(out, ar, "the caller's array is filled and returned");
	assert.deepEqual(calls[0], ["createStats"]);
	assert.deepEqual(
		calls[1],
		["initButtons", "FIGHTER", false],
		"InitButtons(GetActiveClass(), false)",
	);
	const slots = calls.filter((c) => c[0] === "qslot");
	assert.equal(slots.length, ar.length, "one translation per slot");
	assert.deepEqual(ar.slice(0, 3), [100, 101, 102], "each entry is IWD2GemrbQslot(i)");
});

// ── GetItemSlotInfo (:5955) ─────────────────────────────────────────────────

/**
 * A `this` for GetItemSlotInfo: `slot` is what the inventory holds, `itm` what the cache returns.
 * `freed` records every FreeItem — upstream releases the Item on both exits (:5981, :5987).
 */
const slotCtx = (over = {}) => {
	const freed = [];
	const ctx = {
		freed,
		copied: null,
		copyITMExtHeader(h) {
			ctx.copied = h;
		},
		PCStats: { getSlotAndIndex: () => ({ slot: 3, headerindex: 0 }) },
		// `in`, not `??`: a test that passes null means "null", not "use the default"
		inventory: {
			getSlotItem: () => ("slot" in over ? over.slot : { ItemResRef: "SW1H01", Usages: [7, 8] }),
		},
		services: {
			gameData: {
				getItem: () => ("itm" in over ? over.itm : { getExtHeader: (h) => ({ header: h }) }),
				freeItem: (...a) => freed.push(a),
			},
		},
	};
	return ctx;
};

test("GetItemSlotInfo: a non-PC and an invalid header index both answer nothing (:5961–5966)", () => {
	const noPc = slotCtx();
	noPc.PCStats = null;
	assert.equal(Actor.prototype.getItemSlotInfo.call(noPc, {}, 0, -1), undefined);
	assert.deepEqual(noPc.freed, []);
	const badIndex = slotCtx();
	badIndex.PCStats = { getSlotAndIndex: () => ({ slot: 3, headerindex: 0xffff }) };
	assert.equal(Actor.prototype.getItemSlotInfo.call(badIndex, {}, 0, -1), undefined);
	assert.deepEqual(badIndex.freed, [], "nothing was fetched, so nothing is released");
});

test("GetItemSlotInfo: an empty slot or a missing item answers nothing (:5968–5974)", () => {
	const empty = slotCtx({ slot: null });
	assert.equal(Actor.prototype.getItemSlotInfo.call(empty, {}, 0, 0), undefined);
	const missing = slotCtx({ itm: null });
	assert.equal(Actor.prototype.getItemSlotInfo.call(missing, {}, 0, 0), undefined);
	assert.deepEqual(missing.freed, [], "a failed GetItem has nothing to release");
});

test("GetItemSlotInfo: the filled header carries resref/slot/header/charges (:5982–5986)", () => {
	const ctx = slotCtx();
	const out = {
		copyITMExtHeader(h) {
			out.copied = h;
		},
	};
	Actor.prototype.getItemSlotInfo.call(ctx, out, 5, 1);
	assert.equal(out.itemName, "SW1H01");
	assert.equal(out.slot, 5, "an explicit header passes `which` straight through (:5967)");
	assert.equal(out.headerindex, 1);
	assert.equal(out.Charges, 8, "slot.Usages[headerindex]");
	assert.deepEqual(out.copied, { header: 1 }, "CopyITMExtHeader");
});

test("GetItemSlotInfo: charges fall back to 0 when the header outruns Usages (:5984)", () => {
	const ctx = slotCtx({ slot: { ItemResRef: "SW1H01", Usages: [1] } });
	const out = {};
	Actor.prototype.getItemSlotInfo.call(ctx, out, 5, 3);
	assert.equal(out.Charges, 0);
});

test("GetItemSlotInfo: the cached Item is released on BOTH exits (:5981, :5987) — fixed r1864", () => {
	// The success path.
	const ok = slotCtx();
	Actor.prototype.getItemSlotInfo.call(ok, {}, 5, 0);
	assert.equal(ok.freed.length, 1, "upstream frees after filling the header");
	assert.deepEqual(ok.freed[0].slice(1), ["SW1H01", false]);

	// The "no such extended header" path.
	const noHeader = slotCtx({ itm: { getExtHeader: () => null } });
	const out = {};
	Actor.prototype.getItemSlotInfo.call(noHeader, out, 5, 0);
	assert.equal(noHeader.freed.length, 1, "and on the early return, which the port used to skip");
	assert.equal(out.itemName, undefined, "nothing was written");
});
