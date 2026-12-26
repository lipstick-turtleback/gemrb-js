// SPDX-License-Identifier: GPL-2.0-or-later
// A synthetic CRE V2.2 (IWD2) and the six spell lists it resolves through, shared by the reader
// and writer pins.
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE_IWD2_SPELL_DOMAIN, IE_IWD2_SPELL_WIZARD } from "../src/core/Spellbook.js";
import { CRE_V2_2 } from "../src/plugins/CREImporter/CREImporter.js";

/** A body offset from the spec page, as a file offset. */
const at = (bodyOffset) => bodyOffset + 8;

export function buildIwd2Cre() {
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
	let data = 1582; // the pages follow the fixed part, as GetStoredFileSize lays them out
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
	return bytes.slice(0, data);
}

/** listspll: bard…wizard levels, then the resref; listdomn: one kit column (0x8000 → 0). */
export function services() {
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
		hasFeature: (f) => f === GFFlags.HAS_SPELLLIST || f === GFFlags.SOUNDFOLDERS,
		gameData: { loadTable: (name) => tables[name] ?? null },
		getString: () => "",
	};
}
