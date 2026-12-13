// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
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
