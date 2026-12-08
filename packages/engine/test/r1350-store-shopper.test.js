// r1350 pins: Store's conditional stock evaluates its triggers against the SELECTED PC
// via the engine Game — upstream `game->GetSelectedPCSingle(false)` (Store.cpp:59) —
// not a null seam. The port previously called an unsupplied `services.getSelectedPC`,
// so every conditional trigger evaluated against null.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { STOItem, Store } from "../src/core/Store.js";

function sto(extra = {}) {
	const it = new STOItem();
	Object.assign(it, extra);
	return it;
}

test("r1350: IsItemAvailable passes game->GetSelectedPCSingle(false) to the trigger (Store.cpp:59)", () => {
	const s = new Store();
	const shopper = { name: "PC1", getGlobalID: () => 42 };
	let seen = null;
	let calls = 0;
	const trigA = {
		evaluate: (who) => {
			seen = who;
			calls++;
			return 1;
		},
	};
	s.items = [
		sto({ ItemResRef: "A", triggers: trigA }),
		sto({ ItemResRef: "B", triggers: { evaluate: () => 0 } }),
	];
	s.HasTriggers = true;
	const services = {
		game: {
			getSelectedPCSingle: (onlyAlive) => {
				assert.equal(onlyAlive, false, "Store.cpp:59 passes onlyAlive=false");
				return shopper;
			},
		},
	};
	assert.equal(s.isItemAvailable(s.items[0], services), true);
	assert.equal(seen, shopper, "the trigger evaluated against the selected PC, not null");
	assert.equal(s.isItemAvailable(s.items[1], services), false);
	assert.equal(s.getRealStockSize(services), 1, "trigger-filtered stock count");
	assert.equal(s.getItem(0, true, services).ItemResRef, "A", "GetItem(usetrigger) skips B");
	assert.equal(s.findItem("B", true, services), -1, "FindItem(usetrigger) skips B");
});

test("r1350: only the Game supplies the shopper — facade names are not a provider (Store.cpp:59)", () => {
	// W19-S4-05 removed the three facade fallbacks this case used to pin: no caller in the
	// tree ever handed `Store` a `GameGetSelectedPCSingle`/`getSelectedPC`/`getPC` bag (the
	// facade binding is an alias on the host object, GUIScript.cpp:1985-2000, and every
	// engine caller wraps `{ game }`). Upstream reads `core->GetGame()` and nothing else, so
	// a facade-shaped bag leaves the trigger with upstream's own null shopper.
	const s = new Store();
	let seen = "unset";
	const trig = {
		evaluate: (who) => {
			seen = who;
			return 1;
		},
	};
	s.items = [sto({ ItemResRef: "A", triggers: trig })];
	s.HasTriggers = true;
	assert.equal(s.isItemAvailable(s.items[0], { GameGetSelectedPCSingle: () => ({}) }), true);
	assert.equal(seen, null, "the dead facade arm no longer answers");
});
