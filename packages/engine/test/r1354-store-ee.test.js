// r1354 — sell flow on the retail BG2:EE disc (store parity, continues r1353): an item bought
// from the real OHBMHSM store sells back at the store-perspective buy-markup price
// (GUISTORE.py SellPressed → ChangeStoreItem Sell, GUIScript.cpp:7561–7594), the gold credit
// equals the quoted SellSum share, and Store::AddItem restocks the original entry. Also pins
// the r1354 engine fix on real data: a store at Capacity refuses the sell up front with the
// upstream "Store is full." log (GUIScript.cpp:7563–7567) — item and gold untouched.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

const BENIGN =
	/LoadScreen|LoadProgress|Video Driver|worldmap pair|random item|Unable to open save game directory/i;

function makeLogger(errors, messages) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message: (origin, f, ...a) => messages.push(`[${origin}] ${fmt(f, a)}`),
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

test("r1354 EE: sell-back restocks the real store at the buy-markup price; a full store refuses with the upstream log (BG2:EE disc)", {
	skip,
}, async () => {
	const errors = [];
	const messages = [];
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: makeLogger(errors, messages),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");

	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "SELLER",
	});
	eng.game.joinParty(pc, 1 | 2);
	eng.game.partyGold = 5000;

	const sess = await eng.openStoreSession("OHBMHSM");
	assert.ok(sess, "EE store OHBMHSM opens through the boot-wired session");
	const store = sess.store;

	// buy two copies of the first finite-stock, available entry (they merge into one stack slot)
	const entry = store.items.find(
		(i) =>
			i.InfiniteSupply !== -1 &&
			i.AmountInStock > 1 &&
			store.isItemAvailable(i, { game: eng.game }),
	);
	assert.ok(entry, "an available stock entry with at least two copies exists");
	const idx = store.items.indexOf(entry);
	const buyQuote = sess.price("sell", entry.ItemResRef, entry.Usages[0] || 1, entry.Flags);
	const stock0 = entry.AmountInStock;
	const gold0 = eng.game.partyGold;
	assert.equal(sess.buy(pc, idx, 2).ok, true);
	assert.equal(
		eng.game.partyGold,
		gold0 - 2 * buyQuote,
		"two copies charged at the sell-markup quote",
	);
	assert.equal(entry.AmountInStock, stock0 - 2, "stock decremented twice");

	// sell the stack back: the payout is the buy-mode price of the WHOLE slot stack
	// (GUISTORE SellSum, GUISTORE.py:1226; Store::GetRealPrice per charge count)
	const slotOf = (resref) => pc.inventory.Slots.findIndex((s) => s && s.ItemResRef === resref);
	const slot = slotOf(entry.ItemResRef);
	assert.notEqual(slot, -1, "the bought item is in the PC inventory");
	const item = pc.inventory.Slots[slot];
	const sellQuote = sess.saleQuote(pc, item);
	assert.equal(
		sellQuote,
		sess.price("buy", item.ItemResRef, item.Usages[0], item.Flags),
		"an identified item's payout is the buy-mode price for its stack count (GUISTORE.py:1226)",
	);
	const res = sess.sell(pc, slot);
	assert.equal(res.ok, true, `sell ok: ${JSON.stringify(res)}`);
	assert.equal(res.gain, sellQuote, "credited exactly the quoted payout");
	assert.equal(
		eng.game.partyGold,
		gold0 - 2 * buyQuote + sellQuote,
		"gold reflects buy x2 + sell-back",
	);
	assert.equal(slotOf(entry.ItemResRef), -1, "the whole stack slot left the inventory");
	assert.equal(
		entry.AmountInStock,
		stock0,
		"Store::AddItem restocked the stack (Store.cpp:166–201)",
	);

	// buy one more copy, then: a store at Capacity refuses the sell up front, with the
	// upstream log (GUIScript.cpp:7563–7567)
	assert.equal(sess.buy(pc, idx).ok, true);
	const gold1 = eng.game.partyGold;
	const capacity0 = store.Capacity;
	store.Capacity = store.getRealStockSize({ game: eng.game });
	const slot2 = slotOf(entry.ItemResRef);
	assert.notEqual(slot2, -1, "the second copy is in the PC inventory");
	const full = sess.sell(pc, slot2);
	assert.deepEqual(full, { ok: false, reason: "full" }, "full store refuses the sell");
	assert.ok(
		messages.some((m) => m.includes("Store is full.")),
		`upstream 'Store is full.' message logged (rule 12): ${messages.join(" | ")}`,
	);
	assert.equal(slotOf(entry.ItemResRef), slot2, "the item stays in the inventory");
	assert.equal(eng.game.partyGold, gold1, "no gold moved on refusal");
	store.Capacity = capacity0;
	assert.equal(sess.sell(pc, slot2).ok, true, "with room again the sell goes through");

	const storeErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(storeErrors, [], "no store-path ERROR logs (rule 12)");
});
