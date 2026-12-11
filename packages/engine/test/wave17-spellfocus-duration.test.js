// SPDX-License-Identifier: GPL-2.0-or-later
// wave 17 S4-02 — the `SpellTables` statics nobody supplied.
//
// `Spell::GetEffectBlock` reads three things from `SpellTables::Get()` (Spell.cpp:28–68, 163–182):
// the `splfocus` matrix that turns a spell-school stat into a save bonus, the PST state-flags latch
// that enables `AdjustPSTDurations` (the PST duration/onset override, :140–160), and the `spldurat`
// row the override reads. The port modelled all three as injected services — and no call site
// supplied `spellfocus` or `spldurat`, while the per-actor bag the casting path spreads had no
// `pstflags` either. So PST's only duration override and IWD2's school save bonus were dead, and
// the generated percentages still called the file verified.
//
// The build in `core/Spell.js` is the C++ constructor: the matrix is built once from `splfocus`, the
// per-call `spldurat` load stays a closure. boot spreads the result into both service bags.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	buildSpellTables,
	Effect,
	FX_TARGET,
	GFFlags,
	IE,
	IE_SPL,
	Point,
	SPLExtHeader,
	Spell,
} from "../src/index.js";

const hdr = (o) => Object.assign(new SPLExtHeader(), o);
const fx = (o) => Object.assign(new Effect(), o);

/** A 2DA stand-in carrying only the calls the table builder makes. */
const fakeTable = (rows, columns) => ({
	getRowCount: () => (typeof columns === "number" ? columns : columns.length),
	queryField: (row, col) => rows[row][col] ?? "*",
	queryFieldUnsigned: (row, col, bits = 32) => {
		const raw = rows[row][col] ?? "*";
		if (raw === "*") return 0;
		const value = Number.parseInt(raw, 10);
		return bits === 16 ? value & 0xffff : value >>> 0;
	},
	getRowIndex: (name) => rows.findIndex((r) => r.name === name),
});

/** `splfocus`: row index = PrimaryType; columns stat / val1 / val2 (Spell.cpp:49–57). */
const SPLFOCUS = ["FIRE", "COLD", "ELECTRICITY"].map((stat, i) => ({
	name: stat,
	0: stat,
	1: String(2 + i),
	2: String(5 + i),
}));

/** `spldurat`: duration / perLevel / skipFx / special / maxDuration (Spell.cpp:145–156). */
const SPLDURAT = [
	{ name: "TESTDUR", 0: "10", 1: "2", 2: "9", 3: "0", 4: "0" },
	{ name: "CAPPED", 0: "100", 1: "0", 2: "9", 3: "0", 4: "30" },
	{ name: "ONSET", 0: "7", 1: "0", 2: "9", 3: "4", 4: "0" },
];

const gameDataOf = (tables) => ({ loadTable: (ref) => tables[ref] ?? null });

const buildTables = (over = {}) =>
	buildSpellTables({
		gameData: gameDataOf({ splfocus: fakeTable(SPLFOCUS, 3), spldurat: fakeTable(SPLDURAT, 5) }),
		hasFeature: (flag) => flag === GFFlags.PST_STATE_FLAGS,
		resolveEffect: (name) => (name === "Damage" ? 12 : -1),
		translateStat: (raw) => ({ FIRE: 40, COLD: 41, ELECTRICITY: 42 })[raw] ?? 0,
		...over,
	});

/* ---------------------------------------------------------------- the tables */

test("buildSpellTables is SpellTables::Get(): the Damage ref, the PST latch, the splfocus matrix", () => {
	const tables = buildTables();
	assert.equal(tables.damageOpcode, 12, 'Spell.cpp:43–44 — EffectQueue::ResolveEffect("Damage")');
	assert.equal(tables.pstflags, true, "Spell.cpp:45 — core->HasFeature(PST_STATE_FLAGS)");
	assert.deepEqual(tables.spellfocus, [
		{ stat: 40, val1: 2, val2: 5 },
		{ stat: 41, val1: 3, val2: 6 },
		{ stat: 42, val1: 4, val2: 7 },
	]);
	// a game without the feature flips the latch; absent tables are named, not thrown
	const bare = buildTables({ hasFeature: () => false, gameData: gameDataOf({}) });
	assert.equal(bare.pstflags, false);
	assert.deepEqual(bare.spellfocus, []);
	assert.equal(bare.spldurat("TESTDUR"), null, "no spldurat → no row");
});

test("spldurat answers the five columns AdjustPSTDurations reads", () => {
	const tables = buildTables();
	assert.deepEqual(tables.spldurat("TESTDUR"), {
		duration: 10,
		perLevel: 2,
		skipFx: 9,
		special: 0,
		maxDuration: 0,
	});
	assert.equal(tables.spldurat("ONSET").special, 4, "Spell.cpp:156 — the ieWord onset override");
	assert.equal(tables.spldurat("NOSUCH"), null, "an absent row is nothing, not a zero row");
});

/* ------------------------------------------------------- getEffectBlock reads them */

test("a PST duration override needs pstflags *and* the spldurat row (Spell.cpp:140–160)", () => {
	const tables = buildTables();
	const cast = (services) => {
		const s = new Spell();
		s.Name = "TESTDUR";
		const feature = fx({ Opcode: 12, Target: FX_TARGET.PRESET, TimingMode: 0, Duration: 1 });
		s.ext_headers = [hdr({ features: [feature] })];
		s.getEffectBlock({ Type: 0, getGlobalID: () => 1, Modified: {} }, new Point(0, 0), 0, 5, 0, {
			spellfocus: tables.spellfocus,
			spldurat: tables.spldurat,
			...services,
		});
		return feature.Duration;
	};
	// duration 10 + perLevel 2 × CasterLevel 5 (which GetEffectBlock stamped just before, :222–227)
	assert.equal(cast({ pstflags: true }), 20);
	assert.equal(cast({ pstflags: false }), 1, "without the PST latch the override never runs");
});

test("spldurat's maxDuration clamps and its special becomes the onset override", () => {
	const tables = buildTables();
	const cast = (name) => {
		const s = new Spell();
		s.Name = name;
		const feature = fx({ Opcode: 12, Target: FX_TARGET.PRESET, TimingMode: 0, Duration: 1 });
		s.ext_headers = [hdr({ features: [feature] })];
		s.getEffectBlock({ Type: 0, getGlobalID: () => 1, Modified: {} }, new Point(0, 0), 0, 5, 0, {
			pstflags: true,
			spldurat: tables.spldurat,
		});
		return feature;
	};
	assert.equal(cast("CAPPED").Duration, 30, "Spell.cpp:150–153 — min(duration, maxDuration)");
	assert.equal(cast("ONSET").IsVariable, 4, "Spell.cpp:155–158 — the onset delay");
});

test("DUR-1: spell duration modifiers divide only the low unsigned product (Spell.cpp:245–259)", () => {
	const spell = new Spell();
	spell.SpellType = IE_SPL.WIZARD;
	const duration = fx({ Target: FX_TARGET.PRESET, Duration: 0xfffffffd });
	spell.ext_headers = [hdr({ features: [duration] })];
	const caster = {
		Type: 0,
		getGlobalID: () => 1,
		Modified: { [IE.IE_SPELLDURATIONMODMAGE]: 0x55555655 },
	};
	spell.getEffectBlock(caster, new Point(), 0, 1, 0);
	assert.equal(duration.Duration, 42949665);
});

test("DUR-1: the PST override wraps before applying its maximum (Spell.cpp:145–157)", () => {
	const spell = new Spell();
	const duration = fx({ Target: FX_TARGET.PRESET, TimingMode: 0 });
	spell.ext_headers = [hdr({ features: [duration] })];
	const caster = { Type: 0, getGlobalID: () => 1, Modified: {} };
	spell.getEffectBlock(caster, new Point(), 0, 0xffffffff, 0, {
		pstflags: true,
		spldurat: () => ({
			duration: 10,
			perLevel: 0xffffffff,
			skipFx: 1,
			maxDuration: 12,
			special: 0,
		}),
	});
	assert.equal(duration.Duration, 11);
});

test("the splfocus save bonus reads the caster's school stat (Spell.cpp:163–182)", () => {
	const tables = buildTables();
	const bonus = (modified) => {
		const s = new Spell();
		const feature = fx({
			Opcode: 12,
			Target: FX_TARGET.PRESET,
			PrimaryType: 1,
			SavingThrowBonus: 0,
		});
		s.ext_headers = [hdr({ features: [feature] })];
		s.getEffectBlock(
			{ Type: 0, getGlobalID: () => 1, Modified: modified },
			new Point(0, 0),
			0,
			1,
			0,
			{ spellfocus: tables.spellfocus },
		);
		return feature.SavingThrowBonus;
	};
	assert.equal(bonus({ 41: 1 }), 3, "Specialist (1) → val1");
	assert.equal(bonus({ 41: 2 }), 6, "any other non-zero value → val2");
	assert.equal(bonus({ 41: 0 }), 0, "an unset stat adds nothing");
	assert.equal(bonus({ 40: 2 }), 0, "the row is chosen by PrimaryType, not by which stat is set");
});

/* ------------------------------------------------------------------- the wiring */

test("boot spreads the three seams into both service bags", () => {
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	assert.match(boot, /buildSpellTables\(\{/u, "boot builds the SpellTables once");
	assert.match(
		boot,
		/Object\.assign\(fxServices, spellTableSeams\)/u,
		"fxServices carries it (the projectile/opcode callers spread it)",
	);
	assert.match(
		boot,
		/Object\.assign\(actorServices, spellTableSeams\)/u,
		"actorServices carries it (the cfb path spreads `this.services`)",
	);
	for (const seam of ["pstflags", "spellfocus", "spldurat"]) {
		assert.match(boot, new RegExp(`${seam}: spellTables\\.${seam}`, "u"), `${seam} is supplied`);
	}
});
