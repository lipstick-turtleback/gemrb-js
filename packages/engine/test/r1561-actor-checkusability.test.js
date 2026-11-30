// r1561 — verify CheckUsability (Actor.cpp:10167–10246) in Actor.js against upstream:
// per itemuse.2da row, itemvalue = itembits[row.which] (0 = UsabilityBitmask,
// 1 = KitUsability); stat & itemvalue → HCStrings::CantUseItem, else HCStrings::count.
// IE_KIT rows: non-IWD2 inactive kit → row skipped, else stat = GetKitIndex(stat) with
// mcol = 0xff; IWD2 (CRE V2_2) skips the resolve and masks out kitignore. IE_CLASS rows:
// non-IWD2 → GetActiveClass (inactive duals); IWD2 → GetClassMask with the UMD
// wand/scroll skip, the "some class bit outside itemvalue" gate (unclassed → continue,
// all bits covered → CantUseItem), and kitignore accumulation from class2kits of
// usable classes for the later IE_KIT row.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, CREVersion, HCStrings, IE } from "../src/index.js";

const IT_WAND = 35;

function mkActor({ rows = [], creVersion = CREVersion.GemRB, resolve } = {}) {
	const resolves = [];
	const a = new Actor({
		creVersion,
		gameData: { getItemUse: () => rows },
		resolveTableValue:
			resolve ??
			((table, stat, mcol, vcol) => {
				resolves.push([table, stat, mcol, vcol]);
				return stat;
			}),
	});
	a.getSkill = (s) => (s === IE.IE_MAGICDEVICE ? 0 : 0);
	return { a, resolves };
}

test("r1561: plain stat rows — stat & itemvalue → CantUseItem, else count (:10172–10174, :10242–10245)", () => {
	const rows = [{ which: 0, stat: IE.IE_RACE, table: null, mcol: 0, vcol: 0 }];
	const { a, resolves } = mkActor({ rows });
	const item = { UsabilityBitmask: 4, KitUsability: 0 };
	a.Modified[IE.IE_RACE] = 4;
	assert.equal(
		a.checkUsability(item),
		HCStrings.CantUseItem,
		"RACE 4 & bitmask 4 → CantUseItem (61)",
	);
	assert.deepEqual(
		resolves[0],
		[null, 4, 0, 0],
		"ResolveTableValue(table, stat, mcol, vcol) (:10239)",
	);
	a.Modified[IE.IE_RACE] = 1;
	assert.equal(a.checkUsability(item), HCStrings.count, "no overlap → usable (200)");

	// which = 1 reads KitUsability instead
	const rows2 = [{ which: 1, stat: IE.IE_RACE, table: null, mcol: 0, vcol: 0 }];
	const b = mkActor({ rows: rows2 }).a;
	b.Modified[IE.IE_RACE] = 8;
	assert.equal(
		b.checkUsability({ UsabilityBitmask: 0, KitUsability: 8 }),
		HCStrings.CantUseItem,
		"which 1 → KitUsability bitmask (:10172)",
	);
});

test("r1561: IE_KIT row, non-IWD2 — inactive kit skips the row; active kit resolves with mcol 0xff (:10177–10184)", () => {
	const rows = [{ which: 0, stat: IE.IE_KIT, table: "kittable", mcol: 0, vcol: 2 }];
	const { a, resolves } = mkActor({ rows });
	a.isKitInactive = () => true;
	a.Modified[IE.IE_KIT] = 0x4123;
	assert.equal(
		a.checkUsability({ UsabilityBitmask: 0xffffffff, KitUsability: 0 }),
		HCStrings.count,
		"inactive kit → row skipped (:10179)",
	);
	assert.equal(resolves.length, 0);

	a.isKitInactive = () => false;
	a.getKitIndex = (kit) => 7;
	// resolved stat 7 & itemvalue 0xffffffff → CantUseItem; mcol forced to 0xff
	assert.equal(
		a.checkUsability({ UsabilityBitmask: 0xffffffff, KitUsability: 0 }),
		HCStrings.CantUseItem,
	);
	assert.deepEqual(
		resolves[0],
		["kittable", 7, 0xff, 2],
		"GetKitIndex + mcol = 0xff (:10181–10182)",
	);
});

test("r1561: IE_KIT row, IWD2 — the kit value IS usability, masked by kitignore, no resolve (:10184–10189)", () => {
	const rows = [{ which: 1, stat: IE.IE_KIT, table: "kittable", mcol: 0, vcol: 0 }];
	const { a, resolves } = mkActor({ rows, creVersion: CREVersion.V2_2 });
	a.Modified[IE.IE_KIT] = 0x4000;
	assert.equal(
		a.checkUsability({ UsabilityBitmask: 0, KitUsability: 0x4000 }),
		HCStrings.CantUseItem,
	);
	assert.equal(resolves.length, 0, "goto no_resolve — ResolveTableValue skipped (:10188)");
	a.Modified[IE.IE_KIT] = 0x2000;
	assert.equal(a.checkUsability({ UsabilityBitmask: 0, KitUsability: 0x4000 }), HCStrings.count);
});

test("r1561: IE_CLASS row, IWD2 — class mask, UMD wand/scroll skip, kitignore accumulation (:10198–10227)", () => {
	// rows: CLASS first, then KIT (kitignore from the class row applies to the kit row)
	const rows = [
		{ which: 0, stat: IE.IE_CLASS, table: null, mcol: 0, vcol: 0 },
		{ which: 1, stat: IE.IE_KIT, table: null, mcol: 0, vcol: 0 },
	];
	const mk = (umd) => {
		const { a, resolves } = mkActor({ rows, creVersion: CREVersion.V2_2 });
		a.services.classesiwd2 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
		a.services.class2kits = { 2: { ids: [0x8000] } };
		a.getSkill = (s) => (s === IE.IE_MAGICDEVICE && umd ? 5 : 0);
		a.Modified[IE.IE_LEVELMAGE] = 1; // j=1 → cls 2 → bit 2
		a.Modified[IE.IE_LEVELTHIEF] = 1; // j=2 → cls 3 → bit 4
		a.Modified[IE.IE_KIT] = 0xc000;
		return { a, resolves };
	};
	const item = { UsabilityBitmask: 2, KitUsability: 0x8000, ItemType: 10 };

	// mask 6, itemvalue 2 → 6 & ~2 = 4 ≠ 0, kitted → kitignore |= class2kits[2].ids (0x8000),
	// then KIT row: 0xc000 & ~0x8000 = 0x4000; 0x4000 & 0x8000 = 0 → usable
	const { a } = mk(false);
	assert.equal(
		a.checkUsability(item),
		HCStrings.count,
		"kit from a usable class ignored in the kit row (:10221–10227)",
	);

	// without the class row's kitignore, the kit row would fail: 0xc000 & 0x8000 ≠ 0
	const onlyKit = mkActor({ rows: [rows[1]], creVersion: CREVersion.V2_2 }).a;
	onlyKit.Modified[IE.IE_KIT] = 0xc000;
	assert.equal(onlyKit.checkUsability(item), HCStrings.CantUseItem);

	// all class bits covered by itemvalue → CantUseItem (:10210–10211)
	const { a: b } = mk(false);
	assert.equal(
		b.checkUsability({ ...item, UsabilityBitmask: 6 }),
		HCStrings.CantUseItem,
		"mask 6 ⊆ itemvalue 6 → CantUseItem",
	);

	// unclassed (KIT 0) with a class bit outside itemvalue → row skipped (:10209)
	const { a: c } = mk(false);
	c.Modified[IE.IE_KIT] = 0;
	assert.equal(c.checkUsability(item), HCStrings.count, "KIT 0 → continue (:10209)");

	// UMD on a wand skips the class row entirely (:10204–10207)
	const { a: d } = mk(true);
	assert.equal(
		d.checkUsability({ ...item, ItemType: IT_WAND, UsabilityBitmask: 6 }),
		HCStrings.CantUseItem,
		"wand + UMD skips class row, but kit row still fails",
	);
	const rowsNoKit = [rows[0]];
	const e = mkActor({ rows: rowsNoKit, creVersion: CREVersion.V2_2 }).a;
	e.services.classesiwd2 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
	e.getSkill = (s) => (s === IE.IE_MAGICDEVICE ? 5 : 0);
	e.Modified[IE.IE_LEVELMAGE] = 1;
	e.Modified[IE.IE_KIT] = 0;
	assert.equal(
		e.checkUsability({ UsabilityBitmask: 0xffffffff, KitUsability: 0, ItemType: IT_WAND }),
		HCStrings.count,
		"UMD wand → class row skipped (:10206)",
	);
});

test("r1561: IE_CLASS row, non-IWD2 — active class (inactive duals accounted) (:10192–10195)", () => {
	const rows = [{ which: 0, stat: IE.IE_CLASS, table: null, mcol: 0, vcol: 0 }];
	const { a, resolves } = mkActor({ rows });
	a.getActiveClass = () => 9; // active class after dual-class swap
	a.Modified[IE.IE_CLASS] = 3; // raw stat differs — GetActiveClass wins
	assert.equal(
		a.checkUsability({ UsabilityBitmask: 8, KitUsability: 0 }),
		HCStrings.CantUseItem,
		"9 & 8 = 8 → CantUseItem via GetActiveClass",
	);
	assert.deepEqual(resolves[0], [null, 9, 0, 0], "stat was replaced by GetActiveClass (:10194)");
});
