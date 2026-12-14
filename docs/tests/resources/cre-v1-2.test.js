// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/resources/cre-v1-2.md: PST's CRE V1.2 header (GetActorPST,
// CREImporter.cpp:934–1086), its writer (PutActorPST :2314–2359, PutHeader's V1_2 branches), and
// PST:EE's four "CRE V1.1" creatures read through it (EE-RES-1, NearInfinity CreResource.java).
import assert from "node:assert/strict";
import test from "node:test";
import { UnsupportedFormatError } from "../../../packages/engine/src/core/errors.js";
import { CREVersion } from "../../../packages/engine/src/core/versions.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import {
	CRE_V1_1_PSTEE,
	CRE_V1_2,
	CRE_V1_2_FIXED_SIZE,
	creVersionFromSignature,
	exportCreature,
	importCreature,
	parseCre,
	serializeCre,
} from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";

/** A V1.2 file with a sentinel in every PST-only field, at IESDP cre_v1.2 offsets. */
function buildV12(signature = CRE_V1_2, slots = 46) {
	const size = CRE_V1_2_FIXED_SIZE + (slots + 2) * 2;
	const b = new Uint8Array(size);
	const d = new DataView(b.buffer);
	b.set(new TextEncoder().encode(signature), 0);
	d.setUint16(0x24, 40, true); // max hp
	b.set([1, 2, 3, 4, 5, 6, 7], 0x2c); // the BG1 colour bytes PST keeps aside
	b[0x64] = 9; // first skill byte: IE_FREESLOTS in PST, IE_DETECTILLUSIONS in BG
	d.setUint32(0x244, 0x00010002, true); // kit, stored unswapped in PST
	b.set(new TextEncoder().encode("PSTSCR"), 0x248);
	d.setUint32(0x29c, 1234, true); // IE_XP_MAGE
	d.setUint32(0x2a0, 5678, true); // IE_XP_THIEF
	d.setUint16(0x2a4, 11, true); // IE_INTERNAL_0
	d.setUint16(0x2b6, 20, true); // IE_INTERNAL_9
	d.setInt8(0x2b8, -3); // good
	d.setInt8(0x2bb, 4); // murder
	b.set(new TextEncoder().encode("KILL ME"), 0x2bc); // KillVar, whitespace dropped by MakeVariable
	b[0x2dc] = 7; // IE_DIALOGRANGE
	b[0x2dd] = 3; // personal space
	b[0x2df] = 5; // IE_COLORCOUNT
	d.setUint32(0x2e0, 0x1a0, true); // AppearanceFlags
	for (let i = 0; i < 7; i++) d.setUint16(0x2e4 + i * 2, 100 + i, true); // colour words
	b[0x311] = 2; // IE_SPECIES
	b[0x312] = 3; // IE_TEAM
	b[0x313] = 4; // IE_FACTION
	b[0x314] = 128; // IE_EA
	b[0x319] = 1; // IE_SEX
	b.set(new TextEncoder().encode("Dakkon"), 0x324);
	// section table at 0x344: no spells, slots right after the header, no items or effects
	d.setUint32(0x35c, CRE_V1_2_FIXED_SIZE, true);
	b.set(new TextEncoder().encode("DDAKKON"), 0x370);
	for (let i = 0; i < slots; i++) d.setUint16(CRE_V1_2_FIXED_SIZE + i * 2, 0xffff, true);
	d.setInt16(CRE_V1_2_FIXED_SIZE + slots * 2, 1000, true); // fist equipped
	return b;
}

test("CRE V1.2: the PST header decodes at IESDP's offsets and round-trips byte-exact", () => {
	const bytes = buildV12();
	const cre = parseCre({ name: "DAKKON", bytes });
	assert.equal(cre.version, CRE_V1_2);
	assert.equal(cre.kit, 0x00010002, "PST reads the kit as stored (CREImporter.cpp:1007)");
	assert.equal(cre.scripts[0], "PSTSCR");
	assert.equal(cre.pst.xpMage, 1234);
	assert.deepEqual(cre.pst.deathCounters, [-3, 0, 0, 4]);
	assert.equal(cre.pst.killVar, "KILL ME");
	assert.equal(cre.pst.species, 2);
	assert.equal(cre.ea, 128, "0x314, the same tail as BG from here");
	assert.equal(cre.scriptName, "Dakkon");
	assert.equal(cre.dialogResRef, "DDAKKON", "dialog at 0x370");
	assert.equal(cre.itemSlots.length, 48, "46 slots + equipped slot and header");
	assert.deepEqual([...serializeCre(cre)], [...bytes]);
});

test("CRE V1.2: the actor gets PST's stats, not BG's, from the same bytes", () => {
	const actor = importCreature(parseCre({ name: "DAKKON", bytes: buildV12() }), {});
	const base = actor.BaseStats;
	assert.equal(actor.creVersion, CREVersion.V1_2);
	assert.equal(base[IE.IE_FREESLOTS], 9, ":970");
	assert.equal(base[IE.IE_KIT], 0x00010002);
	assert.equal(base[IE.IE_XP_MAGE], 1234);
	assert.equal(base[IE.IE_XP_THIEF], 5678);
	assert.equal(base[IE.IE_INTERNAL_0], 11);
	assert.equal(base[IE.IE_INTERNAL_0 + 9], 20);
	assert.deepEqual(actor.DeathCounters, [-3, 0, 0, 4]);
	assert.equal(actor.KillVar, "KILLME", "MakeVariable drops whitespace (:1069)");
	assert.equal(base[IE.IE_DIALOGRANGE], 7, "PST's range replaces the voodoo constant");
	assert.equal(actor.AppearanceFlags, 0x1a0);
	// seven colour words into IE_COLORS, IE_COLORCOUNT (= IE_COLORS+6) kept (:1037–1046)
	for (let i = 0; i < 6; i++) assert.equal(base[IE.IE_COLORS + i], 100 + i);
	assert.equal(base[IE.IE_COLORCOUNT], 5);
	assert.equal(base[IE.IE_SPECIES], 2);
	assert.equal(base[IE.IE_TEAM], 3);
	assert.equal(base[IE.IE_FACTION], 4);
	assert.equal(actor.inventory.getSlotCount?.() ?? actor.inventory.Slots?.length, 47, "46 + fist");
});

test("CRE V1.2: the writer is PutActorPST, and its output reads back to the same actor", () => {
	const actor = importCreature(parseCre({ name: "DAKKON", bytes: buildV12() }), {});
	const out = serializeCre(exportCreature(actor, {}));
	const back = parseCre({ name: "DAKKON", bytes: out });
	assert.equal(back.version, CRE_V1_2, "signature CRE V1.2 (:2015–2020)");
	assert.equal(out.length, CRE_V1_2_FIXED_SIZE + 48 * 2);
	assert.deepEqual(back.colors, [1, 2, 3, 4, 5, 6, 7], "the kept BG1 bytes go back (:2039–2044)");
	assert.equal(back.skills[0], 9, "IE_FREESLOTS at the first skill byte (:2122–2124)");
	assert.equal(back.kit, 0x00010002, "no word swap (:2263–2265)");
	assert.equal(back.pst.colors[6], 0, "the seventh word is written as 0 (:2334–2337)");
	assert.equal(back.pst.colorCount, 5);
	assert.equal(back.pst.killVar, "KILLME");
	assert.equal(back.pst.overlaySize, 0, "a fresh writer's OverlayMemorySize");
	assert.equal(back.pst.team, 3);
	assert.equal(back.totSceff, 0, "V1.2 writes V1 effects (:1841–1844)");
	assert.equal(back.dialogResRef, "DDAKKON");
});

test("PST:EE's CRE V1.1: V1.2's header, 38 item slots, written back as it came", () => {
	const bytes = buildV12(CRE_V1_1_PSTEE, 38);
	const cre = parseCre({ name: "ARMOIRE", bytes });
	assert.equal(cre.itemSlots.length, 40);
	assert.deepEqual([...serializeCre(cre)], [...bytes]);
	assert.equal(creVersionFromSignature(CRE_V1_1_PSTEE, 1), CREVersion.V1_2);
	const actor = importCreature(cre, {});
	assert.equal(actor.BaseStats[IE.IE_TEAM], 3);
	const out = serializeCre(exportCreature(actor, {}));
	assert.equal(new TextDecoder().decode(out.subarray(0, 8)), CRE_V1_1_PSTEE);
	assert.equal(out.length, bytes.length);
});

test("a V1.2 record without its PST fields is refused, not written with BG's tail", () => {
	const cre = parseCre({ name: "DAKKON", bytes: buildV12() });
	cre.pst = null;
	assert.throws(() => serializeCre(cre), /without its PST fields/);
	const v22 = new Uint8Array(0x378);
	v22.set(new TextEncoder().encode("CRE V2.2"));
	assert.throws(() => parseCre({ name: "IWD2", bytes: v22 }), UnsupportedFormatError);
});
