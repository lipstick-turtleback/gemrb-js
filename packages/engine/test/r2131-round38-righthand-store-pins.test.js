// SPDX-License-Identifier: GPL-2.0-or-later
// Round 38 pins — one righthand store (STORE17-F10).
//
// Audit: docs/engine/archive/audits/audit-round38-righthand-store-2026-12-16.md
//
// Oracle: `static Store* rhstore` (GUIScript.cpp:100); LoadRighthandStore sets it and saves a
// different store it replaces (:6677–6690); CloseRighthandStore saves it, then clears it
// (:6705–6710); the scripts see the same object through `GemRB.GetStore(STORE_BAG)`
// (GUISTORE.py:36, :441) and open/close it through those two bindings (:1154, :1166).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	closeRighthandStore,
	getRighthandStore,
	loadRighthandStore,
} from "../src/GUIScripts/GUISTORE.js";
import {
	loadRighthandStore as bindingLoad,
	getRighthandStore as bindingStore,
	PY_BINDINGS,
} from "../src/plugins/GUIScript/GUIScript.js";

/** A gameData stub that hands out distinct store records and records every saveStore. */
function world() {
	const saved = [];
	const stores = new Map();
	const gameData = {
		getStore(ref) {
			const key = String(ref).toUpperCase();
			if (!stores.has(key)) stores.set(key, { Name: key, getItem: () => null });
			return stores.get(key);
		},
		saveStore(store) {
			saved.push(store?.Name ?? null);
		},
	};
	return { gameData, saved, stores, svc: { gameData } };
}

test("R38-1 a bag loaded through GemRB.LoadRighthandStore is the store the script sees", () => {
	const w = world();
	PY_BINDINGS.LoadRighthandStore({ gameData: w.gameData }, "BAG06");
	assert.equal(getRighthandStore(), w.stores.get("BAG06"), "same object, not a copy");
	PY_BINDINGS.CloseRighthandStore({ gameData: w.gameData });
});

test("R38-1 a bag the script loads is the store the bindings read", () => {
	const w = world();
	loadRighthandStore(w.svc, "BAG01");
	assert.equal(bindingStore(), w.stores.get("BAG01"));
	PY_BINDINGS.CloseRighthandStore({ gameData: w.gameData });
});

test("R38-1 CloseRighthandStore saves the open bag before unloading it (GUIScript.cpp:6705–6710)", () => {
	const w = world();
	PY_BINDINGS.LoadRighthandStore({ gameData: w.gameData }, "BAG02");
	PY_BINDINGS.CloseRighthandStore({ gameData: w.gameData });
	assert.deepEqual(w.saved, ["BAG02"]);
	assert.equal(bindingStore(), null);
});

test("R38-1 the script's close saves and clears the engine-level store too", () => {
	const w = world();
	PY_BINDINGS.LoadRighthandStore({ gameData: w.gameData }, "BAG02");
	closeRighthandStore(w.svc);
	assert.deepEqual(w.saved, ["BAG02"], "the pane's close is the binding's close");
	assert.equal(bindingStore(), null);
});

test("R38-1 a second load saves the store it replaces, in both directions", () => {
	const w = world();
	// binding → script: the replaced bag is saved by the binding's Load
	bindingLoad({ gameData: w.gameData }, "BAG01");
	loadRighthandStore(w.svc, "BAG02");
	assert.deepEqual(w.saved, ["BAG01"]);
	// script → binding: and the other way round
	PY_BINDINGS.LoadRighthandStore({ gameData: w.gameData }, "BAG02B");
	assert.deepEqual(w.saved, ["BAG01", "BAG02"]);
	PY_BINDINGS.CloseRighthandStore({ gameData: w.gameData });
	assert.deepEqual(w.saved, ["BAG01", "BAG02", "BAG02B"]);
});

test("R38-1 closing with nothing open saves nothing (SaveStore(nullptr) is a no-op)", () => {
	const w = world();
	closeRighthandStore(w.svc);
	assert.deepEqual(w.saved, []);
	assert.equal(getRighthandStore(), null);
});

test("R38-1 the GUI script keeps no module-level righthand store of its own", () => {
	// The row's shape: a second variable in a second module. Pin the absence structurally,
	// so re-adding one fails here instead of drifting silently (round 34's lesson).
	const source = readFileSync(new URL("../src/GUIScripts/GUISTORE.js", import.meta.url), "utf8");
	assert.equal(
		/^\s*let\s+rhstore\b/m.test(source),
		false,
		"GUISTORE.js declares its own righthand store again",
	);
	assert.equal(
		/rhstore\s*=\s*(?!bindings)/.test(source),
		false,
		"GUISTORE.js assigns a righthand store outside the binding module",
	);
});
