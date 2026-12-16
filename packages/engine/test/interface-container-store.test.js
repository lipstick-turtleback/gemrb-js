// Interface::SetCurrentContainer (:3494–3502), CloseCurrentContainer
// (:3482–3492), and the store trio GetCurrentStore/CloseCurrentStore/
// SetCurrentStore (:3504–3539) over the canonical Interface members.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	closeCurrentContainer,
	closeCurrentStore,
	getCurrentContainer,
	getCurrentStore,
	getDictionary,
	getUseContainer,
	setCurrentContainer,
	setCurrentStore,
} from "../src/core/Interface.js";

test("SetCurrentContainer aborts when the first selected PC isn't the actor (:3497–3500)", () => {
	const pc = { name: "pc" };
	setCurrentContainer(pc, { Name: "chest" }, true, () => pc);
	assert.equal(getCurrentContainer().Name, "chest");
	assert.equal(getUseContainer(), true);
	setCurrentContainer({ name: "other" }, { Name: "chest2" }, true, () => pc);
	assert.equal(getCurrentContainer(), null); // aborted: pointer cleared
	assert.equal(getUseContainer(), true); // UseContainer untouched by the abort
});

test("CloseCurrentContainer cleans the pile and returns -1 when nothing is open (:3482–3492)", () => {
	setCurrentContainer(null, { Name: "ground" }, true, () => null);
	const cleaned = [];
	assert.equal(closeCurrentContainer({ cleanupContainer: (c) => cleaned.push(c.Name) }), 0);
	assert.deepEqual(cleaned, ["ground"]);
	assert.equal(getCurrentContainer(), null);
	assert.equal(getUseContainer(), false); // UseContainer dropped first (:3483)
	assert.equal(closeCurrentContainer(), -1);
});

test("SetCurrentStore keeps the same store, saves the old one (:3518–3525)", () => {
	const saved = [];
	const stores = {
		chest: {
			Name: "CHEST",
			StoreOwnerID: 0,
			setOwnerID(v) {
				this.StoreOwnerID = v;
			},
		},
		shop: {
			Name: "SHOP",
			StoreOwnerID: 0,
			setOwnerID(v) {
				this.StoreOwnerID = v;
			},
		},
	};
	const gamedata = {
		getStore: (ref) => stores[String(ref).toLowerCase()] ?? null,
		saveStore: (s) => saved.push(s?.Name ?? null),
	};
	// Interface.cpp:3534 reads the **int** overload (`Game::SelectedSingle`).
	const game = { selectedSingle: 7, getSelectedPCSingle: () => 7 };
	setCurrentStore("chest", 0, { gamedata, game });
	assert.equal(getCurrentStore().Name, "CHEST");
	assert.equal(getDictionary().get("BARTER_PC"), 7); // armed at open (:3533)
	assert.equal(setCurrentStore("CHEST", 0, { gamedata, game }), getCurrentStore()); // same resRef
	assert.deepEqual(saved, []); // no save for the same store
	setCurrentStore("shop", 42, { gamedata, game });
	assert.deepEqual(saved, ["CHEST"]); // old store saved, not deleted (:3523–3525)
	assert.equal(getCurrentStore().Name, "SHOP");
	assert.equal(getCurrentStore().StoreOwnerID, 42); // SetOwnerID (:3535)
});

test("a missing store clears BARTER_PC (:3529–3532)", () => {
	closeCurrentStore({ saveStore: () => {} });
	assert.equal(getDictionary().get("BARTER_PC"), 0);
	assert.equal(setCurrentStore("nope", 0, { gamedata: { getStore: () => null } }), null);
	assert.equal(getCurrentStore(), null);
	assert.equal(getDictionary().get("BARTER_PC"), 0);
});
