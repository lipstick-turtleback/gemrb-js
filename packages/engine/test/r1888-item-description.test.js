// SPDX-License-Identifier: GPL-2.0-or-later
// r1888 — GetItemDescription (INV-16, INV-17): the IWD2 usability listing and the PST
// "NOTE:" recolouring. Oracle: InventoryCommon.py:243–368.
//
// The four tables the IWD2 arm walks are synthetic 2DA text so every mask row is
// deliberate: `aligstan` plus the common tables (classes / clastext / racetext /
// racedata) that `getCommonTables()` exposes.

import assert from "node:assert/strict";
import test from "node:test";
import { Table } from "../src/core/Table.js";
import { getItemDescription } from "../src/GUIScripts/InventoryCommon.js";

// The three mask windows GetItemDescription gates on (InventoryCommon.py:261–265):
// alignment/stance 0x3F000, race 0x3F800000, classes 0xFFF.
const ALIGSTAN = `2DA V1.0
0
        USABILITY   NAME_REF
LAWFUL  4096        1001
CHAOTIC 8192        1002
STANCE  16384       1003
NONE    0           1004
`;

const CLASSES = `2DA V1.0
0
    CLASS   USABILITY   LOWER
FIGHTER 0   1           2001
MAGE    0   2           2002
KENSEI  1   16          2003
WIZSLAY 1   64          2005
NECRO   2   32          2004
`;

const CLASSTEXT = `2DA V1.0
0
    LOWER
FIGHTER 2001
MAGE    2002
KENSEI  2003
WIZSLAY 2005
NECRO   2004
`;

// IWD2 loads racetext for BOTH CommonTables.Races and .RaceData
// (CommonTables.py:30–31), so the fixture carries NAME and USABILITY together.
const RACETEXT = `2DA V1.0
0
        NAME    USABILITY
HUMAN   3001    16777216
ELF     3002    33554432
DWARF   3003    2147483647
`;

const ALIGSTAN_TABLE = new Table(ALIGSTAN, "aligstan");

const RACEDATA = RACETEXT;

/** The svc seams the description law reads: getString + gameData.loadTable. */
function harness({ gameType = "iwd2", tables = { aligstan: ALIGSTAN_TABLE } } = {}) {
	const loaded = [];
	const svc = {
		gameType,
		// strrefs the synthetic tables use resolve to "s<N>", so the assertions can name
		// which row produced which line.
		getString: (ref) => (typeof ref === "number" ? `s${ref}` : String(ref)),
		gs: {
			gameData: {
				loadTable: (name) => {
					loaded.push(name);
					return tables[name] ?? null;
				},
			},
		},
	};
	return { svc, loaded };
}

/** The GemRB.GetItem dict GetItemDescription reads (InventoryCommon.py:244–246). */
function fakeItem({ desc = 4000, usability = 0, kits = 0 } = {}) {
	return {
		UsabilityBitmask: usability,
		KitUsability: kits,
		ItemDescIdentified: desc,
		ItemDesc: desc + 1,
	};
}

const TABLES = {
	Classes: new Table(CLASSES, "classes"),
	ClassText: new Table(CLASSTEXT, "clastext"),
	Races: new Table(RACETEXT, "racetext"),
	RaceData: new Table(RACEDATA, "racedata"),
};

/** `getItemDescription` reads `getCommonTables()`, so the four tables load once here. */
const common = await import("../src/GUIScripts/CommonTables.js");
const commonSvc = {
	gameType: "iwd2",
	hasResource: () => true,
	loadTable: (name) => {
		const map = {
			classes: TABLES.Classes,
			clastext: TABLES.ClassText,
			racetext: TABLES.Races,
			racedata: TABLES.RaceData,
			clskills: TABLES.Classes,
			xplevel: TABLES.Classes,
			strmod: TABLES.Classes,
			strmodex: TABLES.Classes,
			spldisp: TABLES.Classes,
			itemtype: TABLES.Classes,
		};
		return map[name] ?? null;
	},
};
common.resetCommonTables();
common.loadCommonTables(commonSvc);

test("The base description is the identified or the unidentified strref", () => {
	const { svc } = harness();
	const item = fakeItem({ desc: 4000 });
	assert.equal(getItemDescription(svc, item, true), "s4000");
	assert.equal(getItemDescription(svc, item, false), "s4001");
});

test("INV-16: an IWD2 item with no restrictions gets no listing", () => {
	const { svc, loaded } = harness();
	const item = fakeItem({ usability: 0 });
	assert.equal(getItemDescription(svc, item, true), "s4000");
	assert.deepEqual(loaded, [], "aligstan is not even loaded");
});

test("INV-16: the IWD2 listing names the alignment/stance rows the mask selects", () => {
	const { svc } = harness();
	const item = fakeItem({ usability: 0x1000 | 0x4000 }); // LAWFUL + STANCE
	assert.equal(
		getItemDescription(svc, item, true),
		"s4000\n\n[color=ffff00ff]s31530[/color]\n  s1001\n  s1003\n  ",
	);
});

test("INV-16: the IWD2 listing names races (racetext NAME via GTV_REF)", () => {
	const { svc } = harness();
	const item = fakeItem({ usability: 0x02000000 }); // ELF only
	assert.equal(
		getItemDescription(svc, item, true),
		"s4000\n\n[color=ffff00ff]s31530[/color]\n  s3002\n  ",
	);
	// DWARF's 0x7FFFFFFF is the signed read of the top bit, which upstream turns into
	// 0x80000000 before the test (InventoryCommon.py:304–306).
	const dwarf = fakeItem({ usability: 0x80000000 | 0x01000000 });
	assert.equal(
		getItemDescription(svc, dwarf, true),
		"s4000\n\n[color=ffff00ff]s31530[/color]\n  s3001\n  s3003\n  ",
		"the fixup makes the top bit match (HUMAN's 0x01000000 also matches)",
	);
});

test("INV-16: the IWD2 listing names base classes, and kits when only some are excluded", () => {
	const { svc } = harness();
	// 0x1 = FIGHTER's bit, and every fighter kit bit is excluded too (0x10|0x40), so
	// the class stands for all of them: upstream prints the class name alone (:360–367).
	const figherItem = fakeItem({ usability: 0x1, kits: 0x10 | 0x40 });
	assert.equal(
		getItemDescription(svc, figherItem, true),
		"s4000\n\n[color=ffff00ff]s31530[/color]\n  s2001\n  ",
	);
	// Only ONE of the fighter's two kits is excluded → the inner loop runs and names
	// just that kit (:344–358).
	const kitItem = fakeItem({ usability: 0x1, kits: 0x10 });
	assert.equal(
		getItemDescription(svc, kitItem, true),
		"s4000\n\n[color=ffff00ff]s31530[/color]\n  s2003\n  ",
	);
	// The kit arm is still gated by the ITEM's own mask (`usabilityMask > 0`, :250),
	// so kit bits on an otherwise unrestricted item print nothing at all.
	const kitOnly = fakeItem({ usability: 0x0, kits: 0x40 });
	assert.equal(getItemDescription(svc, kitOnly, true), "s4000");
});

test("INV-16: an item whose restrictions miss every table emits just the header", () => {
	const { svc } = harness();
	// 0x8000 is inside the alignment/stance window but no aligstan row sets it:
	// upstream still prints the header (:254–256).
	const item = fakeItem({ usability: 0x8000 });
	assert.equal(getItemDescription(svc, item, true), "s4000\n\n[color=ffff00ff]s31530[/color]\n  ");
});

test("INV-16: BG2 items never consult the IWD2 tables", () => {
	const { svc, loaded } = harness({ gameType: "bg2ee" });
	const item = fakeItem({ usability: 0x1 });
	assert.equal(getItemDescription(svc, item, true), "s4000");
	assert.deepEqual(loaded, []);
});

test("INV-17: PST colours every leading NOTE-style paragraph, and only that", () => {
	const { svc } = harness({ gameType: "pst" });
	const desc = "NOTE: this charm clots blood.\n\nSecond paragraph.\n";
	const item = { ItemDescIdentified: desc, UsabilityBitmask: 0, KitUsability: 0 };
	const text = getItemDescription(svc, item, true);
	// `$` under re.MULTILINE matches at the first line end, so only the prefixed LINE
	// is wrapped — the blank line after it stays outside the tags, exactly as upstream.
	assert.equal(text, "[color=ffffff]NOTE: this charm clots blood.[/color]\n\nSecond paragraph.\n");
	// The Czech translation's prefix matches the same law (four capitals + ": ").
	const czech = { ItemDescIdentified: "POZN: sraženina.\n\nZbytek.\n", UsabilityBitmask: 0 };
	assert.match(getItemDescription(svc, czech, true), /^\[color=ffffff\]POZN:/);
	// A paragraph that does not start with four capitals is untouched.
	const plain = { ItemDescIdentified: "Note: lowercase is not the law.\n", UsabilityBitmask: 0 };
	assert.equal(getItemDescription(svc, plain, true), "Note: lowercase is not the law.\n");
	// And a non-PST family never recolours.
	const bg = harness({ gameType: "bg2ee" });
	const bgItem = { ItemDescIdentified: "NOTE: untouched.\n", UsabilityBitmask: 0 };
	assert.equal(getItemDescription(bg.svc, bgItem, true), "NOTE: untouched.\n");
});

test("INV-17: the PST replacement is global (re.sub semantics), not first-match", () => {
	const { svc } = harness({ gameType: "pst" });
	const desc = "NOTE: first.\n\nWARN: second.\n\nplain tail.\n";
	const item = { ItemDescIdentified: desc, UsabilityBitmask: 0 };
	const text = getItemDescription(svc, item, true);
	assert.equal(
		text,
		"[color=ffffff]NOTE: first.[/color]\n\n[color=ffffff]WARN: second.[/color]\n\nplain tail.\n",
	);
});

test("The IWD2 arm reads aligstan once (the module global), not per call", () => {
	const { svc, loaded } = harness();
	const item = fakeItem({ usability: 0x1 });
	const before = loaded.length;
	getItemDescription(svc, item, true);
	getItemDescription(svc, item, true);
	assert.equal(loaded.length, before, "neither call loads it again");
});
