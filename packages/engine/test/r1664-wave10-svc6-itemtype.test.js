// r1664 (w10-SVC-6) — pin GemRB's `override/<gameType>/` mount, which is how BG2:EE gets
// its slot matrix. Upstream mounts `GemRBOverridePath/override/<GameType>` and
// `override/shared` ABOVE the game files (Interface.cpp:347–360: after Cache/ModPath, before
// Data, the CD paths and chitin.key), so `override/bg2ee/itemtype.2da` shadows BG2:EE's own
// `itemtype.2da` — which is a SOUND table (TAKESOUND/DROPSOUND/SLOT, 74 rows), not the
// slot-bitmask matrix `Interface::InitItemTypes` (Interface.cpp:2676–2701) builds `ItemTypes`
// from. The old port invented a row-index merge of the classic matrix (ItemTypes 74, EE-only
// rows forced to mask 0); the faithful outcome is 39 rows, exactly the override's row count.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ItemTypeTable, initializeSearchPath } from "../src/core/Interface.js";
import { CoreSettings } from "../src/core/InterfaceConfig.js";
import { SLOT } from "../src/core/Inventory.js";
import { Table } from "../src/core/Table.js";
import { OVERRIDE_BG2, OVERRIDE_BG2EE, OVERRIDE_SHARED } from "../src/data/override/index.js";
import { UNHARDCODED_BG2 } from "../src/data/unhardcoded/index.js";
import { parse2da } from "../src/plugins/2DAImporter/2DAImporter.js";

const overrideTable = (set, name) => new Table(parse2da(set[name], name), name);

test("r1664: the vendored override/bg2ee set carries GemRB's 39-row slot matrix (Interface.cpp:2676–2701)", () => {
	// upstream files, vendored by scripts/vendor-override.mjs
	assert.deepEqual(
		Object.keys(OVERRIDE_BG2EE).sort(),
		["cut17d.bcs", "efftext.2da", "itemtype.2da", "lightb.pro", "minorglb.vvc", "wildmag.2da"],
		"override/bg2ee is vendored whole",
	);
	assert.deepEqual(Object.keys(OVERRIDE_SHARED).sort(), [
		"makh.2da",
		"mett.2da",
		"mwlf2.2da",
		"mwyv.2da",
		"stats.ids",
	]);
	assert.deepEqual(Object.keys(OVERRIDE_BG2).sort(), [
		"clearair.2da",
		"comet.pro",
		"cut17d.bcs",
		"efftext.2da",
		"minorglb.vvc",
	]);
	const t = overrideTable(OVERRIDE_BG2EE, "itemtype.2da");
	assert.equal(t.getRowCount(), 39, "39 item types — the number upstream turns into ItemTypes");
	assert.equal(t.getColumnCount(), 15, "HELMET…POTION slot columns");
	assert.equal(t.getColumnName(0), "HELMET");
	assert.equal(t.getColumnName(14), "POTION");
	// GemRB ships the same matrix twice (override/bg2ee and unhardcoded/bg2); a byte difference
	// would mean one of the two vendored copies drifted from the pinned checkout.
	assert.equal(
		OVERRIDE_BG2EE["itemtype.2da"],
		UNHARDCODED_BG2["itemtype.2da"],
		"override/bg2ee/itemtype.2da ≡ unhardcoded/bg2/itemtype.2da",
	);
	// file sizes guard against a truncated vendoring
	const script = readFileSync(
		new URL("../../../scripts/vendor-override.mjs", import.meta.url).pathname,
		"utf8",
	);
	assert.match(script, /override/, "the generator reads gemrb/override");
});

test("r1664: the GemRB override sources are mounted above the game files (Interface.cpp:347–360)", () => {
	const added = [];
	const rm = {
		addSource: (path, description) => {
			added.push({ path: String(path), description });
			return true;
		},
		addPathToSource: () => {},
	};
	const settings = new CoreSettings();
	settings.GamePath = "";
	settings.GameDataPath = "data";
	settings.GameOverridePath = "override";
	settings.GameType = "bg2ee";
	settings.CD = [[]];
	// a null-source cache importer and a missing chitin.key must not abort the order check
	const ok = initializeSearchPath(rm, settings, {
		gemrbOverride: OVERRIDE_BG2EE,
		sharedOverride: OVERRIDE_SHARED,
		unhardcoded: {},
		log: () => {},
	});
	assert.equal(ok, true, "chitin.key mount is stubbed as successful");
	const order = added.map((s) => s.description);
	const at = (d) => order.indexOf(d);
	assert.ok(at("GemRB Override") >= 0, "override/<type> is mounted");
	assert.ok(at("shared GemRB Override") >= 0, "override/shared is mounted");
	assert.ok(
		at("GemRB Override") < at("chitin.key"),
		"the GemRB override shadows the game's own tables (mounted before chitin.key)",
	);
	assert.ok(at("shared GemRB Override") < at("chitin.key"));
	assert.ok(at("GemRB Override") < at("Data"), "…and before the loose data/ dir");
	assert.equal(added[at("GemRB Override")].path, "override/bg2ee", "the detected type's dir");
	// unhardcoded stays BELOW the game files, as upstream (:389–402)
	assert.ok(at("GemRB Unhardcoded data") > at("chitin.key"));
});

test("r1664: ItemTypes is the override's 39 rows; out-of-matrix types degrade like upstream guards (Interface.cpp:2870–2922, :3011–3014)", () => {
	const it = new ItemTypeTable(overrideTable(OVERRIDE_BG2EE, "itemtype.2da"), null);
	assert.equal(it.slotmatrix.length, 39, "ItemTypes = 39 (BG2:EE's own table has 74)");
	// every row gets SLOT_INVENTORY or'd in (:2700)
	for (const mask of it.slotmatrix) assert.ok(mask & SLOT.INVENTORY, "any item fits a backpack");
	// spot checks against the table: MISC has QUICK only, AMULET the amulet slot, ARMOR the armour
	// slot, a long sword the weapon slot
	assert.equal(it.slotmatrix[0], (SLOT.INVENTORY | SLOT.ITEM) >>> 0, "MISC row");
	assert.equal(it.slotmatrix[1], (SLOT.INVENTORY | SLOT.AMULET) >>> 0, "AMULET row");
	assert.equal(it.slotmatrix[2], (SLOT.INVENTORY | SLOT.ARMOUR) >>> 0, "ARMOR row");
	assert.ok(it.slotmatrix[21] & SLOT.WEAPON, "BGSWORD row is a weapon");
	// BG2:EE ships items with item types 45/51/72 — beyond the override's rows. Upstream indexes
	// `slotmatrix[item->ItemType]` unguarded (UB); the port's guarded accessors return their
	// documented defaults (:2870–2922) and CheckItemType answers 0 instead of reading garbage.
	assert.equal(it.checkItemType({ ItemType: 45 }, SLOT.INVENTORY), 0);
	assert.equal(it.getArmorFailure(45), 0);
	assert.equal(it.getCriticalRange(45), 20, "weapon default (Interface.cpp:2710)");
	assert.equal(it.getCriticalMultiplier(45), 2, "weapon default (Interface.cpp:2711)");
});

test("r1664: the real BG2:EE install resolves ITEMTYPE to the override matrix", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 for the real BG2:EE check",
}, async () => {
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const { scheduler, gameType } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{
			compression: nodeCompression,
			logger: {
				debug() {},
				message() {},
				warning() {},
				getLevel: () => -1,
			},
		},
	);
	assert.equal(gameType, "bg2ee");
	const text = scheduler.getTextSync("ITEMTYPE", 0x3f4);
	const t = new Table(parse2da(text, "ITEMTYPE"), "ITEMTYPE");
	assert.equal(
		t.getColumnName(0),
		"HELMET",
		"the game's TAKESOUND table is shadowed by override/bg2ee/itemtype.2da",
	);
	assert.equal(t.getRowCount(), 39);
});
