// Wave 19 W19-S2-02 — a classic BG GAM that can be read can also be written.
//
// `Import` accepts "GAMEV1.0" and "GAMEV1.1"-without-features as GAMVersion.BG
// (GAMImporter.cpp:29–65), but both writers refused that value, so a ToTSC-era save loaded and
// could not be saved back. Upstream sizes it (GetStoredFileSize, :584–606: header 0xb4, PCSize
// 0x160, `case GAMVersion::BG:` beside BG2/ToB) and writes it (PutGame, :1186–1249). What makes
// BG its own layout is what it omits: `FamiliarsOffset = 0` (:645–646) so no familiar block, the
// `else` limb at :653–656 forcing FamiliarsOffset2/SavedLocCount to 0 so no saved-location table,
// and PPLocOffset = 0 (:654–662) while PPLocCount is still written and the entries still sized.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { Game } from "../src/core/Game.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { GAMVersion } from "../src/core/versions.js";
import { Cre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import {
	exportGame,
	gamStoredFileSize,
	importSavedGame,
	parseGam,
	putGame,
	serializeGam,
} from "../src/plugins/GAMImporter/GAMImporter.js";

const HEADER = 0xb4; // GAMImporter.cpp:586–590 — BG shares BG2's header size
const ACTOR = 0x160; // :584–590 — and its actor stride
const GLOBAL = 84; // :608–612
const JOURNAL = 12; // :616–619
const LOCATION = 12; // :620–624
const FAMILIAR = 9 * 8 + 4 + 324; // :1164–1182 — nine resrefs, FamiliarsOffset2, 324-byte fill

/** A BG pcsave record: the BG2 layout minus nothing (only the file's blocks differ). */
function bgRecord(cre) {
	return {
		version: "GAMEV1.1",
		gamVersion: GAMVersion.BG,
		gameTimeSeconds: 7200,
		realTime: 3311,
		whichFormation: 3,
		formations: [2, 4, 6, 8, 10],
		partyGold: 2047,
		npcAreaViewed: 1,
		weatherBits: 5,
		controlStatus: 0x20,
		expansion: 1,
		reputation: 120,
		currentLink: 7,
		worldMapArea: "AR0700",
		lastMasterArea: "AR0700",
		party: [
			{
				selected: 1,
				partyOrder: 0,
				name: "Gorion's Ward",
				area: "AR0700",
				pos: { x: 1200, y: 900 },
				viewPos: { x: 880, y: 660 },
				orientation: 6,
				modalState: 1,
				quickData: new Uint8Array(0xc0 - 0x2a),
				statistics: new Uint8Array(ACTOR - 0xe4),
				talkCount: 4,
				embeddedCre: cre,
			},
		],
		globals: new Map([["CHAPTER", 2]]),
		journal: [{ strRef: 3927, gameTime: 54000, chapter: 2, unknown09: 0, section: 1, group: 0 }],
		// BG has no table for either, and upstream forces the counts to 0 (:653–656): these are
		// the entries that must NOT reach the file.
		savedLocations: [{ area: "AR0700", pos: { x: 10, y: 20 } }],
		familiar: { resRefs: ["FAMCAT", "", "", "", "", "", "", "", ""] },
		bg2ForComparison: true,
	};
}

function bgBytes() {
	const cre = new Cre();
	return { cre, bytes: serializeGam(bgRecord(serializeCre(cre))) };
}

const dword = (bytes, offset) =>
	new DataView(bytes.buffer, bytes.byteOffset).getUint32(offset, true);

test("W19-S2-02: a BG envelope writes no familiar block and no saved-location table (:645–661)", () => {
	const { bytes } = bgBytes();
	const view = new DataView(bytes.buffer, bytes.byteOffset);
	assert.equal(new TextDecoder().decode(bytes.subarray(0, 8)), "GAMEV1.1", "PutHeader :767–773");
	assert.equal(view.getUint32(0x68, true), 0, "FamiliarsOffset = 0 (:645–646)");
	assert.equal(view.getUint32(0x6c, true), 0, "SavedLocOffset = 0 (:653–656)");
	assert.equal(view.getUint32(0x70, true), 0, "SavedLocCount = 0 (:653–656)");
	assert.equal(view.getUint32(0x78, true), 0, "PPLocOffset = 0 (:654–662)");

	// The file ends at the journal table: header + one actor record + its CRE + one global + the
	// journal entry. No 400-byte familiar record, no 12-byte saved location.
	const embedded = serializeCre(new Cre());
	assert.equal(
		bytes.length,
		HEADER + ACTOR + embedded.length + GLOBAL + JOURNAL,
		"the size switch's BG limb (:584–606, :645–646)",
	);

	// The same record as BG2 keeps its familiar block and its saved locations, so the BG limb is
	// what dropped them.
	const bg2 = serializeGam({
		...bgRecord(embedded),
		version: "GAMEV2.0",
		gamVersion: GAMVersion.BG2,
	});
	assert.equal(dword(bg2, 0x68) === 0, false, "BG2 addresses a familiar block");
	assert.equal(dword(bg2, 0x70), 1, "BG2 counts its saved locations");
	assert.equal(
		bg2.length,
		bytes.length + FAMILIAR + LOCATION,
		"BG2 = BG + familiar record + table",
	);
});

test("W19-S2-02: a BG GAM round-trips through its own record (GAMEV1.1 is not PST)", () => {
	const { bytes } = bgBytes();
	const gam = parseGam({ name: "BGSAVE.gam", bytes }, { hasFeature: () => false });
	assert.equal(gam.version, "GAMEV1.1");
	assert.equal(gam.gamVersion, GAMVersion.BG, "the feature table says BG, not PST (:29–65)");
	assert.equal(gam.party.length, 1);
	assert.equal(gam.party[0].embeddedCre.length > 0, true);
	assert.deepEqual(gam.savedLocations, [], "BG reads no saved-location table (:287–296)");
	assert.deepEqual(
		serializeGam(gam),
		bytes,
		"the record carries the numeric version it was read as",
	);
});

test("W19-S2-02: putGame and gamStoredFileSize accept a live BG game (:584–606, :1186–1249)", () => {
	const { bytes } = bgBytes();
	const gam = parseGam({ name: "BGSAVE.gam", bytes }, { hasFeature: () => false });
	const game = new Game();
	const actor = new Actor({ getString: () => "" });
	const party = gam.party.map(() => actor);
	importSavedGame(game, gam, party, [], "AR0700");
	assert.equal(game.version, GAMVersion.BG, "LoadGame keeps the original version (SaveAsOriginal)");

	const embedded = gam.party[0].embeddedCre;
	const services = { putActor: () => embedded };
	const record = exportGame(game, services);
	assert.equal(record.version, "GAMEV1.1");
	assert.equal(record.gamVersion, GAMVersion.BG);
	assert.equal(gamStoredFileSize(game, services), bytes.length, "GetStoredFileSize sizes it");
	const out = new MemoryStream("BGSAVE.gam", new Uint8Array(bytes.length + 64));
	assert.equal(putGame(out, game, services), 0, "PutGame writes it");
	assert.deepEqual(out.data.subarray(0, out.Pos), bytes);

	// Upstream's size switch answers IWD and IWD2 too (:580–594; UE-RES-1 corrected this pin, which
	// once claimed they hit `default: return -1`). Only the GemRB layout stays refused — a port
	// deviation, because upstream sizes it 0x160 but writes 0x308 (see writableGamVersion) — with
	// Interface::WriteGame's "game cannot be saved" (:3826–3841) as the caller's word.
	const live = new Game();
	live.version = GAMVersion.GemRB;
	assert.equal(gamStoredFileSize(live, services), -1);
	assert.equal(putGame(new MemoryStream("x", new Uint8Array(4096)), live, services), -1);
});
