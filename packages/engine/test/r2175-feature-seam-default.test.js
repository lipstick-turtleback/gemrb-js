// r2175 (UE-UA-5): an unset hasFeature seam reads Interface::HasFeature's store
// (Interface.cpp:1397–1400), which upstream can never leave unset. Every such seam used to
// fall back to `() => false`, which silently ran the base rules whatever gemrb.ini said.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { GFFlags, hasFeature as storeHasFeature } from "@gemrb-js/formats/core/globals.js";
import { hasFeature, setGameFeatures } from "../src/core/Interface.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { StoreActionFlags as F, Store, StoreType } from "../src/core/Store.js";

test("UE-UA-5: Interface re-exports the one feature store", () => {
	assert.equal(hasFeature, storeHasFeature);
});

test("UE-UA-5: Store.acceptableItemType without a seam follows the installed features (Store.cpp:84–142)", () => {
	const store = new Store();
	store.Type = StoreType.BG2Cont - 1;
	store.Flags = F.Buy | F.Sell;
	store.purchased_categories = [0]; // Store.cpp:135–139: a type the store buys
	// a critical, destructible, identified item that is not conversable
	const flags = IE_INV_ITEM.CRITICAL | IE_INV_ITEM.DESTRUCTIBLE | IE_INV_ITEM.IDENTIFIED;
	try {
		setGameFeatures([]);
		assert.equal(store.acceptableItemType(0, flags, {}) & F.Sell, 0, "base rules: no sale");
		setGameFeatures([GFFlags.SELLABLE_CRITS_NO_CONV]);
		assert.equal(
			store.acceptableItemType(0, flags, {}) & F.Sell,
			F.Sell,
			"the installed SELLABLE_CRITS_NO_CONV makes it sellable",
		);
	} finally {
		setGameFeatures([]);
	}
});

test("UE-UA-5: no engine seam falls back to a constant-false hasFeature", () => {
	const root = new URL("../src/", import.meta.url).pathname;
	const offenders = [];
	const walk = (dir) => {
		for (const name of readdirSync(dir)) {
			const path = join(dir, name);
			if (statSync(path).isDirectory()) walk(path);
			else if (name.endsWith(".js")) {
				const text = readFileSync(path, "utf8");
				if (/hasFeature \?\? \(\(\w*\) => false\)|hasFeature\?\.\([^)]*\) \?\? false/u.test(text))
					offenders.push(path.slice(root.length));
			}
		}
	};
	walk(root);
	assert.deepEqual(offenders, []);
});
