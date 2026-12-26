// Batch 75 — spell/item name resolution (round 542).
// Pins ResolveSpellName (both overloads), ResolveSpellNumber and
// ResolveItemName (GSUtils.cpp:195–203), including the case-insensitive
// ResRef prefix match and the type>4 fold-vs-fail asymmetry.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	GameData,
	resolveItemName,
	resolveSpellName,
	resolveSpellNameFromNumber,
	resolveSpellNumber,
} from "../src/index.js";

const gameData = (spells = [], items = []) => ({
	getSpell: (ref) => (spells.includes(ref.toUpperCase()) ? {} : null),
	getItem: (ref) => (items.includes(ref.toUpperCase()) ? {} : null),
});

test("ResolveSpellName numeric: type prefixes + >4 fold (GSUtils.cpp:167–177)", () => {
	assert.equal(resolveSpellNameFromNumber(2001), "SPWI001");
	assert.equal(resolveSpellNameFromNumber(1005), "SPPR005");
	assert.equal(resolveSpellNameFromNumber(3042), "SPIN042");
	assert.equal(resolveSpellNameFromNumber(4007), "SPCL007");
	assert.equal(resolveSpellNameFromNumber(1), "SPIT001");
	assert.equal(resolveSpellNameFromNumber(999), "SPIT999", "type 0");
	assert.equal(resolveSpellNameFromNumber(5123), "SPIT123", "type > 4 folds to 0");
	assert.equal(resolveSpellNameFromNumber(2112), "SPWI112", "3-digit zero pad");
});

test("ResolveSpellName action: resref wins, int0 decodes, >4 fails (GSUtils.cpp:151–166)", () => {
	const gd = gameData(["SPWI112", "MISC01"]);
	assert.deepEqual(resolveSpellName({ resref0Parameter: "MISC01", int0Parameter: 0 }, gd), {
		ok: true,
		spellRes: "MISC01",
	});
	assert.deepEqual(resolveSpellName({ resref0Parameter: "", int0Parameter: 2112 }, gd), {
		ok: true,
		spellRes: "SPWI112",
	});
	const missing = resolveSpellName({ resref0Parameter: "", int0Parameter: 2999 }, gd);
	assert.equal(missing.ok, false, "existence check fails");
	assert.equal(missing.spellRes, "SPWI999", "resolved name still reported");
	assert.deepEqual(resolveSpellName({ resref0Parameter: "", int0Parameter: 5001 }, gd), {
		ok: false,
		spellRes: "",
	});
});

test("DSR-2: a spell action checks the source without loading or borrowing the spell (GSUtils.cpp:151–165)", () => {
	let loads = 0;
	const gameData = new GameData({
		exists: (ref, type) => ref === "SPWI112" && type === SClassID.IE_SPL_CLASS_ID,
		loadSpell: () => {
			loads++;
			return null;
		},
	});
	for (let pass = 0; pass < 3; pass++) {
		assert.deepEqual(resolveSpellName({ int0Parameter: 2112 }, gameData), {
			ok: true,
			spellRes: "SPWI112",
		});
	}
	assert.equal(loads, 0);
	assert.equal(gameData.SpellCache.refCount("SPWI112"), -1);
	assert.deepEqual(resolveSpellName({ resref0Parameter: "MISSING" }, gameData), {
		ok: false,
		spellRes: "MISSING",
	});
	assert.equal(loads, 0);
});

test("ResolveSpellNumber: inverse mapping + 0xffffffff arms (GSUtils.cpp:178–194)", () => {
	assert.equal(resolveSpellNumber("SPWI112"), 2112);
	assert.equal(resolveSpellNumber("SPPR005"), 1005);
	assert.equal(resolveSpellNumber("SPCL007"), 4007);
	assert.equal(resolveSpellNumber("SPIT001"), 1);
	assert.equal(resolveSpellNumber("spwi112"), 2112, "ResRef strnicmp — case-insensitive");
	// upstream quirk: strtoul base 0 — leading-zero tails parse as OCTAL
	assert.equal(resolveSpellNumber("SPIN042"), 3034, "042 octal = 34");
	assert.equal(resolveSpellNumber("SPWI010"), 2008, "010 octal = 8");
	assert.equal(resolveSpellNumber("SPWI008"), 0xffffffff, "octal stops at 8 → 0");
	assert.equal(resolveSpellNumber("SPWI000"), 0xffffffff, "zero tail");
	assert.equal(resolveSpellNumber("SPWIabc"), 0xffffffff, "non-numeric tail");
	assert.equal(resolveSpellNumber("SPWI"), 0xffffffff, "empty tail");
	assert.equal(resolveSpellNumber("XXXX123"), 0xffffffff, "unknown prefix");
	// round trip over every type (tails without leading zeros only)
	for (const n of [111, 1112, 2112, 3142, 4117, 999]) {
		assert.equal(resolveSpellNumber(resolveSpellNameFromNumber(n)), n);
	}
});

test("ResolveItemName: slot item + existence (GSUtils.cpp:195–204)", () => {
	const gd = gameData([], ["SW1H01"]);
	const act = {
		inventory: { getSlotItem: (slot) => (slot === 3 ? { ItemResRef: "SW1H01" } : null) },
	};
	assert.deepEqual(resolveItemName(act, 3, gd), { ok: true, itemres: "SW1H01" });
	assert.deepEqual(resolveItemName(act, 0, gd), { ok: false, itemres: "" }, "empty slot");
	const act2 = { inventory: { getSlotItem: () => ({ ItemResRef: "NOPE" }) } };
	assert.deepEqual(
		resolveItemName(act2, 3, gd),
		{ ok: false, itemres: "NOPE" },
		"missing resource",
	);
});
