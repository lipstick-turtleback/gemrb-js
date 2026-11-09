// Default-PC chargen: deterministic from the RNG stream, all fields inside
// the documented BG2-thief shape (abilities 3d6, HP die d6, THAC0 20, one
// attack, paperdoll colors inside the MPALETTE-resolvable range).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { makeDefaultPC, PC_ANIM_IDS } from "../src/chargen.js";
import { createRng } from "../src/rng.js";

test("chargen is deterministic per RNG seed", () => {
	const a = makeDefaultPC({ rng: createRng(42) });
	const b = makeDefaultPC({ rng: createRng(42) });
	assert.deepEqual(a, b);
	const c = makeDefaultPC({ rng: createRng(7) });
	assert.notDeepEqual(a, c);
});

test("chargen stays inside the BG2 level-1 thief shape", () => {
	for (let seed = 0; seed < 40; seed++) {
		const pc = makeDefaultPC({ rng: createRng(seed) });
		// 3d6 band for every ability (dex may get the +1 thief nudge to 18)
		for (const v of Object.values(pc.stats)) assert.ok(v >= 3 && v <= 18, `${seed}: ${v}`);
		assert.ok(pc.hpMax >= 1 && pc.hpMax <= 6); // thief d6, no CONMOD
		assert.equal(pc.thac0, 20);
		assert.equal(pc.numAttacks, 2); // 1.0 APR in the importer's doubled encoding
		assert.equal(pc.level, 1);
		assert.ok(pc.gold >= 20 && pc.gold <= 50);
		// thieving spread sums to its 27..32 point budget
		const sum = Object.values(pc.thieving).reduce((x, y) => x + y, 0);
		assert.ok(sum >= 27 && sum <= 32, `${seed}: ${sum}`);
		// look: verified paperdoll body + 7 colors inside the gradient range
		assert.ok(PC_ANIM_IDS.includes(pc.animId));
		assert.equal(pc.colors.length, 7);
		for (const c of pc.colors) assert.ok(c >= 0 && c <= 15);
		// gear: every starting resref must be one verified on the demo disc
		const resrefs = new Set(["SW1H01", "LEAT01", "AMUL01", "POTN54", "MISC01"]);
		for (const it of pc.items) assert.ok(resrefs.has(it.resref));
	}
});
