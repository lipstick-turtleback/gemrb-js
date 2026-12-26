// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data half of docs/engine/mechanics/interface/fonts.md. The page's
// table law gets a synthetic pin in fonts.test.js; here it is the retail
// BG2:EE root, where the answer is *not* the obvious one: the install ships no
// fonts.2da at all, so the engine resolves GemRB's own unhardcoded/bg2ee table
// (mounted below the game files, Interface.cpp:388–399) and every CHU font is a
// BAM. Then the resolved fonts' real metrics are asserted.

import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/index.js";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

test("the BG2:EE install ships no fonts.2da; the engine's table is GemRB's unhardcoded/bg2ee copy", {
	skip,
}, async () => {
	let shipped = 0;
	for await (const entry of indexedBG2EE((e) => e.resRef.toUpperCase() === "FONTS")) shipped++;
	assert.equal(
		shipped,
		0,
		"no FONTS.2DA resource in chitin.key (the 2DA lives in GemRB's own data)",
	);

	const table = parse2da(UNHARDCODED_BG2EE["fonts.2da"], "fonts.2da");
	// 15 numbered slots with row 10 (STONESM2) commented out → 14 live rows.
	assert.equal(table.rowCount, 14);
	assert.equal(table.rowIndex("10"), -1, "STONESM2 never becomes a row");
	// FONT_NAME == RESREF everywhere: the CHU GUI draws BAM glyphs.
	assert.deepEqual(
		Array.from({ length: table.rowCount }, (_, i) => [
			table.getField(table.rowNameAt(i), "RESREF"),
			table.getField(table.rowNameAt(i), "FONT_NAME"),
		]),
		[
			["NORMAL", "NORMAL"],
			["FLOATTXT", "FLOATTXT"],
			["NUMBER", "NUMBER"],
			["INITIALS", "INITIALS"],
			["NUMBER2", "NUMBER2"],
			["NUMBER3", "NUMBER3"],
			["REALMS", "REALMS"],
			["STONEBIG", "STONEBIG"],
			["STONESML", "STONESML"],
			["TOOLFONT", "TOOLFONT"],
			["TOOLTIP", "TOOLTIP"],
			["STONSML", "STONSML"],
			["STATES", "STATES"],
			["STATES2", "STATES2"],
		],
	);
	// BACKGRND is what turns on the two-pass glyph blit, and only STATES/STATES2
	// ask for the BAM plugin explicitly (FLAGS & 1).
	const rows = Array.from({ length: table.rowCount }, (_, i) => table.rowNameAt(i));
	const resref = (r) => table.getField(r, "RESREF");
	assert.deepEqual(rows.filter((r) => table.getFieldInt(r, "BACKGRND") !== 0).map(resref), [
		"NORMAL",
		"FLOATTXT",
		"TOOLFONT",
		"TOOLTIP",
	]);
	assert.deepEqual(rows.filter((r) => table.getFieldInt(r, "FLAGS") & 1).map(resref), [
		"STATES",
		"STATES2",
	]);
	assert.deepEqual(
		rows.map((r) => table.getFieldInt(r, "PX_SIZE")).filter((v) => v !== 14),
		[],
		"every row carries PX_SIZE 14, which BAM fonts ignore (Interface.cpp:1265)",
	);
});

test("a BG2:EE boot resolves the table into BAM fonts with the authored BACKGRND and the ini defaults", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../../../packages/engine/src/boot.js");
	const { getButtonFont, getFont, getTextFont } = await import(
		"../../../packages/engine/src/core/Interface.js"
	);
	const quiet = () => {};
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	assert.ok(engine);

	// BACKGRND=1 rows build the two-sheet font; STATES/STATES2 do not (fonts.2da).
	assert.deepEqual(
		["NORMAL", "FLOATTXT", "TOOLFONT", "TOOLTIP"].map((name) => getFont(name)?.background),
		[true, true, true, true],
	);
	assert.deepEqual(
		["STATES", "STATES2", "STONESML"].map((name) => getFont(name)?.background),
		[false, false, false],
	);
	// Every row resolves to a real BAM font with a palette and a full glyph range.
	const normal = getFont("NORMAL");
	assert.equal(Boolean(normal?.palette), true);
	assert.ok(normal.AtlasIndex.length > 200, "a BAM font indexes the whole ASCII sheet");
	// The commented-out row is a plain miss (a silent nullptr upstream, logged here).
	assert.equal(getFont("STONESM2"), null);
	// The two [] resources ini defaults: TextFont = FLOATTXT, ButtonFont = STONESML
	// (unhardcoded/shared/defaults.ini through Interface.cpp:1518–1522, :1674–1682).
	assert.equal(getTextFont(), getFont("FLOATTXT"));
	assert.equal(getButtonFont(), getFont("STONESML"));
	assert.equal(getTextFont().LineHeight, 13);
	assert.equal(getButtonFont().LineHeight, 16);
});
