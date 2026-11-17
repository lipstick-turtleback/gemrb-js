// Default-PC chargen v2 (round 83): deterministic from the RNG stream,
// random fighter/thief/mage at level 3–5; numbers from the real disc
// tables when the caller passes them, else from the fallback constants
// proven equal to the real rows (decisions.md 2026-11-10).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	CHARGEN_CLASSES,
	COLOR_SLOTS,
	loadChargenTables,
	makeDefaultPC,
	PC_ANIM_IDS,
} from "../src/chargen.js";
import { createRng } from "../src/rng.js";

const CLASSES = CHARGEN_CLASSES;

/** Real demo-disc rows (dumped 2026-11-10), shaped like parse2da output. */
function table(columns, entries) {
	const rows = new Map(entries);
	return { version: 1, defaultValue: 0, columns, rows, rowNames: [...rows.keys()] };
}
const thaco = table(
	["1", "2", "3", "4", "5", "6"],
	[
		["FIGHTER", ["20", "19", "18", "17", "16", "15"]],
		["THIEF", ["20", "20", "19", "19", "18", "18"]],
		["MAGE", ["20", "20", "20", "19", "19", "19"]],
	],
);
const hpclass = table(
	["TABLE"],
	[
		["FIGHTER", ["HPWAR"]],
		["THIEF", ["HPROC"]],
		["MAGE", ["HPWIZ"]],
	],
);
const hpTable = (sides) =>
	table(
		["a", "b", "c"],
		Array.from({ length: 9 }, (_, i) => [String(i), [String(sides), "1", "0"]]),
	);
const strtgold = table(
	["SIDES", "ROLLS", "MODIFIER", "MULTIPLIER"],
	[
		["FIGHTER", ["4", "5", "0", "10"]],
		["THIEF", ["6", "2", "0", "10"]],
		["MAGE", ["4", "1", "1", "10"]],
	],
);
const hp = { FIGHTER: hpTable(10), THIEF: hpTable(6), MAGE: hpTable(4) };
const tables = { thaco, hpclass, strtgold, hp };

test("chargen is deterministic per RNG seed", () => {
	const a = makeDefaultPC({ rng: createRng(42) });
	const b = makeDefaultPC({ rng: createRng(42) });
	assert.deepEqual(a, b);
	const c = makeDefaultPC({ rng: createRng(7) });
	assert.notDeepEqual(a, c);
});

test("v2 shape: class/level bands, stats, colors, kit, sex↔body", () => {
	const seen = new Set();
	for (let i = 0; i < 120; i++) {
		const seed = i * 9973 + 17; // stride: xorshift32 correlates adjacent small seeds
		const pc = makeDefaultPC({ rng: createRng(seed) });
		seen.add(pc.class);
		assert.ok(CLASSES.map((c) => c.toLowerCase()).includes(pc.class), `${seed}: ${pc.class}`);
		assert.ok(pc.level >= 3 && pc.level <= 5, `${seed}: lvl ${pc.level}`);
		assert.equal(pc.xp, 0);
		// 3d6 band; the prime nudge lifts the class ability to at most 20,
		// dexterity is capped at 18 (the 18/xx cap).
		for (const [k, v] of Object.entries(pc.stats)) {
			assert.ok(v >= 3 && v <= 20, `${seed}: ${k}=${v}`);
			if (k === "dexterity") assert.ok(v <= 18, `${seed}: dex ${v}`);
		}
		assert.equal(pc.numAttacks, 2); // CharGenEnd.py:23 doubled encoding
		assert.equal(pc.ac, 10);
		assert.ok(pc.gold >= 20 && pc.gold <= 200, `${seed}: gold ${pc.gold}`);
		assert.ok(COLOR_SLOTS.length === pc.colors.length);
		for (const c of pc.colors) assert.ok(c >= 0 && c <= 15, `${seed}: color ${c}`);
		assert.ok(PC_ANIM_IDS.includes(pc.animId));
		assert.equal(PC_ANIM_IDS[pc.sex], pc.animId); // sex mirrors the body pick
		// kit: everyone gets potions + amulet; melee classes get sword+leather
		const resrefs = pc.items.map((i) => i.resref);
		assert.ok(resrefs.includes("POTN54") && resrefs.includes("AMUL01"), `seed ${seed}`);
		if (pc.class === "fighter" || pc.class === "thief") {
			assert.ok(resrefs.includes("SW1H01") && resrefs.includes("LEAT01"), `seed ${seed}`);
		}
		if (pc.class === "thief") {
			assert.equal(pc.items.find((i) => i.resref === "MISC01")?.count, 3, `seed ${seed}`);
		} else {
			assert.ok(!resrefs.includes("MISC01"), `seed ${seed}`);
		}
		// spells: mage only; Web joins at level 5
		if (pc.class === "mage") {
			assert.deepEqual(
				pc.spells,
				pc.level >= 5 ? ["SPWI112", "SPWI212"] : ["SPWI112"],
				`seed ${seed}`,
			);
		} else {
			assert.deepEqual(pc.spells, [], `seed ${seed}`);
		}
		// thieving: thief only, capped at 95 per skill
		const sum = Object.values(pc.thieving).reduce((x, y) => x + y, 0);
		if (pc.class === "thief") {
			// budget 26 + d6 + 8·(L−1), minus the 3-point reserve → exact sum
			assert.ok(sum >= 40 && sum <= 61, `${seed}: sum ${sum}`);
			for (const v of Object.values(pc.thieving)) assert.ok(v >= 0 && v <= 95, `seed ${seed}`);
		} else {
			assert.equal(sum, 0, `seed ${seed}`);
		}
	}
	assert.deepEqual([...seen].sort(), [...CLASSES].map((c) => c.toLowerCase()).sort());
});

test("no tables → fallback constants reproduce the real demo rows", () => {
	for (let i = 0; i < 120; i++) {
		const seed = i * 9973 + 17; // stride: xorshift32 correlates adjacent small seeds
		const pc = makeDefaultPC({ rng: createRng(seed) });
		const L = pc.level;
		const die = { fighter: 10, thief: 6, mage: 4 }[pc.class];
		assert.equal(pc.hpMax, die * L, `${seed}: hp ${pc.hpMax} ≠ ${die}×${L}`);
		// THAC0 progressions from the demo-disc dumps (decisions.md 2026-11-10)
		const step =
			pc.class === "fighter"
				? L - 1
				: pc.class === "thief"
					? Math.floor((L - 1) / 2)
					: Math.floor((L - 1) / 3);
		assert.equal(pc.thac0, Math.max(1, 20 - step), `${seed}: thac0`);
	}
});

test("real-shaped tables drive HP/THAC0/gold through the levelup law", () => {
	const seen = new Set();
	for (let i = 0; i < 120 && seen.size < 3; i++) {
		const seed = i * 9973 + 17; // stride: xorshift32 correlates adjacent small seeds
		const pc = makeDefaultPC({ rng: createRng(seed), tables });
		seen.add(pc.class);
		const L = pc.level;
		assert.equal(pc.hpMax, { fighter: 10, thief: 6, mage: 4 }[pc.class] * L, `${seed}: hp`);
		const row = thaco.rows.get(pc.class.toUpperCase());
		assert.equal(pc.thac0, Number(row[L - 1]), `${seed}: thac0 from table`);
		// gold: Roll(5,4)×10 / Roll(2,6)×10 / Roll(1,4,+1)×10 from strtgold
		const g = pc.gold;
		if (pc.class === "fighter") assert.ok(g >= 50 && g <= 200 && g % 10 === 0, `${seed}: g ${g}`);
		if (pc.class === "thief") assert.ok(g >= 20 && g <= 120 && g % 10 === 0, `${seed}: g ${g}`);
		if (pc.class === "mage") assert.ok(g >= 20 && g <= 50 && g % 10 === 0, `${seed}: g ${g}`);
	}
	assert.equal(seen.size, 3);
});

test("loadChargenTables follows hpclass with the demo HPROG alias", async () => {
	assert.equal(await loadChargenTables(null), null);
	const loaded = [];
	const loader = {
		async load(name) {
			loaded.push(name);
			if (name === "thac0") return thaco;
			if (name === "hpclass") return hpclass;
			if (name === "strtgold") return strtgold;
			if (name === "HPWAR") return hp.FIGHTER;
			if (name === "HPWIZ") return hp.MAGE;
			if (name === "HPROC") return null; // the disc ships HPROG instead
			if (name === "HPROG") return hp.THIEF;
			return null;
		},
	};
	const t = await loadChargenTables(loader);
	assert.deepEqual(t.thaco, thaco);
	assert.deepEqual(t.hp.FIGHTER, hp.FIGHTER);
	assert.deepEqual(t.hp.THIEF, hp.THIEF); // alias path fired
	assert.deepEqual(t.hp.MAGE, hp.MAGE);
	assert.ok(loaded.includes("HPROC") && loaded.includes("HPROG"));
	// and the loaded tables produce the table-driven numbers
	const pc = makeDefaultPC({ rng: createRng(11), tables: t });
	assert.equal(pc.hpMax, { fighter: 10, thief: 6, mage: 4 }[pc.class] * pc.level);
});
