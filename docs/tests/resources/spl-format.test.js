// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GameData } from "../../../packages/engine/src/core/GameData.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import {
	importSpell,
	parseSpl,
} from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";

function resource(v2 = false) {
	const base = v2 ? 130 : 114;
	const bytes = new Uint8Array(base + 40 + 48);
	const view = new DataView(bytes.buffer);
	const u16 = (at, v) => view.setUint16(at, v, true);
	const u32 = (at, v) => view.setUint32(at, v, true);
	bytes.set(new TextEncoder().encode(v2 ? "SPL V2.0" : "SPL V1  "));
	u32(24, v2 ? 0xc400 : 0x40);
	u16(37, 6);
	bytes[39] = 9;
	bytes[v2 ? 114 : 40] = 3;
	bytes[v2 ? 115 : 44] = 2;
	u32(100, base);
	u16(104, 1);
	u32(106, base + 40);
	u16(112, 1);
	bytes[base + 12] = 1;
	u16(base + 16, 257);
	u16(base + 18, 4);
	u16(base + 20, 10);
	u16(base + 30, 1);
	bytes[base + 42] = 2;
	return { bytes, base, view };
}
test("V1 and V2 duration fields, casting dword, shared range and target precedence", () => {
	for (const v2 of [false, true]) {
		const { bytes } = resource(v2);
		const parsed = parseSpl({ bytes, name: "SMALL" });
		const spell = importSpell(parsed, { getSpecialSpell: () => 96 });
		const h = spell.getExtHeader(23);
		assert.equal(spell.Flags, v2 ? 0x4c0 : 0x40);
		assert.deepEqual([spell.TimePerLevel, spell.TimeConstant], [3, 2]);
		assert.deepEqual(
			[h.RequiredLevel, h.CastingTime, h.Target, h.TargetNumber],
			[257, 655364, 3, 1],
		);
		assert.equal(spell.getHeaderIndexFromLevel(23), 23);
		const [a, b] = [spell.casting_features[0], h.features[0]];
		assert.notEqual(a, b);
		assert.deepEqual([a.Target, b.Target, parsed.castingFeatures[0].target], [1, 2, 2]);
		for (const fx of [a, b])
			assert.deepEqual(
				[fx.SourceRef, fx.SourceType, fx.PrimaryType, fx.SecondaryType],
				["SMALL", 2, 6, 9],
			);
		assert.equal(importSpell(parsed, { getSpecialSpell: () => 32 }).getExtHeader(0).Target, 4);
	}
});
test("projectile decrement happens once and invalid record extents fail", () => {
	const { bytes, base, view } = resource();
	for (const value of [0, 1, 2, 109, 65535]) {
		view.setUint16(base + 38, value, true);
		const p = parseSpl({ bytes });
		assert.equal(p.extHeaders[0].projectileAnimation, value);
		assert.equal(importSpell(p).getExtHeader(0).ProjectileAnimation, Math.max(0, value - 1));
	}
	for (const size of [0, 113, 153, bytes.length - 1])
		assert.throws(() => parseSpl({ bytes: bytes.slice(0, size) }), /truncated/);
	view.setUint32(106, 0xffffffff, true);
	assert.throws(() => parseSpl({ bytes }), /truncated/);
	bytes[0] = 0;
	assert.throws(() => parseSpl({ bytes }), /signature/);
});

function vector(abilities, castingGraphics = 0) {
	const base = 114;
	const block = base + 40 * abilities.length;
	const bytes = new Uint8Array(block + 48);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("SPL V1  "));
	view.setUint16(0x22, castingGraphics, true);
	view.setUint32(0x64, base, true);
	view.setUint16(0x68, abilities.length, true);
	view.setUint32(0x6a, block, true);
	abilities.forEach((a, i) => {
		const at = base + 40 * i;
		bytes[at] = 1;
		bytes[at + 12] = a.target ?? 1;
		bytes[at + 13] = 1;
		view.setUint16(at + 14, a.range ?? 0, true);
		view.setUint16(at + 16, a.level ?? 1, true);
		view.setUint32(at + 18, a.castingTime ?? 0, true);
	});
	return parseSpl({ bytes, name: "TEST" });
}

test("cgtable sound, splspec latch and casting distance follow the fixed-header law", () => {
	const meta = { castingGlows: ["cg1"], castingSounds: [0, 5, 7], getSpecialSpell: () => 0 };
	const sound = (graphics, flags) =>
		importSpell(vector([{}], graphics), meta, {
			hasFeature: (flag) => flags.includes(flag),
		}).CastingSound;
	const [S1, S2] = [GFFlags.CASTING_SOUNDS, GFFlags.CASTING_SOUNDS2];
	assert.deepEqual(
		[sound(1, []), sound(1, [S1]), sound(1, [S1, S2]), sound(1, [S2]), sound(3, [])],
		[5, 5, 5 | 0x100, -1, -1],
	);

	const missing = new GameData({ loadTable: () => null, hasFeature: () => false });
	assert.deepEqual(
		[missing.getSpecialSpell("SPWI304"), missing.getSpecialSpell("SPWI304")],
		[0, -1],
	);
	const rows = new Table("2DA V1.0\n0\n    FLAGS AMOUNT LIMIT\nSPWI304 64 0 0\n");
	const loaded = new GameData({
		loadTable: (name) => (name === "splspec" ? rows : null),
		hasFeature: () => false,
	});
	assert.deepEqual([loaded.getSpecialSpell("spwi304"), loaded.getSpecialSpell("SPWI999")], [64, 0]);

	const spell = importSpell(
		vector([
			{ target: 1, range: 10, level: 1 },
			{ target: 1, range: 40, level: 9 },
		]),
		meta,
	);
	const actor = (level, visual) => ({
		Type: 0,
		getVisualRange: () => visual,
		getCasterLevel: () => level,
	});
	const prop = (visual) => ({ Type: 1, getVisualRange: () => visual });
	assert.deepEqual(
		[
			spell.getCastingDistance(actor(9, 100)),
			spell.getCastingDistance(actor(9, 25)),
			spell.getCastingDistance(actor(0, 100)),
			spell.getCastingDistance(prop(100)),
		],
		[40, 25, 10, 10],
	);
	const dead = importSpell(vector([{ target: 3, range: 40 }]), meta);
	assert.equal(dead.getCastingDistance(prop(10)), 0x7fffffff);
	assert.equal(importSpell(vector([]), meta).getCastingDistance(prop(10)), 0);
});

test("every exposed fixed-header field sits at the offset the table prints", () => {
	const bytes = new Uint8Array(130);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("SPL V1  "));
	const u8 = (at, v) => (bytes[at] = v);
	const u16 = (at, v) => view.setUint16(at, v, true);
	const u32 = (at, v) => view.setUint32(at, v, true);
	const ref = (at, v) => bytes.set(new TextEncoder().encode(v.padEnd(8, "\0")), at);
	u32(0x08, 0x11111111);
	u32(0x0c, 0x22222222);
	ref(0x10, "CMPLTE01");
	u32(0x18, 0x40);
	u16(0x1c, 3);
	u16(0x1e, 4);
	u16(0x20, 5);
	u16(0x22, 6);
	u8(0x24, 7);
	u16(0x25, 0x0809);
	u8(0x27, 10);
	u32(0x28, 0x0b);
	u32(0x2c, 0x0c);
	u32(0x34, 7);
	u16(0x38, 0x0d);
	ref(0x3a, "SPWI101B");
	u32(0x50, 0x0e);
	u32(0x54, 0x0f);
	const parsed = parseSpl({ bytes, name: "OFFSETS" });
	assert.deepEqual(
		[
			parsed.spellName,
			parsed.spellNameIdentified,
			parsed.completionSound,
			parsed.flags,
			parsed.spellType,
			parsed.exclusionSchool,
			parsed.priestType,
			parsed.castingGraphics,
			parsed.unknown1,
			parsed.primaryType,
			parsed.secondaryType,
			parsed.unknown2,
			parsed.unknown3,
			parsed.spellLevel,
			parsed.spellbookIcon,
			parsed.spellDesc,
			parsed.spellDescIdentified,
		],
		[
			0x11111111,
			0x22222222,
			"CMPLTE01",
			0x40,
			3,
			4,
			5,
			6,
			7,
			0x0809,
			10,
			0x0b,
			0x0c,
			7,
			"SPWI101B",
			0x0e,
			0x0f,
		],
	);
	const spell = importSpell(parsed, null, { hasFeature: (f) => f === GFFlags.SPELLBOOKICONHACK });
	assert.deepEqual(
		[spell.TimePerLevel, spell.TimeConstant, spell.SpellbookIcon],
		[0x0b, 0x0c, "SPWI101c"],
	);
	// V2 moves the IWD2 flag bits down and reads the tail at 0x72/0x73.
	const v2 = new Uint8Array(130);
	v2.set(new TextEncoder().encode("SPL V2.0"));
	const dv = new DataView(v2.buffer);
	dv.setUint32(0x18, 0x4000, true);
	v2[0x72] = 0x0d;
	v2[0x73] = 0x0e;
	const tail = parseSpl({ bytes: v2, name: "TAIL" });
	assert.deepEqual(
		[tail.version, tail.flags, tail.timePerLevel, tail.timeConstant],
		[20, 0x40, 0x0d, 0x0e],
	);
});
