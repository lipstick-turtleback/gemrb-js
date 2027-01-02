// SPDX-License-Identifier: GPL-2.0-or-later
// PST-SAVE-2 (reader half): IWD2's CRE V2.2 is decoded as GetActorIWD2 reads it
// (CREImporter.cpp:1467–1685) — the body offsets of packages/engine-docs/mechanics/resources/cre-v2-2.md
// (each +8 for the signature), the 72 + 3 spell pages through GetIWD2Spellpage (:1401–1461) and
// ResolveSpellIndex (:241–328), the 50-slot inventory (:902), and none of the BG-only rules.
import assert from "node:assert/strict";
import test from "node:test";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { ByteWriter, writeFixed } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_WIZARD,
} from "../src/core/Spellbook.js";
import {
	CRE_V2_2,
	importCharacter,
	importCreature,
	initSpellbook,
	parseCre,
	releaseMemoryCRE,
	resolveSpellIndex,
} from "../src/plugins/CREImporter/CREImporter.js";
import { buildIwd2Cre, services } from "./iwd2-cre-fixture.js";

test("PST-SAVE-2: parseCre reads CRE V2.2 from the oracle's offsets", () => {
	const cre = parseCre({ name: "IWD2.CRE", bytes: buildIwd2Cre() });
	assert.equal(cre.version, CRE_V2_2);
	assert.equal(cre.kit, 0x8000, "no kit word swap (:1571–1572)");
	assert.equal(cre.strrefs[0], 1234);
	assert.equal(cre.strrefs[63], 4321);
	assert.equal(cre.scriptName, "IWDNPC");
	assert.equal(cre.dialogResRef, "IWDDLG", "ReadDialog lands at body 1566");
	assert.equal(cre.items.length, 1);
	assert.equal(cre.items[0].resRef, "SW1H01");
	assert.equal(cre.itemSlots.length, 52, "50 slots + equipped slot and header (:902)");
	assert.equal(cre.iwd2.pages.length, 75, "72 class pages, then innate, song and shape");
});

test("PST-SAVE-2: importCreature applies GetActorIWD2 and skips the BG rules", () => {
	releaseMemoryCRE();
	const svc = services();
	// no initSpellbook here: the import has to load the lists itself, as :424–426 does
	const actor = importCreature(parseCre({ name: "IWD2.CRE", bytes: buildIwd2Cre() }), svc);
	const base = actor.BaseStats;
	assert.equal(base[IE.IE_REPUTATION], 7);
	assert.equal(base[IE.IE_HIDEINSHADOWS], 9, "the skill byte overwrites the 61 byte");
	assert.equal(base[IE.IE_NUMBEROFATTACKS], 3, "no ×2/−11 APR fold in V2.2");
	assert.equal(base[IE.IE_SAVEVSDEATH] | 0, -2, "fortitude is signed");
	assert.equal(base[IE.IE_CLASSLEVELSUM], 9);
	assert.equal(base[IE.IE_LEVELBARBARIAN], 4);
	assert.equal(base[IE.IE_LEVELMAGE], 5);
	assert.equal(base[IE.IE_FEATS1], 0x80000001);
	assert.equal(base[IE.IE_CR], 11);
	assert.equal(base[IE.IE_STR], 18);
	assert.equal(base[IE.IE_STREXTRA], 0, "no STREXTRA in V2.2");
	assert.equal(base[IE.IE_MORALERECOVERYTIME], 120, "×60 (:1569)");
	assert.equal(base[IE.IE_KIT], 0x8000);
	// IE_CR is IE_XPVALUE's stat (ie_stats.h: "replaces IE_XPVALUE"): the 777 dword never lands there
	assert.equal(IE.IE_CR, IE.IE_XPVALUE);
	assert.equal(base[IE.IE_XPVALUE], 11, "the stat holds the CR, not the header dword (:830–836)");
	assert.equal(actor.ignoredFields.iwd2XPValue, 777);
	assert.equal(base[IE.IE_EA], 128);
	assert.equal(base[IE.IE_CLASS], 3);
	assert.equal(actor.StrRefs[0], 1234);
	assert.equal(actor.SmallPortrait, "", "no NONE fill for V2.2 (:879–884)");
	assert.equal(actor.inventory.getSlotItem(50)?.ItemResRef, "SW1H01", "the 50th slot is read");
	assert.equal(actor.inventory.getEquipped(), 2, "a stored weapon-set slot of 4 is halved");

	const wizard = actor.spellbook.getSpellMemorization(IE_IWD2_SPELL_WIZARD, 0);
	assert.deepEqual(
		wizard.knownSpells.map((s) => s.SpellResRef),
		["SPWI101"],
	);
	assert.deepEqual(
		wizard.memorizedSpells.map((s) => [s.SpellResRef, s.Flags]),
		[
			["SPWI101", 1],
			["SPWI101", 0],
		],
		"one ready, one spent of two (:1427–1444)",
	);
	assert.equal(wizard.SlotCount, 3);
	assert.equal(wizard.SlotCountWithBonus, 4, "V2.2 keeps the bonus count (:1452–1457)");
	const domain = actor.spellbook.getSpellMemorization(IE_IWD2_SPELL_DOMAIN, 0);
	assert.deepEqual(
		domain.knownSpells.map((s) => s.SpellResRef),
		["SPPR101"],
	);
	assert.equal(domain.SlotCount, 1, "a listed domain page has one slot (:1446–1451)");
	assert.equal(domain.SlotCountWithBonus, 1);
	const innate = actor.spellbook.getSpellMemorization(IE_IWD2_SPELL_INNATE, 0);
	assert.deepEqual(
		innate.knownSpells.map((s) => s.SpellResRef),
		["SPIN102"],
	);
	releaseMemoryCRE();
});

test("PST-SAVE-2: ResolveSpellIndex falls back and refuses out-of-range indices", () => {
	releaseMemoryCRE();
	initSpellbook(services());
	assert.equal(resolveSpellIndex(5, 0, IE_IWD2_SPELL_INNATE, 0), "", "past listinnt (:261)");
	assert.equal(resolveSpellIndex(0, 16, IE_IWD2_SPELL_WIZARD, 0x40), "", "level ≥ 16");
	// a domain index with no domain entry retries as a wizard spell (:282–284)
	assert.equal(resolveSpellIndex(0, 0, IE_IWD2_SPELL_DOMAIN, 0x8000), "SPWI101");
	// a wizard spell at an odd level is found at its listed level (:309–322)
	assert.equal(resolveSpellIndex(0, 2, IE_IWD2_SPELL_WIZARD, 0x40), "SPWI101");
	releaseMemoryCRE();
});

test("PST-SAVE-2: a CHR V2.2 header reads IWD2's 8 + 9 quick slots (CREImporter.cpp:619–700)", () => {
	releaseMemoryCRE();
	const w = new ByteWriter();
	writeFixed(w, "CHR V2.2", 8);
	writeFixed(w, "Exported", 32);
	w.u32(0x224).u32(0);
	for (let i = 0; i < 8; i++) w.u16(10 + i);
	for (let i = 0; i < 8; i++) w.u16(20 + i);
	for (let i = 0; i < 9; i++) w.resRef(i === 0 ? "SPWI101" : "");
	for (let i = 0; i < 9; i++) w.u8(i === 0 ? 6 : 0);
	w.u8(0);
	for (let i = 0; i < 3; i++) w.u16(30 + i);
	for (let i = 0; i < 3; i++) w.u16(40 + i);
	for (let i = 0; i < 9; i++) w.resRef(i === 1 ? "SPIN101" : "");
	for (let i = 0; i < 9; i++) w.resRef(i === 2 ? "SPSO101" : "");
	for (let i = 0; i < 9; i++) w.u32(50 + i);
	w.pad(26);
	w.resRef("SNDSET"); // the game's own files have it before the folder (VOICECHR-1)
	writeFixed(w, "MALE1", 32);
	const header = w.build();
	const cre = buildIwd2Cre();
	const bytes = new Uint8Array(0x224 + cre.length);
	bytes.set(header);
	bytes.set(cre, 0x224);
	const stats = importCharacter({ name: "x.chr", bytes }, services(), 1).PCStats;
	// CHRSETS-1: the file has pairs of main hand and off hand; the off hands are kept from the fifth place on
	assert.deepEqual([...stats.QuickWeaponSlots].slice(0, 8), [10, 12, 14, 16, 11, 13, 15, 17]);
	assert.deepEqual([...stats.QuickItemSlots].slice(0, 3), [30, 31, 32]);
	assert.deepEqual(stats.QuickSpells.slice(0, 3), ["SPWI101", "SPIN101", "SPSO101"]);
	assert.deepEqual([...stats.QuickSpellBookType].slice(0, 3), [6, 0xff, 0xfe]);
	assert.deepEqual([...stats.QSlots].slice(3, 12), [50, 51, 52, 53, 54, 55, 56, 57, 58]);
	assert.equal(stats.SoundFolder, "MALE1");
	assert.equal(stats.SoundSet, "SNDSET");
	releaseMemoryCRE();
});

test("the spell lists go with their game (PLUGIN_CLEANUP, CREImporter.cpp:2797; NEXTGAME-1)", () => {
	releaseMemoryCRE();
	initSpellbook(services());
	const first = resolveSpellIndex(0, 0, IE_IWD2_SPELL_INNATE, 0);
	assert.notEqual(first, "");
	PluginMgr.Get().runCleanup();
	assert.equal(resolveSpellIndex(0, 0, IE_IWD2_SPELL_INNATE, 0), "");
});
