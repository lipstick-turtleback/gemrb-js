// SPDX-License-Identifier: GPL-2.0-or-later
// Byte-exact pins for the CRE V1.0/V1.1 layout, its quirks and the
// serialize(parse(x)) === x contract (docs/engine/mechanics/resources/cre-v1.md).
// The fixture writes every field at the page's documented offset by hand.
import assert from "node:assert/strict";
import test from "node:test";
import {
	CRE_EFFECT_V1_SIZE,
	CRE_EFFECT_V2_SIZE,
	parseCre,
	serializeCre,
} from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";

class Bytes {
	constructor(size) {
		this.data = new Uint8Array(size);
		this.dv = new DataView(this.data.buffer);
	}
	u8(at, v) {
		this.dv.setUint8(at, v);
		return this;
	}
	u16(at, v) {
		this.dv.setUint16(at, v, true);
		return this;
	}
	i16(at, v) {
		this.dv.setInt16(at, v, true);
		return this;
	}
	u32(at, v) {
		this.dv.setUint32(at, v, true);
		return this;
	}
	str(at, v, n) {
		for (let i = 0; i < n; i++) this.data[at + i] = i < v.length ? v.charCodeAt(i) : 0;
		return this;
	}
}

/**
 * A synthetic CRE with one record in every section. `v11` selects the 264-byte
 * effect stride (TotSCEFF = 1) and section order is the real-data one
 * (known, memorization, memorized, items, effects, itemSlots) — not table order.
 */
function cre(v11) {
	const effStride = v11 ? CRE_EFFECT_V2_SIZE : CRE_EFFECT_V1_SIZE;
	const sizes = {
		known: 12,
		memorization: 16,
		memorized: 12,
		items: 20,
		effects: effStride,
		itemSlots: 80,
	};
	const order = ["known", "memorization", "memorized", "items", "effects", "itemSlots"];
	const offsets = {};
	let at = 0x2d4;
	for (const kind of order) {
		offsets[kind] = at;
		at += sizes[kind];
	}
	const w = new Bytes(at);
	w.str(0, "CRE V1.0", 8);
	w.u32(0x08, 1201).u32(0x0c, 0xffffffff).u32(0x10, 0x0001);
	w.u32(0x14, 0xfffffc18).u32(0x18, 500).u32(0x1c, 12).u32(0x20, 0x800);
	w.i16(0x24, 5).u16(0x26, 44).u32(0x28, 0x1234);
	for (let i = 0; i < 7; i++) w.u8(0x2c + i, 60 + i);
	w.u8(0x33, v11 ? 1 : 0)
		.str(0x34, "PORTSM", 8)
		.str(0x3c, "PORTLG", 8);
	w.u8(0x44, 250).u8(0x45, 12); // reputation is an unsigned ieByte (0xfa = 250, not −6)
	w.i16(0x46, 0x1111).i16(0x48, -3); // 0x46 is the discarded last-computed AC, 0x48 the natural AC
	for (let i = 0; i < 4; i++) w.i16(0x4a + i * 2, -i - 1);
	w.u8(0x52, 0xce).u8(0x53, 3); // THAC0 and APR are signed bytes
	for (let i = 0; i < 5; i++) w.u8(0x54 + i, 10 + i);
	for (let i = 0; i < 11; i++) w.u8(0x59 + i, 20 + i);
	for (let i = 0; i < 9; i++) w.u8(0x64 + i, i + 1);
	w.u8(0x6d, 200); // luck, ieByteSigned
	for (let i = 0; i < 20; i++) w.u8(0x6e + i, i);
	w.u8(0x82, 7).u8(0x83, 9); // turn undead 0x82, tracking 0x83
	for (let i = 0; i < 32; i++) w.u8(0x84 + i, 0x5a);
	for (let i = 0; i < 100; i++) w.u32(0xa4 + i * 4, i === 74 ? 9999 : 0xffffffff);
	w.u8(0x234, 9).u8(0x235, 7).u8(0x236, 3).u8(0x237, 1);
	w.u8(0x238, 18).u8(0x239, 0x35).u8(0x23a, 15).u8(0x23b, 12).u8(0x23c, 17);
	w.u8(0x23d, 16).u8(0x23e, 11).u8(0x23f, 14).u8(0x240, 6).u8(0x241, 0x40);
	w.u8(0x242, 60).u8(0x243, 0x7f);
	// 0x244 is stored word-swapped: 0x0001_0000 reads as kit 1, and a stored 1
	// would read as 0x1_0000. The codec keeps the logical value and restores the swap.
	w.u32(0x244, 0x0001_0000);
	w.str(0x248, "OVERRIDE", 8).str(0x250, "CLASSSCR", 8).str(0x258, "RACESCR", 8);
	w.str(0x260, "GENSCR", 8).str(0x268, "DEFSCR", 8);
	w.u8(0x270, 130).u8(0x271, 5).u8(0x272, 3).u8(0x273, 2).u8(0x274, 1).u8(0x275, 2);
	for (let i = 0; i < 5; i++) w.u8(0x276 + i, 0x11 + i);
	w.u8(0x27b, 0x11).u16(0x27c, 0xbeef).u16(0x27e, 0x0bad);
	w.str(0x280, "MONTARON", 32);
	w.u32(0x2a0, offsets.known).u32(0x2a4, 1);
	w.u32(0x2a8, offsets.memorization).u32(0x2ac, 1);
	w.u32(0x2b0, offsets.memorized).u32(0x2b4, 1);
	w.u32(0x2b8, offsets.itemSlots);
	w.u32(0x2bc, offsets.items).u32(0x2c0, 1);
	w.u32(0x2c4, offsets.effects).u32(0x2c8, 1);
	w.str(0x2cc, "MONTDLG", 8);
	w.str(offsets.known, "SPWI112", 8)
		.u16(offsets.known + 8, 0)
		.u16(offsets.known + 10, 1);
	w.u16(offsets.memorization, 0)
		.u16(offsets.memorization + 2, 4)
		.u16(offsets.memorization + 4, 5);
	w.u16(offsets.memorization + 6, 1)
		.u32(offsets.memorization + 8, 0)
		.u32(offsets.memorization + 12, 1);
	w.str(offsets.memorized, "SPWI112", 8).u32(offsets.memorized + 8, 0x10000);
	w.u16(offsets.itemSlots, 0xffff)
		.u16(offsets.itemSlots + 0x4c, 1000)
		.u16(offsets.itemSlots + 0x4e, 0);
	w.str(offsets.items, "SW1H01", 8)
		.u16(offsets.items + 8, 2)
		.u16(offsets.items + 10, 3);
	w.u16(offsets.items + 12, 0)
		.u16(offsets.items + 14, 0)
		.u32(offsets.items + 16, 0b1011);
	if (v11) w.str(offsets.effects, "EFF V2.0", 8);
	else w.str(offsets.effects, "EFF V1.0", 8);
	w.u32(offsets.effects + 0x20, 0xdeadbeef);
	return { bytes: w.data, offsets, effStride };
}

test("CRE V1.0 header: strrefs, stats, kit swap and script order sit at their documented offsets", () => {
	const { bytes } = cre(true);
	const c = parseCre({ name: "MONTARON", bytes });
	assert.deepEqual(
		[c.longStrRef, c.shortStrRef, c.flags],
		[1201, 0xffffffff, 1],
		"0x08 / 0x0c / 0x10",
	);
	assert.deepEqual([c.xpValue, c.xp, c.gold, c.state], [0xfffffc18, 500, 12, 0x800], "0x14–0x20");
	assert.deepEqual(
		[c.hp, c.maxHp, c.animId],
		[5, 44, 0x1234],
		"0x24 signed HP, 0x26 max, 0x28 anim",
	);
	assert.deepEqual([...c.colors], [60, 61, 62, 63, 64, 65, 66], "0x2c seven colour bytes");
	assert.deepEqual(
		[c.totSceff, c.smallPortrait, c.largePortrait],
		[1, "PORTSM", "PORTLG"],
		"0x33 TotSCEFF, 0x34/0x3c portraits",
	);
	assert.deepEqual(
		[c.reputation, c.hideInShadows],
		[250, 12],
		"0x44 reputation is unsigned (0xfa = 250)",
	);
	assert.deepEqual(
		[c.effectiveAc, c.naturalAc, c.acMods],
		[0x1111, -3, [-1, -2, -3, -4]],
		"0x46 last-computed AC is read and discarded, 0x48 is the natural AC",
	);
	assert.deepEqual([c.thac0, c.numAttacks], [-50, 3], "0x52/0x53 are signed bytes");
	assert.deepEqual(c.saves, [10, 11, 12, 13, 14], "0x54 five saves");
	assert.deepEqual(
		[...c.resistances],
		[20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30],
		"0x59 eleven resistances",
	);
	assert.deepEqual(
		[...c.skills],
		[1, 2, 3, 4, 5, 6, 7, 8, 9, -56],
		"0x64 nine skills + signed luck",
	);
	assert.deepEqual(
		[...c.proficiencies],
		Array.from({ length: 20 }, (_, i) => i),
		"0x6e 20 proficiency bytes",
	);
	assert.deepEqual(
		[c.turnUndead, c.tracking],
		[7, 9],
		"0x82 turn undead, 0x83 tracking (GemRB's 21st prof read absorbs 0x82)",
	);
	assert.equal(c.strrefs[74], 9999, "0xa4 strref block: slot 74");
	assert.deepEqual(
		[c.level, c.level2, c.level3, c.sexByte],
		[9, 7, 3, 1],
		"0x234 levels, 0x237 sex byte",
	);
	assert.deepEqual(
		[
			c.strength,
			c.strengthExtra,
			c.intelligence,
			c.wisdom,
			c.dexterity,
			c.constitution,
			c.charisma,
		],
		[18, 0x35, 15, 12, 17, 16, 11],
		"0x238 ability scores",
	);
	assert.deepEqual(
		[c.morale, c.moraleBreak, c.racialEnemy, c.moraleRecovery, c.mageSpecByte],
		[14, 6, 0x40, 60, 0x7f],
		"0x23f–0x243",
	);
	assert.equal(c.kit, 1, "0x244 word swap: 0x0001_0000 reads as kit 1 (CREImporter.cpp:1360–1361)");
	assert.deepEqual(
		[c.scripts[0], c.scripts[1], c.scripts[2], c.scripts[3], c.scripts[4]],
		["OVERRIDE", "CLASSSCR", "RACESCR", "GENSCR", "DEFSCR"],
		"0x248: Override, Class, Race, General, Default",
	);
	assert.deepEqual(
		[c.ea, c.general, c.race, c.class, c.specific, c.sex],
		[130, 5, 3, 2, 1, 2],
		"0x270 six IDS bytes",
	);
	assert.deepEqual(
		[...c.specialCases],
		[0x11, 0x12, 0x13, 0x14, 0x15],
		"0x276 five SpecialCase bytes",
	);
	assert.deepEqual(
		[c.alignment, c.globalId, c.localId],
		[0x11, 0xbeef, 0x0bad],
		"0x27b alignment, 0x27c/0x27e word IDs",
	);
	assert.equal(c.scriptName, "MONTARON", "0x280 script name");
	assert.equal(c.dialogResRef, "MONTDLG", "0x2cc dialog resref");
});

test("CRE section strides and the round-trip contract hold for V1.0 and V1.1", () => {
	for (const v11 of [false, true]) {
		const { bytes, offsets, effStride } = cre(v11);
		const c = parseCre({ name: "CRE", bytes });
		assert.equal(effStride, v11 ? 264 : 48, "TotSCEFF 1 → 264-byte effects, 0 → 48-byte");
		assert.deepEqual(
			c.layout,
			["known", "memorization", "memorized", "items", "effects", "itemSlots"],
			"decoded layout order",
		);
		assert.deepEqual(
			c.knownSpells,
			[{ resRef: "SPWI112", level: 0, type: 1 }],
			"known spell stride 12",
		);
		assert.deepEqual(
			c.spellPages,
			[{ level: 0, slotCount: 4, afterEffects: 5, type: 1, memorizedIndex: 0, memorizedCount: 1 }],
			"memorization page stride 16",
		);
		assert.deepEqual(
			c.memorizedSpells,
			[{ resRef: "SPWI112", flags: 0x10000 }],
			"memorized stride 12",
		);
		assert.deepEqual(
			[c.items[0].resRef, c.items[0].expiredDays, c.items[0].charge1, c.items[0].flags],
			["SW1H01", 2, 3, 0b1011],
			"item stride 20",
		);
		assert.deepEqual(
			[c.itemSlots[0], c.itemSlots[38], c.itemSlots[39]],
			[0xffff, 1000, 0],
			"38 slots + equipped slot + header word",
		);
		assert.equal(c.effects[0].bytes.length, effStride, "effect entry stride");
		assert.equal(c.effects[0].version, v11 ? 2 : 1);
		assert.equal(c.effects[0].bytes[0x20], 0xef, "the effect body is kept verbatim");
		const out = serializeCre(parseCre({ name: "CRE", bytes }));
		assert.equal(out.length, bytes.length, "same length");
		assert.deepEqual([...out], [...bytes], "serialize(parse(x)) is byte-identical");
		assert.equal(offsets.items, 0x2d4 + 12 + 16 + 12, "sections start at 0x2d4 and are contiguous");
	}
});

test("unsupported CRE signatures are refused instead of half-decoded", () => {
	// V1.2 is decoded since EE-RES-1 (docs/tests/resources/cre-v1-2.test.js), V2.2 since
	// PST-SAVE-2 (packages/engine/test/r2188-cre-v2-2-reader.test.js)
	for (const sig of ["CRE V9.0", "CHR     "]) {
		const bytes = new Uint8Array(0x2d4);
		bytes.set(new TextEncoder().encode(sig));
		assert.throws(() => parseCre({ name: sig, bytes }), /Unsupported CRE version/, sig);
	}
});

test("the BG2 demo's 3155 CREs: every record parses and only three lose a padded space", {
	skip: process.env.GRB_TEST_DATA !== "1" ? "set GRB_TEST_DATA=1 for the classic BG2 demo" : false,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { openBifArchive } = await import(
		"../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js"
	);
	const { parseChitinKey, splitLocator } = await import(
		"../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js"
	);
	const { fileURLToPath } = await import("node:url");
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url)),
	);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const groups = new Map();
	for (const row of key.resources.values()) {
		if (row.type !== 0x3f1) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!groups.has(bifIndex)) groups.set(bifIndex, []);
		groups.get(bifIndex).push(row);
	}
	const seen = { files: 0, exact: 0, padded: 0, creatureBif: 0 };
	const padded = [];
	for (const [index, rows] of groups) {
		const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
		try {
			for (const { resRef, locator } of rows) {
				const bytes = await archive.getEntry(locator);
				seen.files++;
				if (key.bifs[index].name === "data/Creature.bif") seen.creatureBif++;
				const out = serializeCre(parseCre({ name: resRef, bytes }));
				if (out.length === bytes.length && out.every((b, i) => b === bytes[i])) {
					seen.exact++;
					continue;
				}
				let padding = out.length === bytes.length;
				for (let i = 0; padding && i < bytes.length; i++) {
					if (out[i] !== bytes[i] && !(bytes[i] === 0x20 && out[i] === 0x00)) padding = false;
				}
				assert.ok(padding, `${resRef}: round-trip changed more than a trimmed space`);
				seen.padded++;
				padded.push(resRef);
			}
		} finally {
			await archive.close();
		}
	}
	assert.deepEqual(seen, { files: 3155, exact: 3152, padded: 3, creatureBif: 3154 });
	assert.deepEqual(padded.sort(), ["GNOLLSU", "PPSHAD01", "SEVPAT02"]);
});
