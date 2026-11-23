// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the fonts.2da layer: Interface::LoadFonts (Interface.cpp:1245–1285),
// Interface::GetFont (Interface.cpp:1665–1672) and the TextFont/ButtonFont ini
// defaults (Interface.cpp:1518, :1522 → GetTextFont/GetButtonFont :1674–1682).

import assert from "node:assert/strict";
import test from "node:test";
import {
	getButtonFont,
	getFont,
	getTextFont,
	loadFonts,
	setFontConfigResRefs,
} from "../src/core/Interface.js";
import { SClassID } from "../src/includes/SClassID.js";

/** Table-like stub over the six fonts.2da columns LoadFonts reads. */
function fakeTable(rows) {
	const names = rows.map((_, i) => String(i));
	return {
		getRowCount: () => rows.length,
		getRowName: (i) => names[i],
		queryField: (rowName, col) => String(rows[Number(rowName)]?.[col] ?? ""),
		queryFieldUnsigned: (rowName, col) => Number(rows[Number(rowName)]?.[col] ?? 0) >>> 0,
		queryFieldSigned: (rowName, col) => Number(rows[Number(rowName)]?.[col] ?? 0) | 0,
	};
}

test("LoadFonts maps RESREF -> Font; GetFont resolves case-insensitively", () => {
	const seen = [];
	const fonts = {};
	loadFonts({
		loadTable: () =>
			fakeTable([
				{
					RESREF: "GRBTST1",
					FONT_NAME: "GRBTSTBAM1",
					PX_SIZE: 14,
					STYLE: 0,
					BACKGRND: 0,
					FLAGS: 0,
				},
				{
					RESREF: "GRBTST2",
					FONT_NAME: "GRBTSTBAM2",
					PX_SIZE: 14,
					STYLE: 1,
					BACKGRND: 1,
					FLAGS: 1,
				},
			]),
		resolveFont: (fontName, opts) => {
			seen.push([fontName, opts]);
			if (!fonts[fontName]) fonts[fontName] = { marker: fontName };
			return fonts[fontName];
		},
	});
	// Keys are the uppercased RESREF column; lookups trim + uppercase too.
	assert.equal(getFont("GRBTST1"), fonts.GRBTSTBAM1);
	assert.equal(getFont("grbtst2"), fonts.GRBTSTBAM2);
	assert.equal(getFont(" GRBTST1 "), fonts.GRBTSTBAM1);
	// FONT_NAME drives resource selection, and the row columns reach the seam.
	assert.equal(seen.length, 2);
	assert.deepEqual(seen[0], [
		"GRBTSTBAM1",
		{
			pxSize: 14,
			style: 0,
			background: false,
			preferredType: SClassID.IE_TTF_CLASS_ID, // FLAGS & 1 == 0
		},
	]);
	assert.deepEqual(seen[1], [
		"GRBTSTBAM2",
		{
			pxSize: 14,
			style: 1,
			background: true,
			preferredType: SClassID.IE_BAM_CLASS_ID, // FLAGS & 1 == 1
		},
	]);
});

test("missing fonts.2da is fatal (Interface.cpp:1249 ThrowException)", () => {
	assert.throws(() => loadFonts({ loadTable: () => null }), /Cannot find fonts\.2da\./);
});

test("unresolvable FONT_NAME is fatal and names both resrefs (Logging.h:37–43)", () => {
	assert.throws(
		() =>
			loadFonts({
				loadTable: () =>
					fakeTable([
						{
							RESREF: "GRBTST3",
							FONT_NAME: "GRBTSTTTF",
							PX_SIZE: 14,
							STYLE: 0,
							BACKGRND: 0,
							FLAGS: 0,
						},
					]),
				resolveFont: () => null,
			}),
		/Unable to load font resource: GRBTSTTTF for ResRef GRBTST3/,
	);
});

test("GetFont miss returns null (Interface.cpp:1671)", () => {
	assert.equal(getFont("GRBTSTMISSING"), null);
	assert.equal(getFont(""), null);
});

test("reloading the same RESREF replaces the map entry (std::map assign)", () => {
	const mk = (tag) => ({ marker: tag });
	const table = fakeTable([
		{ RESREF: "GRBTST4", FONT_NAME: "GRBTSTX", PX_SIZE: 14, STYLE: 0, BACKGRND: 0, FLAGS: 1 },
	]);
	loadFonts({ loadTable: () => table, resolveFont: () => mk("first") });
	assert.equal(getFont("GRBTST4").marker, "first");
	loadFonts({ loadTable: () => table, resolveFont: () => mk("second") });
	assert.equal(getFont("GRBTST4").marker, "second");
});

test("GetTextFont/GetButtonFont follow the ini resrefs (Interface.cpp:1518, :1522, :1674–1682)", () => {
	loadFonts({
		loadTable: () =>
			fakeTable([
				{
					RESREF: "GRBTESTTXT",
					FONT_NAME: "GRBTESTTXT",
					PX_SIZE: 14,
					STYLE: 0,
					BACKGRND: 0,
					FLAGS: 1,
				},
				{
					RESREF: "GRBTESTBTN",
					FONT_NAME: "GRBTESTBTN",
					PX_SIZE: 14,
					STYLE: 0,
					BACKGRND: 0,
					FLAGS: 1,
				},
			]),
		resolveFont: (fontName) => ({ marker: fontName }),
	});
	setFontConfigResRefs({ textFont: "grbtesttxt", buttonFont: "GRBTESTBTN" });
	assert.equal(getTextFont().marker, "GRBTESTTXT");
	assert.equal(getButtonFont().marker, "GRBTESTBTN");
	// ASSIGN_RESREF defaults to "" when the key is absent → GetFont("") → null.
	setFontConfigResRefs({});
	assert.equal(getTextFont(), null);
	assert.equal(getButtonFont(), null);
});
