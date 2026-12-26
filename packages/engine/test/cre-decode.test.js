// CRE V1.0 codec tests. Synthetic fixtures prove every fixed-block field,
// the section table, layout-order preservation and the opaque effect
// entries round-trip byte-identically; the gated real-disc suite (see
// cre-real-disc.test.js) proves the same on all 3154 classic CREs.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { ByteWriter } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import {
	CRE_EMPTY_SLOT,
	CRE_FIXED_SIZE,
	CRE_ITEM_SLOTS,
	decodeCreEffect,
	importCreature,
	parseCre,
	serializeCre,
	swapKitWords,
} from "../src/plugins/CREImporter/CREImporter.js";

const UNSET = 0xffffffff;

/** Write a NUL-padded fixed field of n bytes. */
const fixed = (w, s, n) => {
	const chars = [...s];
	for (const ch of chars) w.u8(ch.charCodeAt(0));
	w.pad(n - chars.length);
};

/** Assert the writer landed on an expected offset — the builder self-checks. */
const assertAt = (w, hex) => assert.equal(w.size, hex, `builder drift at 0x${hex.toString(16)}`);

/** Build one 264 B V2 effect entry (GetEffectV20 walk). */
function effectV2({ opcode = 146, isVariable = 0, variableName = null } = {}) {
	const w = new ByteWriter();
	w.u32(0).u32(0); // 8 B signature echo
	w.u32(opcode); // 8: opcode
	w.u32(0); // 12: target
	w.u32(1); // 16: power
	w.u32(0); // 20: p1
	w.u32(0); // 24: p2
	w.u16(9); // 28: timing mode (equipped/while equipped)
	w.u16(0); // 30: unknown2
	w.u32(0xffffffff); // 32: duration
	w.u16(100); // 36: probability max
	w.u16(0); // 38: probability min
	fixed(w, "SPIN101", 8); // 40: resource
	w.u32(0); // 48: dice thrown
	w.u32(0); // 52: dice sides
	w.u32(0); // 56: saving throw type
	w.u32(0); // 60: saving throw bonus
	w.u16(isVariable); // 64: is variable
	w.u16(0); // 66: save for half
	w.u32(0); // 68: primary type
	w.u32(0); // 72: unused (GemRB "JeremyIsAnIdiot")
	w.u32(0); // 76: min affected level
	w.u32(0); // 80: max affected level
	w.u32(0); // 84: resistance
	w.u32(0).u32(0).u32(0).u32(0); // 88..100: p3..p6
	fixed(w, "", 8); // 104: resource 2
	fixed(w, "", 8); // 112: resource 3
	w.u32(1).u32(2).u32(3).u32(4); // 120..132: source/target XY
	w.u32(0); // 136: source type
	fixed(w, "MAGE01", 8); // 140: source ref
	w.u32(0); // 148: source flags
	w.u32(0); // 152: projectile
	w.u32(0xffffffff); // 156: inventory slot
	if (variableName) {
		fixed(w, variableName, 32); // 160: variable name
	} else {
		w.pad(32, 0xff); // 160: skipped when not a variable — raw garbage survives
	}
	w.u32(7); // 192: caster level
	w.u32(0); // 196: first apply
	w.u32(0); // 200: secondary type
	w.pad(60); // 204: padding
	assertAt(w, 264);
	return w.build();
}

/** Build one 48 B V1 effect entry (GetEffectV1 walk). */
function effectV1({ opcode = 146, resource = "BLUR" } = {}) {
	const w = new ByteWriter();
	w.u16(opcode); // 0
	w.u8(1); // 2: target self
	w.u8(1); // 3: power
	w.u32(0); // 4: p1
	w.u32(0); // 8: p2
	w.u8(9); // 12: timing
	w.u8(0); // 13: resistance
	w.u32(0); // 14: duration
	w.u8(100); // 18: probability max
	w.u8(0); // 19: probability min
	fixed(w, resource, 8); // 20: resource
	w.u32(0); // 28: dice thrown
	w.u32(0); // 32: dice sides
	w.u32(0); // 36: saving throw type
	w.u32(0); // 40: saving throw bonus
	w.u16(0); // 44: is variable
	w.u16(0); // 46: save for half
	assertAt(w, 48);
	return w.build();
}

const defaultSlots = () => new Array(CRE_ITEM_SLOTS).fill(CRE_EMPTY_SLOT).concat(0xffff, 0);

/**
 * Assemble a synthetic but layout-correct CRE V1.0.
 * @returns {Uint8Array}
 */
function syntheticCre({
	totSceff = 1,
	hp = -1,
	reputation = -2,
	kit = 0x40010000,
	strrefs = new Array(100).fill(UNSET),
	knownSpells = [],
	spellPages = [],
	memorizedSpells = [],
	items = [],
	effects = [],
	itemSlots = defaultSlots(),
	scriptName = "PLAYER1",
	scriptNameRaw = null,
	dialog = "NONE",
} = {}) {
	const w = new ByteWriter();
	fixed(w, "CRE V1.0", 8);
	w.u32(100); // long strref
	w.u32(UNSET); // short strref — GemRB's -1 → long fallback is engine-side
	w.u32(0); // flags
	w.u32(1000); // xp value
	w.u32(0); // xp
	w.u32(0); // gold
	w.u32(0); // state
	w.i16(hp);
	w.u16(10); // max hp
	w.u32(0x6400); // anim id (human male fighter-ish)
	fixed(w, "", 7); // colors
	w.u8(totSceff);
	fixed(w, "PPORT5L", 8);
	fixed(w, "PPORT5", 8);
	w.u8(reputation);
	w.u8(0); // hide in shadows
	w.i16(10); // natural AC
	w.i16(10); // effective AC
	for (let i = 0; i < 4; i++) w.i16(0); // AC mods
	w.u8(20); // THAC0
	w.u8(1); // num attacks
	for (let i = 0; i < 5; i++) w.u8(10); // saves
	for (let i = 0; i < 11; i++) w.u8(0); // resists
	for (let i = 0; i < 10; i++) w.u8(0); // skills + luck
	for (let i = 0; i < 20; i++) w.u8(i); // proficiencies 0x6e–0x81 (distinct to catch drift)
	w.u8(0); // turn undead
	w.u8(0); // tracking
	assertAt(w, 0x84);
	w.pad(32); // reserved
	for (const s of strrefs) w.u32(s);
	w.u8(9).u8(0).u8(0).u8(1); // levels ×3 + sex byte
	for (let i = 0; i < 10; i++) w.u8(10 + i); // stats..racial enemy
	w.u8(5); // morale recovery (byte)
	w.u8(0); // 0x243 reserved ("MageSpecUpperWorld")
	assertAt(w, 0x244);
	w.u32(swapKitWords(kit)); // stored word-swapped
	fixed(w, "OVER", 8); // scripts: override …
	fixed(w, "MAGE", 8); //   class
	fixed(w, "HUMAN", 8); //  race
	fixed(w, "GENMAGE", 8); // general
	fixed(w, "DEFALUT", 8); // default
	w.u8(2).u8(0).u8(1).u8(4).u8(1).u8(1); // EA, general, race, class, specific, sex
	w.pad(5); // special cases 0x276–0x27a
	w.u8(1); // alignment (good)
	w.u16(1); // global id
	w.u16(2); // local id
	assertAt(w, 0x280);
	if (scriptNameRaw) w.bytes(scriptNameRaw);
	else fixed(w, scriptName, 32);
	assertAt(w, 0x2a0);

	// Section table: zero-count sections share the next non-empty offset.
	const effStride = totSceff === 1 ? 264 : 48;
	const knownBytes = knownSpells.length * 12;
	const pageBytes = spellPages.length * 16;
	const memoBytes = memorizedSpells.length * 12;
	const itemBytes = items.length * 20;
	const effBytes = effects.length * effStride;
	const slotBytes = 80;
	// order: known, pages, memo, items, effects, slots
	const off = { known: CRE_FIXED_SIZE };
	off.pages = off.known + knownBytes;
	off.memo = off.pages + pageBytes;
	off.items = off.memo + memoBytes;
	off.effects = off.items + itemBytes;
	off.slots = off.effects + effBytes;
	const cur = off.slots + slotBytes;

	w.u32(off.known).u32(knownSpells.length);
	w.u32(off.pages).u32(spellPages.length);
	w.u32(off.memo).u32(memorizedSpells.length);
	w.u32(off.slots);
	w.u32(off.items).u32(items.length);
	w.u32(off.effects).u32(effects.length);
	fixed(w, dialog, 8);
	assertAt(w, CRE_FIXED_SIZE);

	for (const s of knownSpells) {
		fixed(w, s.resRef, 8);
		w.u16(s.level).u16(s.type);
	}
	for (const p of spellPages) {
		w.u16(p.level).u16(p.slotCount).u16(p.afterEffects).u16(p.type);
		w.u32(p.memorizedIndex).u32(p.memorizedCount);
	}
	for (const s of memorizedSpells) {
		fixed(w, s.resRef, 8);
		w.u32(s.flags);
	}
	for (const it of items) {
		fixed(w, it.resRef, 8);
		w.u16(it.expiredDays).u16(it.charge1).u16(it.charge2).u16(it.charge3);
		w.u32(it.flags);
	}
	for (const e of effects) w.bytes(e);
	for (const s of itemSlots) w.u16(s);
	assertAt(w, cur);
	return w.build();
}

const bytesOf = (b) => Uint8Array.from(b);
const assertIdentical = (out, src) => {
	assert.equal(out.length, src.length);
	for (let i = 0; i < src.length; i++)
		assert.equal(out[i], src[i], `byte drift at 0x${i.toString(16)}`);
};

test("synthetic full-featured CRE round-trips byte-identically", () => {
	const src = syntheticCre({
		knownSpells: [
			{ resRef: "SPWI212", level: 1, type: 1 },
			{ resRef: "SPIN101", level: 0, type: 2 },
		],
		spellPages: [
			{ level: 1, slotCount: 3, afterEffects: 4, type: 1, memorizedIndex: 0, memorizedCount: 2 },
		],
		memorizedSpells: [
			{ resRef: "SPWI212", flags: 0 },
			{ resRef: "SPWI212", flags: 0 },
		],
		items: [
			{ resRef: "MISC99", expiredDays: 0, charge1: 5, charge2: 0, charge3: 0, flags: 1 },
			{ resRef: "SW1H05", expiredDays: 0, charge1: 0, charge2: 0, charge3: 0, flags: 0 },
		],
		effects: [
			effectV2({ opcode: 146 }),
			effectV2({ opcode: 187, isVariable: 1, variableName: "CREATEDBY" }),
		],
		itemSlots: defaultSlots().map((v, i) => (i === 0 ? 0 : i === 1 ? 1 : v)),
	});
	const cre = parseCre({ name: "synthetic.cre", bytes: src });
	assertIdentical(serializeCre(cre), src);
});

test("Live BG2 CRE import restores verbal slots and normalizes unset references", () => {
	const strrefs = new Array(100).fill(UNSET);
	strrefs[Verbal.BattleCry] = 500;
	strrefs[Verbal.Bio] = 501;
	const cre = parseCre({ name: "verbal.cre", bytes: syntheticCre({ strrefs }) });
	const actor = importCreature(cre);
	assert.equal(actor.getVerbalConstant(Verbal.BattleCry), 500);
	assert.equal(actor.getVerbalConstant(Verbal.Bio), 501);
	assert.equal(actor.getVerbalConstant(Verbal.Dialog), -1);
	assert.equal(cre.strrefs[Verbal.Dialog], UNSET);
});

test("stub CRE (all sections empty) round-trips byte-identically", () => {
	const src = syntheticCre();
	const cre = parseCre({ name: "stub.cre", bytes: src });
	assert.equal(cre.knownSpells.length, 0);
	assert.equal(cre.items.length, 0);
	assert.equal(cre.effects.length, 0);
	// all empty sections share the next section's offset, like real stubs
	assertIdentical(serializeCre(cre), src);
});

test("V1 effects (totSceff=0, 48 B entries) round-trip", () => {
	const src = syntheticCre({ totSceff: 0, effects: [effectV1(), effectV1({ opcode: 179 })] });
	const cre = parseCre({ name: "v1fx.cre", bytes: src });
	assert.equal(cre.totSceff, 0);
	assert.equal(cre.effects.length, 2);
	assert.equal(cre.effects[0].version, 1);
	assertIdentical(serializeCre(cre), src);
});

test("saves, resistances and luck decode signed — negative bytes survive", () => {
	// GemRB reads this whole block ieByteSigned (CREImporter.cpp:1306–1331);
	// shipped creatures carry negative saves/resists (a 0xCE byte is −50,
	// and damageActor's resistance guard must see the sign).
	const src = Uint8Array.from(syntheticCre());
	src[0x54] = 0xf6; // save vs death −10
	src[0x59] = 0xce; // resist fire −50
	src[0x6d] = 0xf0; // luck −16
	const cre = parseCre({ name: "signed.cre", bytes: src });
	assert.equal(cre.saves[0], -10);
	assert.equal(cre.resistances[0], -50);
	assert.equal(cre.skills[9], -16);
	// re-encode writes the same bytes (writer i8 wraps like upstream)
	assertIdentical(serializeCre(cre), src);
});

test("fixed-block fields decode with correct semantics", () => {
	const nameBytes = [..."BELHIF"].map((c) => c.charCodeAt(0));
	const rawName = Uint8Array.from([...nameBytes, 0, ...new Array(24).fill(0xde), 0]);
	const src = syntheticCre({ scriptNameRaw: rawName });
	const cre = parseCre({ name: "fields.cre", bytes: src });
	assert.equal(cre.version, "CRE V1.0");
	assert.equal(cre.longStrRef, 100);
	assert.equal(cre.shortStrRef, UNSET); // the -1 → long fallback stays engine-side
	assert.equal(cre.hp, -1); // signed
	assert.equal(cre.maxHp, 10);
	assert.equal(cre.reputation, 254); // ieByte, unsigned (CREImporter.cpp:1288)
	assert.equal(cre.animId, 0x6400);
	assert.equal(cre.level, 9);
	assert.deepEqual(cre.proficiencies.slice(0, 4), [0, 1, 2, 3]);
	assert.equal(cre.alignment, 1);
	assert.equal(cre.dialogResRef, "NONE");
	// KIT is stored word-swapped; the codec normalizes and restores it.
	assert.equal(cre.kit, 0x40010000);
	assert.equal(swapKitWords(cre.kit), 0x00004001);
	// script name: NUL-truncated string, exact raw bytes kept
	assert.equal(cre.scriptName, "BELHIF");
	assertIdentical(bytesOf(cre.scriptNameRaw), rawName);
	// strref block: all unset sentinels preserved
	assert.equal(cre.strrefs[0], UNSET);
	assertIdentical(serializeCre(cre), src);
});

test("decodeCreEffect exposes V2 fields incl. conditional variable name", () => {
	const plain = decodeCreEffect(effectV2({ opcode: 146 }));
	assert.equal(plain.version, 2);
	assert.equal(plain.opcode, 146);
	assert.equal(plain.timingMode, 9);
	assert.equal(plain.duration, UNSET);
	assert.equal(plain.resource, "SPIN101");
	assert.equal(plain.sourceRef, "MAGE01");
	assert.equal(plain.inventorySlot, UNSET);
	assert.equal(plain.variableName, "");
	assertIdentical(bytesOf(plain.variableRaw), new Uint8Array(32).fill(0xff));
	assert.equal(plain.casterLevel, 7);

	const variable = decodeCreEffect(
		effectV2({ opcode: 187, isVariable: 1, variableName: "CREATEDBY" }),
	);
	assert.equal(variable.variableName, "CREATEDBY");
	// opcode 187 forces the variable even without the flag
	const forced = decodeCreEffect(effectV2({ opcode: 187 }));
	assert.notEqual(forced.variableName, ""); // raw 0xff bytes decode to text, not ""
});

test("decodeCreEffect exposes V1 fields", () => {
	const fx = decodeCreEffect(effectV1({ opcode: 179, resource: "BLUR" }));
	assert.equal(fx.version, 1);
	assert.equal(fx.opcode, 179);
	assert.equal(fx.resource, "BLUR");
	assert.equal(fx.probabilityMax, 100);
	assert.equal(fx.timingMode, 9);
	assert.throws(() => decodeCreEffect(new Uint8Array(100)), BinaryFormatError);
});

test("editing decoded fields survives a re-parse", () => {
	const src = syntheticCre({
		items: [{ resRef: "SW1H05", expiredDays: 0, charge1: 0, charge2: 0, charge3: 0, flags: 0 }],
		itemSlots: defaultSlots().map((v, i) => (i === 0 ? 0 : v)),
	});
	const cre = parseCre({ name: "edit.cre", bytes: src });
	cre.hp = 7;
	cre.gold = 1234;
	cre.items[0].flags = 1; // Identified
	cre.itemSlots[0] = 0;
	cre.knownSpells.push({ resRef: "SPWI112", level: 0, type: 1 });
	// adding a section entry shifts later sections; the writer re-lays them out.
	const out = serializeCre(cre);
	assert.ok(out.length > src.length);
	const again = parseCre({ name: "edit2.cre", bytes: out });
	assert.equal(again.hp, 7);
	assert.equal(again.gold, 1234);
	assert.equal(again.items[0].flags, 1);
	assert.equal(again.knownSpells.length, 1);
	assertIdentical(serializeCre(again), out);
});

test("rejects non-V1.0 signatures but tolerates broken layouts (upstream seeks per section)", () => {
	assert.throws(
		() => parseCre({ name: "chr.cre", bytes: new Uint8Array(1028).fill(0) }),
		UnsupportedFormatError,
	);
	const src = syntheticCre();
	// corrupt the item-slots offset (never empty) → a gap in the section chain.
	// CREImporter.cpp never validates layout: it seeks to each stored offset, so the
	// file still loads (an EMPTY section's offset is ignored too — cre-empty-section.test.js).
	const bad = bytesOf(src);
	bad[0x2b8] = 0x00;
	bad[0x2b9] = 0x03;
	assert.doesNotThrow(() => parseCre({ name: "gap.cre", bytes: bad }));
	// trailing bytes past the last section are fine upstream as well
	const bad2 = bytesOf(src);
	bad2[0x2b8] = 0x10;
	bad2[0x2b9] = 0x04;
	assert.doesNotThrow(() => parseCre({ name: "eof.cre", bytes: bad2 }));
});
