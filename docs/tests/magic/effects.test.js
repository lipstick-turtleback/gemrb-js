// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, EffectQueue, FX_RESULT, Point } from "../../../packages/engine/src/index.js";
import {
	decodeCreEffect,
	parseEff,
} from "../../../packages/engine/src/plugins/EFFImporter/EFFImporter.js";

test("embedded V1, embedded V2 and standalone V2 have independent byte origins", () => {
	const small = new Uint8Array(48);
	const s = new DataView(small.buffer);
	s.setUint16(0, 304, true);
	small[2] = 6;
	small[3] = 9;
	s.setUint32(4, 123, true);
	small[13] = 3;
	const file = new Uint8Array(272);
	const sig = new TextEncoder().encode("EFF V2.0");
	file.set(sig);
	file.set(sig, 8);
	const v = new DataView(file.buffer, 8);
	for (const [at, n] of [
		[8, 304],
		[12, 6],
		[16, 9],
		[20, 123],
		[84, 3],
		[192, 12],
		[200, 5],
	])
		v.setUint32(at, n, true);
	for (const f of [decodeCreEffect(small), decodeCreEffect(file.subarray(8)), parseEff(file)]) {
		assert.deepEqual(
			[f.opcode, f.target, f.power, f.parameter1, f.resistance],
			[304, 6, 9, 123, 3],
		);
	}
	assert.deepEqual([parseEff(file).casterLevel, parseEff(file).secondaryType], [12, 5]);
	assert.throws(() => decodeCreEffect(new Uint8Array(88)));
	// GetEffectV20 reads through SecondaryType (file offset 212) and seeks over the padding
	// without a size check (EFFImporter.cpp:182–183): a file short only in padding is whole
	// (BG:EE's 271-byte SPANDEAD), one short of a field is refused (EE-RES-2).
	assert.deepEqual(
		[parseEff(file.slice(0, 271)).casterLevel, parseEff(file.slice(0, 271)).secondaryType],
		[12, 5],
	);
	assert.throws(() => parseEff(file.slice(0, 211)), /truncated/);
});

test("target expansion keeps recipient order, affiliation fallbacks and stored ALL copies", () => {
	function actor(id, specific, party = false, ea = 255) {
		return {
			id,
			Type: 0,
			Pos: new Point(id, 1),
			getGlobalID: () => id,
			getBase: () => ea,
			getStat: () => specific,
			InParty: party,
			fxqueue: new EffectQueue(),
		};
	}
	const a = actor(1, 10),
		b = actor(2, 20),
		c = actor(3, 10, false, 3),
		p = actor(4, 10, true),
		p2 = actor(5, 20, true);
	const q = new EffectQueue({
		getActors: (any) => (any ? [a, b, c, p] : [a, b, c]),
		getParty: () => [p, p2],
	});
	const seen = [];
	q.applyEffect = (t, f) => {
		seen.push(t.id);
		return FX_RESULT.APPLIED;
	};
	for (const [target, ids, owner = a, chosen = b] of [
		[1, [1]],
		[2, [2]],
		[3, [5, 4]],
		[4, [4, 3, 2, 1]],
		[5, [2, 1]],
		[6, [3, 1]],
		[7, [2]],
		[8, [4, 3, 2]],
		[9, [1]],
		[6, [5, 4], p],
		[7, [5, 4], a, p],
	]) {
		seen.length = 0;
		const fx = Object.assign(new Effect(), { Target: target, Opcode: 77 });
		assert.equal(q.addEffectToTarget(fx, owner, chosen, new Point(9, 8)), FX_RESULT.APPLIED);
		assert.deepEqual(seen, ids);
		if (target === 4)
			for (const t of [a, b, c, p]) assert.equal(t.fxqueue.effects.at(-1).Target, 1);
	}
});
