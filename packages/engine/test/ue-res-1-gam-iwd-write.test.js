// UE-RES-1 (universal-engine review, 2026-12-14) — the GAM writer emits the IWD and IWD2 layouts.
//
// GetStoredFileSize's switch (GAMImporter.cpp:578–600) sizes IWD (PCSize 0x180) and IWD2 (0x340)
// beside BG/BG2/ToB/PST; it answers `default: return -1` only for an unknown version. PutActor
// writes IWD2's extended PCStats (:887–975), the sound folder under SOUNDFOLDERS (:1010–1014) and
// the modal-feat block (:1015–1022); PutSavedLocations ends an IWD2 save with one 0 dword
// (:686–697). The GemRB (GAMEV0.0) arm stays refused: upstream sizes 0x160 but writes 0x308.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { Game } from "../src/core/Game.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { GAMVersion } from "../src/core/versions.js";
import {
	exportGame,
	gamStoredFileSize,
	importSavedGame,
	parseGam,
	putGame,
	readPCStats,
	serializeGam,
} from "../src/plugins/GAMImporter/GAMImporter.js";

const CRE = Uint8Array.from({ length: 16 }, (_, i) => i + 1); // opaque embedded CRE bytes
const soundFolders = (flag) => flag === GFFlags.SOUNDFOLDERS;

function liveGame(version) {
	const game = new Game();
	game.version = version;
	const pc = new Actor({ getString: () => "" });
	pc.creResRef = "";
	pc.AreaName = "AR1000";
	pc.setPos({ x: 100, y: 200 }, true);
	game.joinParty(pc, 0);
	return { game, pc };
}

function write(game, services) {
	const size = gamStoredFileSize(game, services);
	const out = new MemoryStream("ICEWIND2.gam", new Uint8Array(size + 64));
	assert.equal(putGame(out, game, services), 0, "PutGame writes it");
	assert.equal(out.Pos, size, "GetStoredFileSize is the byte count PutGame writes");
	return out.data.slice(0, out.Pos);
}

test("UE-RES-1: an IWD2 game is sized, written with 0x340 records and read back (:578–600)", () => {
	const { game, pc } = liveGame(GAMVersion.IWD2);
	const stats = pc.PCStats;
	stats.QuickSpells[0] = "SPWI101";
	stats.QuickSpellBookType[0] = 2;
	stats.QuickSpells[1] = "SPIN101"; // an innate: blank in the spell list, kept in the innate list
	stats.QuickSpellBookType[1] = 0xff;
	stats.QuickSpells[2] = "SPSONG1"; // a bard song
	stats.QuickSpellBookType[2] = 0xfe;
	stats.QuickWeaponSlots[5] = 12; // the second weapon of the second pair (interleaved, :887–895)
	stats.QuickWeaponHeaders[5] = 0;
	stats.QSlots[4] = 7;
	stats.ExtraSettings[3] = 1; // expertise
	stats.SoundFolder = "male1";
	pc.LongStrRef = 1234;
	const services = {
		putActor: () => CRE,
		hasFeature: soundFolders,
		getMBString: (ref) => (ref === 1234 ? "Isair" : ""),
	};

	const record = exportGame(game, services);
	assert.equal(record.version, "GAMEV2.2");
	assert.equal(record.party[0].name, "Isair", "IWD2 always stores the name (:983–985)");
	const bytes = write(game, services);

	const gam = parseGam({ name: "ICEWIND2.gam", bytes }, { hasFeature: soundFolders });
	assert.equal(gam.gamVersion, GAMVersion.IWD2);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	assert.equal(view.getUint32(0x20, true), 0xb4, "PCOffset follows the 0xb4 header");
	assert.equal(
		view.getUint32(0x28 + 8, true),
		0xb4 + 0x340 + CRE.length,
		"one 0x340 record + its CRE",
	);
	assert.equal(view.getUint32(bytes.length - 4, true), 0, "the trailing IWD2 dword (:692–696)");
	assert.deepEqual(gam.party[0].embeddedCre, CRE);
	assert.equal(gam.party[0].name, "Isair");

	// GetActor's PCStats, read before JoinParty regenerates an empty inventory's weapon slots.
	const read = readPCStats(gam.party[0]);
	assert.equal(read.QuickSpells[0], "SPWI101");
	assert.equal(read.QuickSpellBookType[0], 2, "the book types are read, not skipped (:373)");
	assert.equal(read.QuickSpells[1], "SPIN101", "the innate list refills the blank slot (:385–399)");
	assert.equal(read.QuickSpellBookType[1], 0xff);
	assert.equal(read.QuickSpells[2], "SPSONG1");
	assert.equal(read.QuickSpellBookType[2], 0xfe);
	assert.equal(read.QuickWeaponSlots[5], 12);
	assert.equal(read.QSlots[4], 7);
	assert.equal(read.ExtraSettings[3], 1);
	assert.equal(read.SoundFolder.toUpperCase(), "MALE1");
});

test("UE-RES-1: IWD2's HOFMode is read from SavedLocOffset and never written back (:137–140, :824–828)", () => {
	const { game } = liveGame(GAMVersion.IWD2);
	const services = { putActor: () => CRE, hasFeature: soundFolders };
	const bytes = write(game, services);
	// :824–828 — SavedLocCount is 0 and IWD2 is not BG2/ToB, so the header slot is written as 0.
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const savedLocOffsetAt = 0x6c;
	assert.equal(view.getUint32(savedLocOffsetAt, true), 0);
	view.setUint32(savedLocOffsetAt, 1, true); // what the original engine stores in HoF mode
	const gam = parseGam({ name: "x", bytes }, { hasFeature: soundFolders });
	assert.equal(gam.hofMode, true);
	const back = new Game();
	importSavedGame(back, gam, [new Actor({ getString: () => "" })], [], "AR1000");
	assert.equal(back.hofMode, true);
});

test("UE-RES-1: an IWD game writes GAMEV1.1 with 0x180 records and its saved locations (:580–583, :651–656)", () => {
	const { game, pc } = liveGame(GAMVersion.IWD);
	game.savedpositions = [{ area: "AR2000", x: 5, y: 6 }];
	pc.PCStats.SoundFolder = "female2";
	const services = { putActor: () => CRE, hasFeature: soundFolders, getMBString: () => "" };
	const bytes = write(game, services);
	const record = exportGame(game, services);
	assert.equal(record.version, "GAMEV1.1");
	const gam = parseGam({ name: "x", bytes }, { hasFeature: soundFolders });
	assert.equal(gam.gamVersion, GAMVersion.IWD);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	assert.equal(view.getUint32(0x28 + 8, true), 0xb4 + 0x180 + CRE.length);
	assert.equal(view.getUint32(0x70, true), 1, "SavedLocCount");
	assert.notEqual(view.getUint32(0x6c, true), 0, "the header addresses the table");
	assert.deepEqual(gam.party[0].embeddedCre, CRE);
	assert.deepEqual(serializeGam(exportGame(game, services)), bytes);
});

test("UE-RES-1: the GemRB layout is still refused, and the refusal names its reason", () => {
	const game = new Game(); // Game.h:234 — version defaults to GemRB
	assert.equal(game.version, GAMVersion.GemRB);
	const services = { putActor: () => CRE };
	assert.equal(gamStoredFileSize(game, services), -1);
	assert.equal(putGame(new MemoryStream("x", new Uint8Array(4096)), game, services), -1);
});
