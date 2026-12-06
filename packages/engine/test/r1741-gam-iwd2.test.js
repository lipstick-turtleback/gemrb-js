// r1741 (parity wave 13, S2-17): the IWD2 / GemRB-native GAM actor record uses the extended
// PCStats block, so the name, the statistics and the quick slots sit further into the record
// (GAMImporter.cpp:32–60 strides, :347–425 GetPCStats' extended branch).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parseGam, readPCStats } from "../src/plugins/GAMImporter/GAMImporter.js";

const STRIDE_IWD2 = 0x340;
const STRIDE_GEMRB = 0x160;
const HEAD = 0x2a; // selected … modalState

function writeAscii(dv, o, text, len) {
	for (let i = 0; i < len; i++) dv.setUint8(o + i, i < text.length ? text.charCodeAt(i) : 0);
}

/**
 * One-actor GAM: header (0xb4) + the actor record. `extended` selects the PCStats variant;
 * `statsOffset`/`nameOffset` are computed the way upstream's sequential reads lay them out.
 */
function buildGam({
	signature = "GAMEV2.2",
	stride = STRIDE_IWD2,
	nameOffset,
	statsOffset,
	iwd2 = false,
} = {}) {
	const actorOffset = 0xb4;
	const total = actorOffset + stride;
	const bytes = new Uint8Array(total);
	const dv = new DataView(bytes.buffer);
	writeAscii(dv, 0, signature, 8);
	// header read order (GAMImporter.cpp:84–160): gameTime@0x08, formation@0x0c, gold@0x18,
	// npcAreaViewed@0x1c, weather@0x1e, party offset/count@0x20/0x24
	dv.setUint32(0x20, actorOffset, true); // party offset
	dv.setUint32(0x24, 1, true); // party count
	// actor header
	const a = actorOffset;
	dv.setUint16(a + 0, 1, true); // selected
	dv.setUint16(a + 2, 1, true); // partyOrder
	dv.setUint32(a + 4, 0, true); // creOffset
	dv.setUint32(a + 8, 0, true); // creSize
	writeAscii(dv, a + 0x0c, "IMOEN", 8); // creResRef
	// extended PCStats: happiness, 24 interact counters
	dv.setInt16(a + HEAD, -7, true);
	for (let i = 0; i < 24; i++) dv.setUint32(a + HEAD + 2 + i * 4, i + 1, true);
	let p = HEAD + 2 + 96;
	// 8 weapon slots, interleaved as two groups of four (:361–369)
	const weaponSlots = [1, 2, 3, 4, 5, 6, 7, 8];
	for (let i = 0; i < 4; i++) {
		dv.setUint16(a + p, weaponSlots[i], true);
		dv.setUint16(a + p + 2, weaponSlots[i + 4], true);
		p += 4;
	}
	// enablers are interleaved the same way (:365–369): header[i], header[i + 4] per pair
	for (let i = 0; i < 4; i++) {
		dv.setUint16(a + p + i * 4, 100 + i, true);
		dv.setUint16(a + p + i * 4 + 2, 104 + i, true);
	}
	p += 16;
	// 9 quick spells (2 used), 9 book types, 1 padding, 3 item slots + enablers
	writeAscii(dv, a + p, "SPWI101", 8);
	writeAscii(dv, a + p + 8, "SPWI102", 8);
	p += 9 * 8;
	for (let i = 0; i < 9; i++) dv.setUint8(a + p + i, i);
	p += 9 + 1;
	dv.setUint16(a + p, 4, true);
	dv.setUint16(a + p + 2, 6, true);
	dv.setUint16(a + p + 4, 0xffff, true);
	p += 6;
	dv.setUint16(a + p, 11, true);
	dv.setUint16(a + p + 2, 12, true);
	dv.setUint16(a + p + 4, 13, true);
	p += 6;
	if (iwd2) {
		// innates then bard songs: slot 2 is empty in the spell list, slot 0 is not
		writeAscii(dv, a + p + 2 * 8, "SPIN101", 8);
		p += 9 * 8;
		writeAscii(dv, a + p + 3 * 8, "BARD01", 8);
		p += 9 * 8;
	}
	// QSlots: 9 dwords
	for (let i = 0; i < 9; i++) dv.setUint32(a + p + i * 4, 20 + i, true);
	p += 36;
	assert.equal(a + p, a + (nameOffset ?? p + HEAD), "the reader must arrive at the name offset");
	writeAscii(dv, a + (nameOffset ?? HEAD + p), "Imoen's Ghost", 32);
	// talkCount + statistics (only the first fields matter here)
	const stats = a + (statsOffset ?? 0);
	dv.setUint32(stats, 0, true);
	dv.setUint32(stats + 4, 777, true); // BestKilledXP
	return bytes;
}

test("GAMEV2.2 uses the 0x340 stride and the extended PCStats offsets (GAMImporter.cpp:47,358–409)", () => {
	const bytes = buildGam({ nameOffset: 0x1be, statsOffset: 0x1e2, iwd2: true });
	const gam = parseGam({ name: "TEST.GAM", bytes });
	assert.equal(gam.version, "GAMEV2.2");
	assert.equal(gam.party.length, 1);
	const record = gam.party[0];
	const pc = { name: record.name, stats: readPCStats(record), creResRef: record.creResRef };
	assert.equal(pc.name, "Imoen's Ghost", "the name follows the extended block");
	assert.equal(pc.creResRef, "IMOEN");
	assert.equal(pc.stats.Happiness, -7, "word-signed happiness");
	assert.deepEqual(pc.stats.Interact.slice(0, 3), [1, 2, 3]);
	assert.deepEqual(pc.stats.QuickWeaponSlots.slice(0, 8), [1, 2, 3, 4, 5, 6, 7, 8]);
	assert.deepEqual(pc.stats.QuickWeaponHeaders.slice(0, 3), [100, 101, 102]);
	assert.equal(pc.stats.QuickSpells[0], "SPWI101");
	assert.equal(pc.stats.QuickSpells[1], "SPWI102");
	assert.equal(pc.stats.QuickSpells[2], "SPIN101", "a quick innate fills the next empty slot");
	assert.equal(pc.stats.QuickSpellBookType[2], 0xff, "tagged as an innate (:399)");
	assert.equal(pc.stats.QuickSpells[3], "BARD01", "then the bard songs (:405)");
	assert.equal(pc.stats.QuickSpellBookType[3], 0xfe);
	assert.deepEqual(pc.stats.QuickItemSlots.slice(0, 3), [4, 6, 0xffff]);
	assert.deepEqual(
		pc.stats.QuickItemHeaders.slice(0, 3),
		[11, 12, 0xffff],
		"an absent slot keeps an absent enabler (SanityCheck :311–314)",
	);
	assert.equal(pc.stats.QuickItemHeaders[3], 0xffff, "items 4 and 5 are forced absent (:388–389)");
	assert.deepEqual(pc.stats.QSlots.slice(0, 3), [14, 16, 17], "ACT_DEFEND/ACT_WEAPON1/ACT_WEAPON2");
	assert.equal(pc.stats.QSlots[3], 20);
	assert.equal(pc.stats.BestKilledXP, 777, "the statistics block starts after the name");
});

test("GAMEV0.0 (GemRB's own save) keeps the 0x160 stride with the extended block", () => {
	const bytes = buildGam({
		signature: "GAMEV0.0",
		stride: STRIDE_GEMRB,
		nameOffset: 0x12e,
		statsOffset: 0x152,
	});
	const gam = parseGam({ name: "TEST.GAM", bytes });
	assert.equal(gam.version, "GAMEV0.0");
	assert.equal(gam.party[0].name, "Imoen's Ghost");
	assert.equal(readPCStats(gam.party[0]).BestKilledXP, 777);
});
