// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/persistence/save-files.md §4 "GAM format" — the classic 0xb4 header,
// field by field. The buffer is built from the page's own byte map (not from the writer), so a
// reader whose field order drifted fails here even when it round-trips against itself; the
// writer half then asserts the same literal offsets in the bytes it emits. The oracle read
// order is GAMImporter.cpp:84–179 (PutHeader :765–850).
import assert from "node:assert/strict";
import test from "node:test";
import { GAMVersion } from "../../../packages/engine/src/core/versions.js";
import {
	parseGam,
	serializeGam,
} from "../../../packages/engine/src/plugins/GAMImporter/GAMImporter.js";

const HEADER = 0xb4;
const FAMILIAR_BLOCK = 9 * 8 + 4 + 324; // 9 resrefs + FamiliarsOffset2 + 324 pad = 400
const ascii = (text) => new TextEncoder().encode(text);

/**
 * A GAMEV2.1 header with every field at the offset the page prints. Both actor tables, the
 * globals and the journal are empty, so the file is header + one familiar block.
 */
function header({ ee = false } = {}) {
	const bytes = new Uint8Array(HEADER + FAMILIAR_BLOCK);
	bytes.set(ascii("GAMEV2.1"), 0);
	const view = new DataView(bytes.buffer);
	view.setUint32(0x08, 0x11223344, true); // GameTimeSeconds
	view.setUint16(0x0c, 2, true); // WhichFormation
	for (const [i, value] of [10, 11, 12, 13, 14].entries())
		view.setUint16(0x0e + 2 * i, value, true);
	view.setUint32(0x18, 123456, true); // PartyGold
	view.setUint16(0x1c, 7, true); // NPCAreaViewed
	view.setUint16(0x1e, 3, true); // WeatherBits
	// 0x20 PCOffset / 0x24 PCCount and 0x28/0x2c party-inventory pair stay zero; the pair is
	// filled with a sentinel so a reader that forgot to skip it misreads NPCOffset.
	view.setUint32(0x28, 0xdeadbeef, true);
	view.setUint32(0x2c, 0xcafef00d, true);
	// 0x30 NPCOffset / 0x34 NPCCount / 0x38 GlobalOffset / 0x3c GlobalCount stay zero.
	bytes.set(ascii("WORLDMAP"), 0x40); // WorldMapArea
	view.setUint32(0x48, 5, true); // CurrentLink
	// 0x4c JournalCount / 0x50 JournalOffset stay zero.
	view.setUint32(0x54, 55, true); // Reputation
	bytes.set(ascii("AR0600"), 0x58); // LastMasterArea
	view.setUint32(0x60, 0x60, true); // ControlStatus
	view.setUint32(0x64, 3, true); // Expansion
	// 0x68 FamiliarsOffset, 0x6c/0x70 SavedLoc, 0x78/0x7c PPLoc stay zero.
	view.setUint32(0x74, 0x0badf00d, true); // RealTime
	if (ee) {
		view.setUint32(0x80, 120, true); // zoomLevel
		bytes.set(ascii("RANDAREA"), 0x84);
		bytes.set(ascii("WMPCURNT"), 0x8c);
		bytes.set(ascii("CAMPAIGN"), 0x94);
		view.setUint32(0x9c, 42, true); // FamiliarOwner
		bytes.set(ascii("ENTRY"), 0xa0); // RandomEncounterEntry, 20 bytes
	}
	return { bytes, view };
}

test("every classic header field lands at the offset the page prints", () => {
	const { bytes } = header();
	const gam = parseGam({ name: "BALDUR.GAM", bytes });
	assert.equal(gam.version, "GAMEV2.1");
	assert.equal(gam.gamVersion, GAMVersion.TOB);
	assert.equal(gam.gameTimeSeconds, 0x11223344, "0x08");
	assert.equal(gam.whichFormation, 2, "0x0c");
	assert.deepEqual(gam.formations, [10, 11, 12, 13, 14], "0x0e..0x17");
	assert.equal(gam.partyGold, 123456, "0x18");
	assert.equal(gam.npcAreaViewed, 7, "0x1c");
	assert.equal(gam.weatherBits, 3, "0x1e");
	assert.deepEqual(gam.party, [], "0x20/0x24 are zero");
	assert.deepEqual(gam.npcs, [], "0x30/0x34 are zero, not the 0x28 sentinel pair");
	assert.equal(gam.worldMapArea, "WORLDMAP", "0x40");
	assert.equal(gam.currentLink, 5, "0x48");
	assert.deepEqual(gam.journal, [], "0x4c/0x50 are zero");
	assert.equal(gam.reputation, 55, "0x54");
	assert.equal(gam.lastMasterArea, "AR0600", "0x58");
	assert.equal(gam.controlStatus, 0x60, "0x60");
	assert.equal(gam.expansion, 3, "0x64");
	assert.equal(gam.realTime, 0x0badf00d, "0x74");
	assert.equal(gam.familiar, null, "0x68 is zero");
	assert.deepEqual([...gam.headerPadding], new Array(52).fill(0), "0x80..0xb3 classic tail");
	assert.equal(gam.enhancedHeader, undefined, "the tail is opaque without the EE feature");
});

test("the EE feature reads the same 52 bytes as zoom, two areas and a 20-byte entry", () => {
	const { bytes } = header({ ee: true });
	const gam = parseGam({ name: "BALDUR.GAM", bytes }, { enhancedEdition: true });
	assert.deepEqual(gam.enhancedHeader, {
		zoomLevel: 120,
		randomEncounterArea: "RANDAREA",
		currentWorldMap: "WMPCURNT",
		currentCampaign: "CAMPAIGN",
		familiarOwner: 42,
		randomEncounterEntry: "ENTRY",
	});
	// No feature: the same bytes stay opaque rather than being half-interpreted.
	const classic = parseGam({ name: "BALDUR.GAM", bytes });
	assert.equal(classic.enhancedHeader, undefined);
	assert.equal(classic.headerPadding[0], 120);
});

test("a journal record is twelve bytes at 0x4c/0x50 and parses in file order", () => {
	// docs/engine/mechanics/scripting/journal.md §"Twelve bytes at the save boundary":
	// 78 56 34 12 | 01 ef cd ab | 0b a5 04 ff.
	const record = Uint8Array.from([
		0x78, 0x56, 0x34, 0x12, 0x01, 0xef, 0xcd, 0xab, 0x0b, 0xa5, 0x04, 0xff,
	]);
	const bytes = new Uint8Array(HEADER + record.length);
	bytes.set(ascii("GAMEV2.1"), 0);
	bytes.set(record, HEADER);
	const view = new DataView(bytes.buffer);
	view.setUint32(0x4c, 1, true); // JournalCount
	view.setUint32(0x50, HEADER, true); // JournalOffset: the table starts after the header
	const gam = parseGam({ name: "BALDUR.GAM", bytes });
	assert.deepEqual(gam.journal, [
		{
			strRef: 0x12345678,
			gameTime: 0xabcdef01,
			chapter: 11,
			unknown09: 165,
			section: 4,
			group: 255,
		},
	]);
	// The writer puts the same record where its own header points, before the familiar block.
	const out = serializeGam({
		version: "GAMEV2.1",
		journal: [
			{
				strRef: 0x12345678,
				gameTime: 0xabcdef01,
				chapter: 11,
				unknown09: 165,
				section: 4,
				group: 255,
			},
		],
	});
	const outView = new DataView(out.buffer, out.byteOffset, out.byteLength);
	assert.equal(outView.getUint32(0x4c, true), 1, "0x4c JournalCount");
	const at = outView.getUint32(0x50, true);
	assert.equal(at, HEADER, "0x50 JournalOffset");
	assert.deepEqual([...out.subarray(at, at + 12)], [...record]);
	assert.equal(
		outView.getUint32(0x68, true),
		HEADER + 12,
		"0x68 the familiar block follows the journal",
	);
});

test("the writer emits the same header offsets and the reader gets its values back", () => {
	const out = serializeGam({
		version: "GAMEV2.1",
		gameTimeSeconds: 0x11223344,
		whichFormation: 2,
		formations: [10, 11, 12, 13, 14],
		partyGold: 123456,
		npcAreaViewed: 7,
		weatherBits: 3,
		worldMapArea: "WORLDMAP",
		currentLink: 5,
		reputation: 55,
		lastMasterArea: "AR0600",
		controlStatus: 0x60,
		expansion: 3,
		realTime: 0x0badf00d,
	});
	const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
	const u32 = (at) => view.getUint32(at, true);
	const u16 = (at) => view.getUint16(at, true);
	const text = (at, length) =>
		new TextDecoder().decode(out.subarray(at, at + length)).replace(/\0+$/u, "");
	assert.equal(text(0, 8), "GAMEV2.1", "0x00");
	assert.equal(u32(0x08), 0x11223344, "0x08");
	assert.equal(u16(0x0c), 2, "0x0c");
	assert.deepEqual(
		[0, 1, 2, 3, 4].map((i) => u16(0x0e + 2 * i)),
		[10, 11, 12, 13, 14],
	);
	assert.equal(u32(0x18), 123456, "0x18");
	assert.equal(u16(0x1c), 7, "0x1c");
	assert.equal(u16(0x1e), 3, "0x1e");
	assert.equal(u32(0x20), HEADER, "0x20 PCOffset follows the header");
	assert.equal(u32(0x24), 0, "0x24 PCCount");
	assert.deepEqual([u32(0x28), u32(0x2c)], [0, 0], "0x28 unused pair");
	assert.equal(u32(0x30), HEADER, "0x30 NPCOffset");
	assert.equal(u32(0x34), 0, "0x34 NPCCount");
	assert.equal(u32(0x38), HEADER, "0x38 GlobalOffset");
	assert.equal(u32(0x3c), 0, "0x3c GlobalCount");
	assert.equal(text(0x40, 8), "WORLDMAP", "0x40");
	assert.equal(u32(0x48), 5, "0x48 CurrentLink");
	assert.equal(u32(0x4c), 0, "0x4c JournalCount");
	assert.equal(u32(0x50), HEADER, "0x50 JournalOffset is addressed even when empty");
	assert.equal(u32(0x54), 55, "0x54");
	assert.equal(text(0x58, 8), "AR0600", "0x58");
	assert.equal(u32(0x60), 0x60, "0x60");
	assert.equal(u32(0x64), 3, "0x64");
	assert.equal(u32(0x68), HEADER, "0x68 the familiar block starts after the header");
	assert.equal(u32(0x6c), HEADER + FAMILIAR_BLOCK, "0x6c SavedLocOffset");
	assert.equal(u32(0x70), 0, "0x70 SavedLocCount");
	assert.equal(u32(0x74), 0x0badf00d, "0x74 RealTime");
	assert.equal(u32(0x78), 0, "0x78 PPLocOffset");
	assert.equal(u32(0x7c), 0, "0x7c PPLocCount");
	assert.equal(out.length, HEADER + FAMILIAR_BLOCK, "header plus the 400-byte familiar block");
	assert.deepEqual(
		[...out.subarray(0x80, HEADER)],
		new Array(52).fill(0),
		"classic tail stays zero",
	);
	// A second, independent reading of the written bytes.
	const back = parseGam({ name: "BALDUR.GAM", bytes: out });
	assert.equal(back.partyGold, 123456);
	assert.equal(back.currentLink, 5);
	assert.equal(back.lastMasterArea, "AR0600");
	assert.equal(back.realTime, 0x0badf00d);
	assert.deepEqual(back.formations, [10, 11, 12, 13, 14]);
});
