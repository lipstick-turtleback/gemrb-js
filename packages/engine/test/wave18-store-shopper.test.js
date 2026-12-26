// Wave 18 W18-S4-02 — the store's conditional stock needs a shopper.
//
// `Store::IsItemAvailable` (Store.cpp:50–63) evaluates an item's `ExtraProjectile`-style
// trigger against `game->GetSelectedPCSingle(false)` — a *process-wide* read of the Game.
// The port took the shopper from an injected bag and every one of its twelve call sites
// passed nothing, so `triggers.evaluate(null)` ran for every conditional item: on a PST-style
// store the item was counted out of the pane (`GetRealStockSize`), skipped by `GetItem`'s
// trigger walk and never found by `FindItem`, while the store's own GUI still listed it.
// The fix hands the bag in at every site (Store.js, StoreSession.js, GUIScript.js) and makes a
// bagless call a logged wiring bug instead of a silent null shopper (rule 12).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { STOItem, Store } from "../src/core/Store.js";
import { StoreSession } from "../src/core/StoreSession.js";

/** Store.cpp:162–180's STO item with a condition: evaluate(shopper) !== 0 means "in stock". */
function conditionalItem(resref, allowedShopper) {
	const item = new STOItem();
	item.ItemResRef = resref;
	item.InfiniteSupply = 0;
	item.AmountInStock = 1;
	item.triggers = {
		evaluate: (shopper) => (shopper === allowedShopper ? 1 : 0),
	};
	return item;
}

const shopper = { name: "SHOPPER" };
const stranger = { name: "STRANGER" };
const game = { getSelectedPCSingle: () => shopper };

/** A store with one conditional and one unconditional entry. */
function makeStore() {
	const store = new Store();
	store.Name = "TESTSTO";
	store.HasTriggers = true;
	store.items = [];
	store.items.push(conditionalItem("CONDIT01", shopper));
	const plain = new STOItem();
	plain.ItemResRef = "PLAIN001";
	plain.InfiniteSupply = -1;
	store.items.push(plain);
	return store;
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("GetRealStockSize counts a conditional item only for its shopper (Store.cpp:65–77)", () => {
	const store = makeStore();
	assert.equal(store.getRealStockSize({ game }), 2, "the selected PC sees both entries");
	assert.equal(
		store.getRealStockSize({ game: { getSelectedPCSingle: () => stranger } }),
		1,
		"another PC sees the unconditional entry only",
	);
});

test("GetItem's trigger walk and FindItem use the same shopper (Store.cpp:162–197)", () => {
	const store = makeStore();
	// index 0 is the conditional slot: skipped when the shopper does not match.
	const first = store.getItem(0, true, { game });
	assert.equal(first.ItemResRef, "CONDIT01");
	const hidden = store.getItem(0, true, { game: { getSelectedPCSingle: () => stranger } });
	assert.equal(hidden.ItemResRef, "PLAIN001", "the conditional entry is skipped");
	assert.equal(store.findItem("CONDIT01", true, { game }), 0);
	assert.equal(
		store.findItem("CONDIT01", true, { game: { getSelectedPCSingle: () => stranger } }),
		-1,
		"FindItem honours the trigger",
	);
});

test("a StoreSession hands the game in as the shopper bag at every stock call", () => {
	const store = makeStore();
	const session = new StoreSession(store, { game, services: { getStore: () => store } });
	// FindStoreItem (GUIScript.cpp:7301–7329) → FindItem + GetItem(…, true).
	assert.equal(session.stock("CONDIT01"), 1, "the conditional entry is found for its shopper");
	assert.equal(session.stock("PLAIN001"), 0, "infinite supply counts 0 (depreciation-free)");

	const other = new StoreSession(store, {
		game: { getSelectedPCSingle: () => stranger },
		services: { getStore: () => store },
	});
	assert.equal(other.stock("CONDIT01"), 0, "another PC does not see it");
});

test("a bagless stock read is logged instead of silently evaluating null (rule 12)", () => {
	const store = makeStore();
	const { lines, result } = captureLogs(() => store.getRealStockSize());
	assert.equal(result, 1, "the null shopper still evaluates (upstream's own null case)");
	assert.ok(
		lines.some((l) => l.includes("no shopper services") && l.includes("CONDIT01")),
		`the wiring bug is named in a log line; got ${JSON.stringify(lines)}`,
	);
	const logged = captureLogs(() => store.getRealStockSize({ game }));
	assert.deepEqual(logged.lines, [], "a supplied bag logs nothing");
});
