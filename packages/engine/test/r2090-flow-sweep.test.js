// The fourth flow sweep (r2090) — the rows of
// `docs/engine/archive/audits/audit-stores-time-input-saves-2026-12-15.md` that changed code:
//
//   TRADE-STORES-1/3  PST conditional stock is evaluated, and the pane/index resolve through
//                     Store::GetRealStockSize/GetItem(idx, true) (Store.cpp:65–77, :162–180).
//   INFOPOINTS-DOORS-1  Map::GetPile reuses a shipped pile by its *bounding box*
//                     (Map.cpp:3245 → TileMap.cpp:175–197), not by exact position.
//   PST-SAVE-3        GameNameResRef is INIConfig minus its extension (Interface.cpp:485–489).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { saveBaseName } from "../src/boot.js";
import { AreaMap } from "../src/core/Map.js";
import { IE_CONTAINER_PILE } from "../src/core/Scriptable/Container.js";
import { Store, StoreType } from "../src/core/Store.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";
import { TileMap } from "../src/core/TileMap.js";

/* ------------------------------------------------- TRADE-STORES-1 / TRADE-STORES-3 */

/** A STO record with one gated entry (index 0) and one always-available entry (index 1). */
function recordWithCondition() {
	const entry = (ref, supply) => ({
		resref: ref,
		usages: [1, 0, 0],
		charges: [0, 0, 0],
		flags: 0,
		infiniteSupply: supply,
		purchased: 0,
	});
	return {
		saleItems: [entry("GATED", 51398), entry("OPEN", -1)],
		purchaseItems: [],
		cures: [],
		drinks: [],
		roomPrices: [],
		purchasedCategories: [],
		capacity: 0,
		flags: 3,
		type: StoreType.Store,
		version: "STORV1.1",
	};
}

test("TRADE-STORES-1: a PST trigger-gated entry is evaluated, not assumed available", () => {
	const built = (gated) =>
		storeFromRecord(
			recordWithCondition(),
			"COAX",
			{ getItem: () => ({ MaxStackAmount: 1, ItemResRef: "", getExtHeader: () => null }) },
			{
				getString: () => 'Global("Specialist","GLOBAL",5)',
				getCondition: () => ({ triggers: [{ triggerID: 1 }] }),
				evaluateCondition: (_condition, shopper) => gated && shopper === "thief",
			},
		);
	// A store with the services compiles the trigger; a store without them answers "available"
	// and says so (rule 12). The wiring that matters is that boot's loadStore now passes them
	// (found-issues TRADE-STORES-1) — this pin holds the Store half of the contract.
	assert.equal(built(true).HasTriggers, true);
	assert.equal(built(true).getRealStockSize({ game: { getSelectedPCSingle: () => "thief" } }), 2);
	assert.equal(built(true).getRealStockSize({ game: { getSelectedPCSingle: () => "mage" } }), 1);
});

test("TRADE-STORES-3: the session's stock view and buy index follow the filtered list", () => {
	const store = new Store({ Name: "COAX" });
	store.Type = StoreType.Store;
	store.Flags = 3;
	const gated = { ItemResRef: "GATED", Usages: [1, 0, 0], Flags: 0, InfiniteSupply: 51398 };
	const open = { ItemResRef: "OPEN", Usages: [1, 0, 0], Flags: 0, InfiniteSupply: -1 };
	gated.triggers = {
		triggers: [{ triggerID: 1 }],
		evaluate: (shopper) => (shopper === "thief" ? 1 : 0),
	};
	store.items.push(gated, open);
	store.HasTriggers = true;

	const session = new StoreSession(store, {
		game: { partyGold: 500, getSelectedPCSingle: () => "mage" },
		services: {
			getItem: () => ({ MaxStackAmount: 1, ItemResRef: "", Price: 10, Type: 0 }),
			makeItem: (si) => ({ ItemResRef: si.ItemResRef, Usages: [1, 0, 0], Flags: 0 }),
			hasFeature: () => false,
		},
	});
	// The mage cannot see the gated row: the view has one entry, and index 0 is that entry —
	// not the hidden one (found-issues TRADE-STORES-3).
	assert.deepEqual(
		session.stockView().map((e) => e.ItemResRef),
		["OPEN"],
	);
	assert.equal(session.stockItem(0).ItemResRef, "OPEN");
	assert.equal(session.stockItem(1), null);
});

/* --------------------------------------------------------- INFOPOINTS-DOORS-1 */

test("INFOPOINTS-DOORS-1: getPile reuses a shipped pile whose BBox holds the cell centre", () => {
	const map = new AreaMap();
	const tileMap = new TileMap({});
	// an authored ARE pile: its Pos is the search square's navmap centre
	const smPos = { x: 5, y: 6 };
	const pile = {
		containerType: IE_CONTAINER_PILE,
		Pos: new Point(smPos.x * 16 + 8, smPos.y * 12 + 6),
		BBox: {
			pointInside: (p) =>
				Math.abs(p.x - (smPos.x * 16 + 8)) <= 8 && Math.abs(p.y - (smPos.y * 12 + 6)) <= 6,
		},
		inventory: { getSlotCount: () => 1 },
	};
	tileMap.containers.push(pile);
	map.tileMap = tileMap;
	const added = [];
	map.addContainer = (name, type) => {
		added.push([name, type]);
		return null;
	};
	const found = map.getPile(new Point(smPos.x * 16 + 3, smPos.y * 12 + 2));
	assert.equal(found, pile, "the authored pile answers the lookup (Map.cpp:3245)");
	assert.deepEqual(added, [], "no second heap_x.y pile is created for the same cell");
});

/* ------------------------------------------------------------------ PST-SAVE-3 */

test("PST-SAVE-3: the save base name is INIConfig minus its extension, not always baldur", () => {
	assert.equal(saveBaseName("torment.ini"), "TORMENT", "PST's base GAM is TORMENT.GAM");
	assert.equal(saveBaseName("icewind2.ini"), "ICEWIND2", "IWD2's base GAM is ICEWIND2.GAM");
	assert.equal(saveBaseName("baldur.ini"), "BALDUR");
	assert.equal(saveBaseName(""), "BALDUR", "no INIConfig keeps the header default");
	assert.equal(saveBaseName("torment.ini", "CUSTOM"), "CUSTOM", "config.gameName overrides");
});
