// r1353 — store flow on the retail BG2:EE disc (P1 authored-bg2-gui / store parity): a real
// EE store (OHBMHSM, 186 stock items) opens through eng.openStoreSession (the boot-wired
// StoreSession), a buy charges the party gold by the markup price law and lands the item
// in the PC's inventory. Also exercises the r1350 shopper wiring on real data: conditional
// stock triggers (none in this store, but IsItemAvailable runs through
// game.getSelectedPCSingle) and a rule-12 no-store-ERROR sweep.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition");

const BENIGN =
	/LoadScreen|LoadProgress|Video Driver|worldmap pair|random item|Unable to open save game directory/i;

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

test("r1353 EE: real store opens, buy charges gold by the markup law and lands the item (BG2:EE disc)", {
	skip,
}, async () => {
	const errors = [];
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: makeLogger(errors),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");

	const pc = eng.createPartyMember({ classId: 2, level: 7, animId: 0x6000, hp: 60, name: "BUYER" });
	eng.game.joinParty(pc, 1 | 2);
	eng.game.partyGold = 5000;

	const sess = await eng.openStoreSession("OHBMHSM");
	assert.ok(sess, "EE store OHBMHSM opens through the boot-wired session");
	const store = sess.store;
	assert.ok(store.items.length > 100, `real EE stock loaded (${store.items.length} items)`);
	assert.ok(store.SellMarkup > 0 && store.BuyMarkup > 0, "markups parsed from the STO");

	// pick the first finite-stock, in-stock, buy-flagged entry; derive the price from the law, not memory
	const entry = store.items.find(
		(i) =>
			i.InfiniteSupply !== -1 &&
			i.AmountInStock > 0 &&
			store.isItemAvailable(i, { game: eng.game }),
	);
	assert.ok(entry, "an available stock entry exists");
	const idx = store.items.indexOf(entry);
	// buying prices from the store's perspective: "sell" markup (GUISTORE SelectBuy,
	// GUISTORE.py:1033–1039 → Store::GetRealPrice with the sell markup)
	const quote = sess.price("sell", entry.ItemResRef, entry.Usages[0] || 1, entry.Flags);
	assert.ok(quote >= 1, "price law yields a positive quote");

	const gold0 = eng.game.partyGold;
	const stock0 = entry.AmountInStock;
	const slots0 = pc.inventory.Slots.filter(Boolean).length;
	const res = sess.buy(pc, idx);
	assert.equal(res.ok, true, `buy ok: ${JSON.stringify(res)}`);
	assert.equal(eng.game.partyGold, gold0 - quote, "gold charged exactly the quoted buy price");
	assert.equal(
		pc.inventory.Slots.filter(Boolean).length,
		slots0 + 1,
		"the item landed in the PC inventory",
	);
	assert.equal(entry.AmountInStock, stock0 - 1, "stock decremented by one (Inventory.cpp:694–696)");
	void IE;

	const storeErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(storeErrors, [], "no store-path ERROR logs (rule 12)");
});
