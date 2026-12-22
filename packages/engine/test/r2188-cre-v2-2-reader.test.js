// SPDX-License-Identifier: GPL-2.0-or-later
// PST-SAVE-2 (reader half): IWD2's CRE V2.2 is decoded as GetActorIWD2 reads it
// (CREImporter.cpp:1463–1681) — the body offsets of docs/engine/mechanics/resources/cre-v2-2.md
// (each +8 for the signature), the 72 + 3 spell pages through GetIWD2Spellpage (:1401–1461) and
// ResolveSpellIndex (:241–328), the 50-slot inventory (:902), and none of the BG-only rules.
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "../src/core/globals.js";
import {
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_WIZARD,
} from "../src/core/Spellbook.js";
import { ByteWriter, writeFixed } from "../src/core/Streams/ByteWriter.js";
import { IE } from "../src/includes/ie_stats.js";
import {
	CRE_V2_2,
	importCharacter,
	importCreature,
	initSpellbook,
	parseCre,
	releaseMemoryCRE,
	resolveSpellIndex,
} from "../src/plugins/CREImporter/CREImporter.js";

/** A body offset from the spec page, as a file offset. */
const at = (bodyOffset) => bodyOffset + 8;

function buildIwd2Cre() {
	const bytes = new Uint8Array(2400);
	const dv = new DataView(bytes.buffer);
	const u8 = (o, v) => dv.setUint8(o, v);
	const u16 = (o, v) => dv.setUint16(o, v, true);
	const u32 = (o, v) => dv.setUint32(o, v >>> 0, true);
	const str = (o, s) => {
		for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i);
	};
	str(0, CRE_V2_2);
	u32(8 + 12, 777); // XP value (body 12): kept aside, IE_XPVALUE untouched (:830–836)
	u16(8 + 28, 30); // hp
	u16(8 + 30, 30); // max hp
	u8(at(60), 7); // reputation
	u8(at(61), 3); // hide in shadows, first read
	u8(at(73), 3); // attacks: stored as is, BG would fold 3 → 6
	u8(at(74), 0xfe); // fortitude −2
	u8(at(130), 9); // level sum
	u8(at(131), 4); // barbarian
	u8(at(141), 5); // mage
	u32(at(164), 1234); // strref 0
	u32(at(164 + 63 * 4), 4321); // strref 63, the last stored
	str(at(420), "SPECS"); // SCR_SPECIFICS
	u32(at(440), 0x80000001); // feats 1
	u8(at(528 + 6), 9); // hide skill — the second read wins
	u8(at(594), 11); // CR
	u8(at(606), 18); // STR
	u8(at(614), 2); // morale recovery ×60
	u32(at(616), 0x00008000); // kit, first cleric kit; BG's swap would give 0x80000000
	u8(at(892), 128); // EA
	u8(at(894), 1); // race
	u8(at(895), 3); // class
	u8(at(897), 2); // sex
	str(at(908), "IWDNPC"); // script name
	// section table at body 946 (file 954)
	const table = at(946);
	let data = 1600;
	const pages = new Map([
		[IE_IWD2_SPELL_WIZARD * 9, { entries: [[0, 2, 1]], slots: [3, 4] }],
		[IE_IWD2_SPELL_DOMAIN * 9, { entries: [[1, 1, 0]], slots: [5, 6] }],
	]);
	const writePage = (page) => {
		const start = data;
		for (const [index, total, memo] of page?.entries ?? []) {
			u32(data, index);
			u32(data + 4, total);
			u32(data + 8, memo);
			data += 16;
		}
		u32(data, page?.slots[0] ?? 0);
		u32(data + 4, page?.slots[1] ?? 0);
		data += 8;
		return start;
	};
	for (let i = 0; i < 72; i++) {
		const page = pages.get(i);
		const offset = writePage(page);
		const count = page?.entries.length ?? 0;
		const offSlot = i < 63 ? table + i * 4 : table + 504 + (i - 63) * 4;
		const cntSlot = i < 63 ? table + 252 + i * 4 : table + 540 + (i - 63) * 4;
		u32(offSlot, offset);
		u32(cntSlot, count);
	}
	u32(at(1522), writePage({ entries: [[1, 1, 1]], slots: [0, 0] })); // innate
	u32(at(1526), 1);
	u32(at(1530), writePage(null)); // song
	u32(at(1538), writePage(null)); // shape
	const slots = data;
	for (let i = 0; i < 52; i++) u16(slots + i * 2, 0xffff);
	u16(slots + 49 * 2, 0); // the 50th slot holds item 0 — V1.0's 38 would never reach it
	u16(slots + 50 * 2, 4); // equipped slot: weapon set 2, stored doubled (:1110–1113)
	data += 104;
	u32(at(1546), slots);
	u32(at(1550), data);
	u32(at(1554), 1);
	str(data, "SW1H01");
	data += 20;
	u32(at(1558), data);
	u32(at(1562), 0);
	str(at(1566), "IWDDLG");
	return bytes;
}

/** listspll: bard…wizard levels, then the resref; listdomn: one kit column (0x8000 → 0). */
function services() {
	const table = (rows) => ({
		getColumnCount: () => rows[0]?.length ?? 0,
		getRowCount: () => rows.length,
		queryField: (r, c) => String(rows[r][c]),
		queryFieldSigned: (r, c) => Number(rows[r][c]),
	});
	const tables = {
		listinnt: table([["SPIN101"], ["SPIN102"]]),
		listsong: table([]),
		listshap: table([]),
		listspll: table([
			[0, 0, 0, 0, 0, 0, 1, "SPWI101"],
			[0, 1, 0, 0, 0, 0, 0, "SPPR101"],
		]),
		listmage: table([[0, "SPWI101"]]),
		listdomn: table([[1, "SPPR101"]]),
	};
	return {
		hasFeature: (f) => f === GFFlags.HAS_SPELLLIST,
		gameData: { loadTable: (name) => tables[name] ?? null },
		getString: () => "",
	};
}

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
	w.u32(0x21c).u32(0);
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
	writeFixed(w, "MALE1", 32);
	w.resRef("SNDSET");
	const header = w.build();
	const cre = buildIwd2Cre();
	const bytes = new Uint8Array(0x21c + cre.length);
	bytes.set(header);
	bytes.set(cre, 0x21c);
	const stats = importCharacter({ name: "x.chr", bytes }, services(), 1).PCStats;
	assert.deepEqual([...stats.QuickWeaponSlots].slice(0, 8), [10, 11, 12, 13, 14, 15, 16, 17]);
	assert.deepEqual([...stats.QuickItemSlots].slice(0, 3), [30, 31, 32]);
	assert.deepEqual(stats.QuickSpells.slice(0, 3), ["SPWI101", "SPIN101", "SPSO101"]);
	assert.deepEqual([...stats.QuickSpellBookType].slice(0, 3), [6, 0xff, 0xfe]);
	assert.deepEqual([...stats.QSlots].slice(3, 12), [50, 51, 52, 53, 54, 55, 56, 57, 58]);
	assert.equal(stats.SoundFolder, "MALE1");
	assert.equal(stats.SoundSet, "SNDSET");
	releaseMemoryCRE();
});
