// ability-bonuses.js: ReadAbilityTable (fix hack) + GetStrengthBonus
// (Interface.cpp:140–162, 3955–3970) as the combat ability row depends on
// them. The disc values are pinned in ability-bonuses-real-disc.test.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { readAbilityTable, STR_TO_HIT, strengthBonus, strModTables } from "@grb/sim";

const twoDa = (rowNames, cells, columns) => ({
	rowNames,
	rows: new Map(rowNames.map((n, i) => [n, cells[i]])),
	columns,
});

test("readAbilityTable flattens column-major, signed, stride = row count", () => {
	// rows 0..3, cols A,B: out[rowCount*col + row] (Interface.cpp:144–146).
	const t = twoDa(
		["0", "1", "2", "3"],
		[
			["1", "-1"],
			["2", "-2"],
			["3", "-3"],
			["4", "-4"],
		],
		["A", "B"],
	);
	const out = readAbilityTable(t, 4);
	assert.deepEqual(out, [1, 2, 3, 4, -1, -2, -3, -4]);
	// Materialized rows may exceed the file (rest stay 0 — the stride is the
	// requested row count, not the file's; strmod materializes max+1 rows).
	assert.deepEqual(readAbilityTable(t, 6), [1, 2, 3, 4, 0, 0, -1, -2, -3, -4, 0, 0]);
});

test("readAbilityTable fix hack: a nonzero first row name is a header count", () => {
	// Interface.cpp:148–152: the first `fix` slots of every column copy the
	// FIRST row's field, then file rows load from slot `fix` on. Never fires
	// on BG2 (all four ability tables start at row "0") but it is the law.
	const t = twoDa(
		["3", "4"],
		[
			["-5", "5"],
			["6", "-6"],
		],
		["A", "B"],
	);
	const out = readAbilityTable(t, 5);
	// col0: slots 0..2 = row 0's field (-5), then the main loop maps FILE
	// row i → slot i+fix, so file row 0 lands AGAIN at slot 3 (Interface
	// .cpp:155–157) and row 1 at slot 4: [-5, -5, -5, -5, 6].
	assert.deepEqual(out.slice(0, 5), [-5, -5, -5, -5, 6]);
	// col1 (stride 5): [5, 5, 5, 5, -6] — same law.
	assert.deepEqual(out.slice(5, 10), [5, 5, 5, 5, -6]);
});

test("strengthBonus clamps value and ex, adds strmodex only at score 18", () => {
	// strModTables shape: maximumAbility 25, TO_HIT col0, ex rows 0..100.
	const tables = {
		maximumAbility: 25,
		strmod: new Array(4 * 26).fill(0),
		strmodex: new Array(4 * 101).fill(0),
	};
	tables.strmod[19] = 3; // col0 row 19
	tables.strmod[18] = 1; // col0 row 18
	tables.strmod[25] = 5; // col0 row 25 (clamp target)
	tables.strmodex[50] = 2; // col0 ex row 50
	tables.strmodex[100] = 2; // col0 ex row 100 (clamp target)
	assert.equal(
		strengthBonus(tables, STR_TO_HIT, 19, 99),
		3,
		"19 never consults strmodex (Interface.cpp:3962)",
	);
	assert.equal(strengthBonus(tables, STR_TO_HIT, 18, 50), 3, "18/50 = strmod[18] + strmodex[50]");
	assert.equal(strengthBonus(tables, STR_TO_HIT, 18, 0), 1, "18/00 gets the score row only");
	assert.equal(
		strengthBonus(tables, STR_TO_HIT, 18, 101),
		3,
		"ex clamped to 100 before the row lookup (:3964)",
	);
	assert.equal(
		strengthBonus(tables, STR_TO_HIT, 30, 0),
		5,
		"value clamped to MaximumAbility=25 (:3959)",
	);
	assert.equal(
		strengthBonus({ ...tables, maximumAbility: 18 }, STR_TO_HIT, 19, 0),
		1,
		"value clamped to max=18",
	);
	assert.equal(strengthBonus(tables, STR_TO_HIT, -1, 0), 0, "negative value clamps to row 0");
	assert.equal(strengthBonus(tables, 4, 19, 0), -9999, "column out of 0..3 → sentinel (:3957)");
	assert.equal(strengthBonus(tables, -1, 19, 0), -9999);
	// Missing strmodex (GemRB disables… it keeps the empty array; ours keeps
	// the score row alone): strengthBonus never throws.
	assert.equal(strengthBonus({ maximumAbility: 25, strmod: tables.strmod }, STR_TO_HIT, 18, 50), 1);
});

test("ensureStrMods fills game.strMods from the tableLoader (awaitable, audit P11)", async () => {
	// ensureDmgInfo is still fire-and-forget (dmginfo.js:110–124), but the
	// ability tables return an awaitable readiness promise (audit P11):
	// boot awaits it, combat takes the no-bonus branch only before that.
	const { ensureStrMods } = await import("@grb/sim");
	const parsed = twoDa(
		["0", "1"],
		[
			["0", "0", "0", "0"],
			["1", "1", "1", "1"],
		],
		["TO_HIT", "DAMAGE", "BEND_BARS_LIFT_GATES", "WEIGHT_ALLOWANCE"],
	);
	const game = {
		tableLoader: {
			load: async (name) => (name === "strmod" || name === "strmodex" ? parsed : null),
		},
	};
	const p1 = ensureStrMods(game);
	const p2 = ensureStrMods(game); // second call while loading must be a no-op (guard)
	assert.equal(p2, p1, "loading guard returns the same promise, no second load");
	await p1;
	assert.ok(game.strMods, "strMods landed");
	assert.equal(game.strMods.maximumAbility, 25); // Interface.cpp:1581
	assert.equal(strengthBonus(game.strMods, STR_TO_HIT, 1, 0), 1);
	// Tables missing on the disc → strMods stays undefined, no throw.
	const empty = { tableLoader: { load: async () => null } };
	await ensureStrMods(empty);
	assert.equal(empty.strMods, undefined);
	// An injected strMods is never overwritten, and the early-out is awaitable.
	const injected = { strMods: { maximumAbility: 18 } };
	await ensureStrMods(injected);
	assert.equal(injected.strMods.maximumAbility, 18);
});

test("deliberately delayed table loads resolve readiness exactly once (audit P11)", async () => {
	// The P11 regression class: the old tests slept 50 ms because nothing
	// awaited. A slow load must still (a) leave the no-bonus branch in place
	// until it lands, (b) materialize both table families on await, (c) never
	// re-issue the load for a second ensure call.
	const { ensureDexMods, ensureStrMods, dexterityBonus, strengthBonus } = await import("@grb/sim");
	const strParsed = twoDa(
		["0", "1"],
		[
			["1", "2", "3", "4"],
			["-1", "-2", "-3", "-4"],
		],
		["TO_HIT", "DAMAGE", "BEND_BARS_LIFT_GATES", "WEIGHT_ALLOWANCE"],
	);
	const dexParsed = twoDa(
		["0", "1"],
		[
			["1", "1", "-1"],
			["2", "2", "-2"],
		],
		["R", "M", "AC"],
	);
	const loads = [];
	const slow = (ms) => new Promise((resolve) => setTimeout(() => resolve(1), ms));
	const game = {
		tableLoader: {
			load: async (name) => {
				loads.push(name);
				await slow(10); // deliberately outlives several ticks
				if (name === "strmod" || name === "strmodex") return strParsed;
				return name === "dexmod" ? dexParsed : null;
			},
		},
	};
	const ready = [ensureStrMods(game), ensureDexMods(game)];
	ensureStrMods(game); // guards: same promises, no duplicate loads
	ensureDexMods(game);
	assert.equal(game.strMods, undefined, "no bonus before readiness");
	assert.equal(game.dexMods, undefined, "no DEX AC before readiness");
	await Promise.all(ready);
	assert.equal(game.strMods.maximumAbility, 25);
	assert.equal(strengthBonus(game.strMods, STR_TO_HIT, 1, 0), -1);
	assert.equal(dexterityBonus(game.dexMods, 2, 1), -2); // AC column, row 1
	assert.deepEqual(loads.sort(), ["dexmod", "strmod", "strmodex"], "each table loaded once");
});

test("strModTables materializes 26 and 101 row columns (BG2 shape)", () => {
	const parsed = twoDa(
		Array.from({ length: 26 }, (_, i) => String(i)),
		Array.from({ length: 26 }, (_, i) => [String(i)]),
		["TO_HIT"],
	);
	const t = strModTables({ strmod: parsed });
	assert.equal(t.maximumAbility, 25);
	assert.equal(t.strmod.length, 26, "one column × 26 rows");
	assert.equal(strengthBonus(t, STR_TO_HIT, 25, 0), 25);
});
