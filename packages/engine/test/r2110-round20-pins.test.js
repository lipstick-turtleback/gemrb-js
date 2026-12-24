// SPDX-License-Identifier: GPL-2.0-or-later
// r2110 — round 20 pins (audit: docs/engine/archive/audits/audit-round20-party-movement-effects-2026-12-16.md).
//
//   party20-F1  `BARTER_PC` holds the party slot int, not the Actor (Interface.cpp:3534).
//   LANEB-F1    the path time guard's counter advances without a clock seam.
//   LANEB-F2    the "can't fit" log precedes the off-map return (PathFinder.cpp:326–335).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { closeCurrentStore, getDictionary, setCurrentStore } from "../src/core/Interface.js";

test("party20-F1: BARTER_PC is the selected party slot, not the actor object", () => {
	const store = { Name: "SHOP", setOwnerID() {} };
	const actor = { globalID: 9001, getName: () => "CHARNAME" };
	const game = { selectedSingle: 3, getSelectedPCSingle: () => actor };
	assert.ok(setCurrentStore("SHOP", 0, { gamedata: { getStore: () => store }, game }));
	// Interface.cpp:3534 — `vars.Set("BARTER_PC", game->GetSelectedPCSingle())` is the int
	// overload; PortraitWindow compares it with `=== pcID`, so an Actor could never match.
	assert.equal(getDictionary().get("BARTER_PC"), 3, "the party slot");
	closeCurrentStore({ saveStore() {} });
	assert.equal(getDictionary().get("BARTER_PC"), 0, "cleared on close (:3513)");
});

test("LANEB-F1/F2-source: the path guard counts", () => {
	const path = readFileSync(new URL("../src/core/PathFinder.js", import.meta.url), "utf8");
	// LANEB-F1: the counter advances before any clock test.
	assert.match(path, /iterations\+\+;\n\t\tlet elapsed = -1;/);
	assert.equal(
		/iterations && \+\+iterations % 25/.test(path),
		false,
		"the counter must not live inside the clock ternary",
	);
	// LANEB-F2: the "can't fit" test precedes the off-map source return.
	const fit = path.indexOf("can't fit in destination");
	const off = path.indexOf("if (!tileProps.size.pointInside(start)) return [];");
	assert.ok(fit > 0 && off > 0 && fit < off, "PathFinder.cpp:326–335 — fit check first");
});
