// r2138 — FOG21-F2: the fog masks are sized from the WED's cell counts, not from a
// searchmap guess.
//
// Oracle: `Map::FogMapSize` (`core/Map.cpp:711–717`) is
// `TMap->XCellCount * 2 + largefog` (and the same for the height), where the counts are the
// max of the WED overlay sizes (`core/TileMap.cpp:125–132`, kept across `ClearOverlays`,
// `:25–29`) and `AREImporter::GetMap` builds the TileMap *before* the Map
// (`plugins/AREImporter/AREImporter.cpp:1443`). The port handed `AreaMap` an empty
// TileMap and filled it only after construction, so the ctor's fallback (searchmap ÷ 32)
// decided the size: 8 of 18 shipped areas got one fog row too many, `exploreTile` accepted
// a row the oracle reports out of bounds, and AR0602's explored mask held 155 extra cells.
// Measured: docs/engine/archive/audits/audit-round44-fog-map-size-2026-12-16.md.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { overlayCellCounts } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { FogPoint } from "../src/core/FogRenderer.js";
import { AreaMap } from "../src/core/Map.js";
import { TileMap } from "../src/core/TileMap.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = gameFolder("Baldur's Gate II Enhanced Edition");

const overlay = (w, h) => ({ size: { w, h } });

test("r2138 overlayCellCounts is the max of the WED overlay sizes (TileMap.cpp:125–132)", () => {
	// the first overlay is the base one; further overlays only count when bigger
	assert.deepEqual(overlayCellCounts({ overlays: [overlay(77, 56), overlay(80, 50)] }), {
		w: 80,
		h: 56,
	});
	assert.deepEqual(overlayCellCounts({ overlays: [overlay(77, 56)] }), { w: 77, h: 56 });
	assert.deepEqual(overlayCellCounts({ overlays: [] }), { w: 0, h: 0 });
	assert.deepEqual(overlayCellCounts(null), { w: 0, h: 0 }, "no WED stays at zero");
});

test("r2138 FogMapSize is 2x the cell counts plus the large-fog cell (Map.cpp:711–717)", () => {
	const large = new AreaMap("AR0000", new TileMap({ XCellCount: 77, YCellCount: 56 }), {
		hasFeature: (flag) => flag !== GFFlags.SMALL_FOG,
	});
	assert.deepEqual(
		{ w: large.exploredBitmap.size.w, h: large.exploredBitmap.size.h },
		{
			w: 155,
			h: 113,
		},
	);
	const small = new AreaMap("AR0000", new TileMap({ XCellCount: 77, YCellCount: 56 }), {
		hasFeature: (flag) => flag === GFFlags.SMALL_FOG,
	});
	assert.deepEqual(
		{ w: small.exploredBitmap.size.w, h: small.exploredBitmap.size.h },
		{
			w: 154,
			h: 112,
		},
	);
	// the port's synthetic fallback (no TileMap) still derives an extent from the searchmap
	const synthetic = new AreaMap("AR0000", null, {
		hasFeature: () => false,
		tileProps: { size: { w: 40, h: 30 } },
	});
	assert.ok(synthetic.exploredBitmap, "a synthetic map still gets masks");
});

test("r2138 a smaller overlay cannot shrink the counts (TileMap.cpp:25–29)", () => {
	const tm = new TileMap({ XCellCount: 77, YCellCount: 56 });
	tm.clearOverlays();
	tm.addOverlay(overlay(20, 15));
	assert.deepEqual({ w: tm.XCellCount, h: tm.YCellCount }, { w: 77, h: 56 });
	tm.addOverlay(overlay(90, 60));
	assert.deepEqual({ w: tm.XCellCount, h: tm.YCellCount }, { w: 90, h: 60 });
});

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

test("r2138 EE: every booted area's mask is WED cells x2 + 1", { skip }, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-r2138-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { parseAre } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { parseWed } = await import("@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js");
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");

	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: makeLogger(errors),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	eng.game.joinParty(hero, 1 | 2);

	// four of the eight areas that drifted before the fix (each mask is one row tall in the
	// old guess) plus two that agreed, so the law is checked rather than "add one row"
	const areas = ["AR0602", "AR0800", "AR2000", "AR4500", "AR0300", "AR0020"];
	for (const ref of areas) {
		const areBytes = eng.scheduler.getBytesSync(ref, extToType("are"));
		assert.ok(areBytes, `${ref}.are is on the disc`);
		const header = parseAre({ name: ref, bytes: areBytes }, { hasFeature: () => false });
		const wedName = header.wedResRef || ref;
		const wedBytes = eng.scheduler.getBytesSync(wedName, extToType("wed"));
		assert.ok(wedBytes, `${wedName}.wed is on the disc`);
		const counts = overlayCellCounts(parseWed({ name: wedName, bytes: wedBytes }));
		const map = eng.game.getMap(ref, true);
		assert.deepEqual(
			{ w: map.exploredBitmap.size.w, h: map.exploredBitmap.size.h },
			{ w: counts.w * 2 + 1, h: counts.h * 2 + 1 },
			`${ref}: FogMapSize over ${wedName} (${counts.w}x${counts.h})`,
		);
		assert.deepEqual(
			{ w: map.visibleBitmap.size.w, h: map.visibleBitmap.size.h },
			{ w: counts.w * 2 + 1, h: counts.h * 2 + 1 },
			`${ref}: the visible mask matches`,
		);
	}

	// the round-21 boundary: row 113 of AR0602 does not exist (oracle mask 155x113)
	const ar = eng.game.getMap("AR0602", true);
	assert.deepEqual(
		{ w: ar.exploredBitmap.size.w, h: ar.exploredBitmap.size.h },
		{
			w: 155,
			h: 113,
		},
	);
	assert.equal(ar.exploredBitmap.size.w * ar.exploredBitmap.size.h, 17515, "17515 cells");
	assert.equal(ar.exploreTile(new FogPoint(5, 113)), false, "out of bounds is not explored");
	assert.equal(ar.exploreTile(new FogPoint(5, 112)), true, "the last real row is");
});
