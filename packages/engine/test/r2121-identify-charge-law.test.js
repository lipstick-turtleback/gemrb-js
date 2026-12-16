// SPDX-License-Identifier: GPL-2.0-or-later
// r2121 pins: ST-21 — the identify charge is the GUI script's aggregate total, not a
// per-item debit inside the store session.
//
// Upstream splits the law in two. `ChangeStoreItem (pc, slot, SHOP_ID)` reaches
// `StoreActionFlags::ID`, whose only work is `si->Flags |= IE_INV_ITEM_IDENTIFIED;
// res = ASI_SUCCESS` (GUIScript.cpp:7541–7552) — no gold. The money is
// `IdentifyPressed`'s: it computes `EndGold = GameGetPartyGold() - Store['IDPrice'] *
// len(toID)` before the loop, refuses only when that total is negative, and then
// assigns the absolute total inside the loop (`GemRB.GameSetPartyGold (EndGold)`,
// GUISTORE.py:1471,1481). So an item whose identify refused is still paid for, and
// the debit is `IDPrice × selected`, not `IDPrice × succeeded`.
//
// The port had both halves on the wrong side: `StoreSession.identify` debited per
// success and the GUI skipped failed slots, which made a failing transfer free. The
// behavioural half is pinned here (gold does not move in the session at all, for one
// item or for several); the GUI's assignment sits inside the identify window's binder,
// which needs the CHU window tree, so that call is read from the source and said to be.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";

/** A store with two unidentified swords on the pc and `gold` in the purse. */
function fixture({ gold = 1000, idPrice = 30, storeFlags = 0x7 } = {}) {
	const game = {
		partyGold: gold,
		addGold(n) {
			this.partyGold += n;
		},
	};
	const store = storeFromRecord({
		type: 0,
		nameStrRef: 1,
		flags: storeFlags,
		sellMarkup: 100,
		buyMarkup: 50,
		depreciation: 10,
		stealFail: 0,
		capacity: 0,
		lore: 0,
		idPrice,
		roomFlags: 0,
		roomPrices: [5, 10, 20, 40],
		saleItems: [],
		drinks: [],
		cures: [],
		purchasedCategories: [],
	});
	const slots = [
		{ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0 },
		{ ItemResRef: "SW1H02", Usages: [0, 0, 0], Flags: 0 },
	];
	const pc = { inventory: { getSlotItem: (index) => slots[index] ?? null } };
	const sess = new StoreSession(store, { game, services: { getItem: () => null } });
	return { game, store, slots, pc, sess };
}

test("identifying one item marks it and moves no gold", () => {
	const { game, slots, pc, sess } = fixture();
	assert.equal(sess.identify(pc, 0).ok, true);
	assert.equal(slots[0].Flags & IE_INV_ITEM.IDENTIFIED, IE_INV_ITEM.IDENTIFIED);
	assert.equal(game.partyGold, 1000, "ChangeStoreItem(..., ID) is not the payer");
});

test("only a missing slot is refused, and nothing ever debits", () => {
	const { game, slots, pc, sess } = fixture();
	sess.identify(pc, 0);
	// STORE17-F4 (r2107): `ChangeStoreItem(..., ID)` sets the bit and answers ASI_SUCCESS with
	// no already-identified test and no store-flag test (GUIScript.cpp:7541–7552); the two
	// refusals this test used to pin were the port's own, so they are gone.
	assert.deepEqual(sess.identify(pc, 0), { ok: true });
	assert.equal(sess.identify(pc, 9).reason, "missing");
	assert.equal(game.partyGold, 1000);
	assert.equal(slots[0].Flags & IE_INV_ITEM.IDENTIFIED, IE_INV_ITEM.IDENTIFIED);
	assert.equal(slots[1].Flags & IE_INV_ITEM.IDENTIFIED, 0);
});

test("the GUI script assigns the aggregate total, so a refusal is still paid for", () => {
	// The identify window's binder owns this closure; reaching it would mean building the
	// CHU window tree, which would pin the fake rather than the law. The read is exact:
	// one assignment of `endGold` inside the loop, and no debit of its own.
	const source = readFileSync(new URL("../src/GUIScripts/GUISTORE.js", import.meta.url), "utf8");
	const start = source.indexOf("function identifyPressed()");
	const end = source.indexOf("function infoIdentifyWindow(", start);
	const body = source.slice(start, end);
	assert.match(body, /const endGold = [^;]*session\.store\.IDPrice \* toID\.length;/u);
	assert.match(body, /if \(endGold < 0\) \{/u, "the aggregate refusal is the only gate");
	assert.match(
		body,
		/gameSetPartyGold\(svc, endGold\);/u,
		"GameSetPartyGold (EndGold) in the loop",
	);
	assert.doesNotMatch(body, /addGold\(/u, "the GUI must not debit per item as well");
});
