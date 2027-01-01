// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the fonts.2da layer: Interface::LoadFonts (Interface.cpp:1248–1288),
// Interface::GetFont (Interface.cpp:1670–1677) and the TextFont/ButtonFont ini
// defaults (Interface.cpp:1519, :1522 → GetTextFont/GetButtonFont :1674–1682).

import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { profileFor } from "@gemrb-js/game-profiles";
import { loadGameFonts } from "../src/boot.js";
import {
	getButtonFont,
	getFont,
	getTextFont,
	loadFonts,
	setFontConfigResRefs,
} from "../src/core/Interface.js";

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

test("LoadFonts maps RESREF -> Font; GetFont resolves case-insensitively", async () => {
	const seen = [];
	const fonts = {};
	await loadFonts({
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

test("missing fonts.2da is fatal (Interface.cpp:1251 ThrowException)", async () => {
	await assert.rejects(() => loadFonts({ loadTable: () => null }), /Cannot find fonts\.2da\./);
});

test("the preferred font type is tried first and the alternate fills a miss", async () => {
	const reads = [];
	const table = fakeTable([
		{ RESREF: "PROBETTF", FONT_NAME: "PROBEA", PX_SIZE: 14, FLAGS: 0 },
		{ RESREF: "PROBEBAM", FONT_NAME: "PROBEB", PX_SIZE: 14, FLAGS: 1 },
		{ RESREF: "PROBEMISS", FONT_NAME: "PROBEC", PX_SIZE: 14, FLAGS: 0 },
	]);
	const bam = { marker: "bam" };
	await loadGameFonts({
		loadTable: () => table,
		loadBam(name) {
			reads.push(`bam:${name}`);
			return bam;
		},
		getTtfBytes(name) {
			reads.push(`ttf:${name}`);
			return name === "PROBEA" ? Uint8Array.of(1) : null;
		},
		video: { init: () => 0, loadFontFace: () => ({ baseline: 10, lineHeight: 14 }) },
	});
	assert.deepEqual(reads, ["ttf:PROBEA", "bam:PROBEB", "ttf:PROBEC", "bam:PROBEC"]);
	assert.equal(getFont("PROBETTF").LineHeight, 14);
	assert.equal(getFont("PROBEBAM"), bam);
	assert.equal(getFont("PROBEMISS"), bam);
});

test("an extra font is drawn at its own size, and never from a fixed-size BAM", async () => {
	const sizes = [];
	await loadGameFonts({
		loadTable: () => fakeTable([]),
		loadBam: () => ({ marker: "bam" }),
		getTtfBytes: (name) => (name === "PROBEA" ? Uint8Array.of(1) : null),
		video: {
			init: () => 0,
			loadFontFace: (_bytes, size) => {
				sizes.push(size);
				return { baseline: 14, lineHeight: 19 };
			},
		},
		extraFonts: [
			{ resref: "PROBELOG", fontName: "PROBEA", pxSize: 20, lineHeight: 22 },
			{ resref: "PROBENONE", fontName: "PROBEB", pxSize: 16, lineHeight: 22 },
		],
	});
	assert.deepEqual(sizes, [20]);
	assert.equal(getFont("PROBELOG").LineHeight, 22);
	assert.equal(getFont("PROBENONE"), null);
});

test("TITLEFONT-1: the EE title face opens at the authored size, the others at fonts.2da's", async () => {
	const sizes = [];
	const load = (faceSizes) =>
		loadGameFonts({
			loadTable: () =>
				fakeTable([
					{ RESREF: "PROBETITLE", FONT_NAME: "REALMS", PX_SIZE: 14, FLAGS: 0 },
					{ RESREF: "PROBEBODY", FONT_NAME: "NORMAL", PX_SIZE: 14, FLAGS: 0 },
				]),
			loadBam: () => null,
			getTtfBytes: () => Uint8Array.of(1),
			video: {
				init: () => 0,
				loadFontFace: (_bytes, size) => {
					sizes.push(size);
					return { baseline: size - 2, lineHeight: size };
				},
			},
			...(faceSizes ? { faceSizes } : {}),
		});
	await load(profileFor("bg2ee").faceSizes);
	await load();
	assert.deepEqual(sizes, [28, 14, 14, 14]);
});

test("FONTTOP-1: a face whose capitals leave the line gets a lower baseline", async () => {
	const load = async (top) => {
		await loadGameFonts({
			loadTable: () =>
				fakeTable([{ RESREF: "PROBETOP", FONT_NAME: "NORMAL", PX_SIZE: 14, FLAGS: 0 }]),
			loadBam: () => null,
			getTtfBytes: () => Uint8Array.of(1),
			video: {
				init: () => 0,
				loadFontFace: () => ({
					baseline: 10,
					lineHeight: 14,
					getGlyph: () => ({ width: 2, height: top, top, coverage: new Uint8Array(2 * top) }),
				}),
			},
		});
		return getFont("PROBETOP");
	};
	const high = await load(11);
	assert.equal(high.Baseline, 11);
	assert.equal(high.LineHeight, 15, "and keeps its room for tails");
	assert.equal(high.getGlyph("H".charCodeAt(0)).pos.y, 0, "the letter starts inside its line");
	assert.equal((await load(9)).Baseline, 10, "a face that fits is left alone");
});

test("unresolvable FONT_NAME is fatal and names both resrefs (Logging.h:37–43)", async () => {
	await assert.rejects(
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

test("GetFont miss returns null (Interface.cpp:1676)", () => {
	assert.equal(getFont("GRBTSTMISSING"), null);
	assert.equal(getFont(""), null);
});

test("reloading the same RESREF replaces the map entry (std::map assign)", async () => {
	const mk = (tag) => ({ marker: tag });
	const table = fakeTable([
		{ RESREF: "GRBTST4", FONT_NAME: "GRBTSTX", PX_SIZE: 14, STYLE: 0, BACKGRND: 0, FLAGS: 1 },
	]);
	await loadFonts({ loadTable: () => table, resolveFont: () => mk("first") });
	assert.equal(getFont("GRBTST4").marker, "first");
	await loadFonts({ loadTable: () => table, resolveFont: () => mk("second") });
	assert.equal(getFont("GRBTST4").marker, "second");
});

test("GetTextFont/GetButtonFont follow the ini resrefs (Interface.cpp:1519, :1522, :1674–1682)", async () => {
	await loadFonts({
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
