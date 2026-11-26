// SPDX-License-Identifier: GPL-2.0-or-later
// Direct pins for the GameData / Interface.cpp cores re-verified against the
// oracle in the round-2 parity pass: save extensions, 2DA lists, animfps,
// stat-bonus resolution and the random-treasure family. Random rolls are made
// deterministic with single-element rows / *1 stacks (roll(1,1,-1)=0, RAND(1,1)=1).

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	ANI_DEFAULT_FRAMERATE,
	GameData,
	IE,
	getAnimationFPS as interfaceGetAnimationFPS,
	getListFrom2DA as interfaceGetListFrom2DA,
	protectedExtension,
	savedExtension,
	Table,
} from "../src/index.js";

// The real resource lookup is case-insensitive (2DA row names are uppercased by
// the parser, then used as subtable resrefs), so the fake loader lowercases too.
const gdWith = (tables, services = {}) => {
	const lower = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k.toLowerCase(), v]));
	return new GameData({
		loadTable: (name) => lower[String(name).toLowerCase()] ?? null,
		...services,
	});
};

const validItem = () => ({
	ItemName: 1,
	ItemNameIdentified: 1,
	ItemType: 5,
	getExtHeader: () => ({}),
});

test("SavedExtension: priority by the first-dot suffix (Interface.cpp:3052–3067)", () => {
	// canonical home moved to Interface.js (r1148)
	for (const ext of [".are", ".sto", ".wmp", ".blb"]) assert.equal(savedExtension(`file${ext}`), 2);
	for (const ext of [".tot", ".toh"]) assert.equal(savedExtension(`file${ext}`), 1);
	assert.equal(savedExtension("file.txt"), 0);
	assert.equal(savedExtension("noext"), 0);
	// compares the WHOLE remainder from the first dot, not the last extension
	assert.equal(savedExtension("x.are.bak"), 0);
	assert.equal(savedExtension("X.ARE"), 2, "case-insensitive");
});

test("ProtectedExtension: executables/libraries (Interface.cpp:3069–3081)", () => {
	for (const ext of [".exe", ".dll", ".so"]) assert.equal(protectedExtension(`file${ext}`), true);
	assert.equal(protectedExtension("data.are"), false);
	assert.equal(protectedExtension("noext"), false);
	assert.equal(protectedExtension("GAME.EXE"), true, "case-insensitive");
});

test("IsBlobSaveItem: .blb must be the final 4 chars (Interface.cpp:3888–3893)", () => {
	const gd = gdWith({});
	assert.equal(gd.isBlobSaveItem("ar0602.blb"), true);
	assert.equal(gd.isBlobSaveItem(".blb"), true);
	assert.equal(gd.isBlobSaveItem("ar0602.blb.bak"), false);
	assert.equal(gd.isBlobSaveItem("blb"), false);
	assert.equal(gd.isBlobSaveItem("ar0602.are"), false);
});

test("GetListFrom2DA: column-0 unsigned list, cached, missing → [] (Interface.cpp:4128–4150)", () => {
	const tab = new Table("2DA V1.0\n0\nVALUE\n0 10\n1 20\n2 30");
	const gd = gdWith({ myList: tab });
	// canonical law + lists cache live on Interface; boot injects the delegate
	gd.getListFrom2DAImpl = (ref) => interfaceGetListFrom2DA(gd, ref);
	assert.deepEqual(gd.getListFrom2DA("myList"), [10, 20, 30]);
	assert.deepEqual(gd.getListFrom2DA("missing"), []);
	// cached: the same array instance is returned on repeat calls
	assert.equal(gd.getListFrom2DA("myList"), gd.getListFrom2DA("myList"));
	assert.equal(gd.getListFrom2DA("missing"), gd.getListFrom2DA("missing"));
});

test("GetAnimationFPS: animfps row lookup, default on miss (Interface.cpp:4244–4257)", () => {
	const animfps = new Table("2DA V1.0\n0\nFPS\nWALK 20\nRUN 30");
	const gd = gdWith({ animfps });
	// the canonical law lives on Interface; boot injects the delegate (r1148 TDZ)
	gd.getAnimationFPSImpl = (anim) => interfaceGetAnimationFPS(gd, anim);
	assert.equal(gd.getAnimationFPS("WALK"), 20);
	assert.equal(gd.getAnimationFPS("walk"), 20, "case-insensitive ResRef compare");
	assert.equal(gd.getAnimationFPS("NOPE"), ANI_DEFAULT_FRAMERATE);
	assert.equal(gdWith({}).getAnimationFPS("WALK"), ANI_DEFAULT_FRAMERATE, "missing table");
});

test("ResolveStatBonus: checkcol -1 selects by row name (Interface.cpp:4177–4212)", () => {
	const master = new Table("2DA V1.0\n0\nSTAT CHECK READ\nstrmod STR -1 1");
	const strmod = new Table("2DA V1.0\n0\nVALUE BONUS\n18 0 2\n19 0 3");
	let seenStat = null;
	const actor = {
		getSafeStat: (stat) => {
			seenStat = stat;
			return 18;
		},
	};
	const gd = gdWith({ master, strmod });
	assert.equal(gd.resolveStatBonus(actor, "master"), 2, "re-reads safe stat 18 → bonus 2");
	assert.equal(seenStat, IE.IE_STR, "stat name resolved via the IE registry");
	// flags&1 keeps the caller-supplied value instead of re-reading
	assert.equal(gd.resolveStatBonus(actor, "master", 1, 19), 3);
	assert.equal(gd.resolveStatBonus(actor, "nope"), 0, "missing master table");
});

test("ResolveStatBonus: checkcol >= 0 uses FindTableValue (Interface.cpp:4199–4204)", () => {
	const master = new Table("2DA V1.0\n0\nSTAT CHECK READ\ndexmod DEX 0 1");
	const dexmod = new Table("2DA V1.0\n0\nVALUE BONUS\n0 15 1\n1 16 2");
	const actor = { getSafeStat: (stat) => (assert.equal(stat, IE.IE_DEX), 16) };
	const gd = gdWith({ master, dexmod });
	assert.equal(gd.resolveStatBonus(actor, "master"), 2, "findTableValue(col0, 16) → bonus 2");
});

test("ReadItemTable: row keys, prefix numbering, WeightOdds (Interface.cpp:3158–3183)", () => {
	const rt = new Table("2DA V1.0\n0\n2 3 4\nrowa SW1H01 SW1H02 SW1H03\nrowb AX1H01 AX1H02");
	const gd = gdWith({ rt });
	assert.equal(gd.readItemTable("rt", ""), true);
	const a = gd.RtRows.get("rowa");
	assert.deepEqual(a.ResRefs, ["SW1H01", "SW1H02", "SW1H03"]);
	assert.equal(a.WeightOdds, true, "odd count (3) + column title 2");
	assert.equal(gd.RtRows.get("rowb").WeightOdds, false, "even count (2)");
	// prefix numbering: Prefix + NN ((j+1)%100), lowercased keys
	const gd2 = gdWith({ rt });
	gd2.readItemTable("rt", "RND");
	assert.ok(gd2.RtRows.has("rnd01"));
	assert.ok(gd2.RtRows.has("rnd02"));
	assert.equal(gd.readItemTable("nope", ""), false, "missing table");
});

test("ReadRandomItems: gold resref + single-table / count paths (Interface.cpp:3185–3219)", () => {
	const rt = new Table("2DA V1.0\n0\n2\nrowa SW1H01");
	// row1 cell is a table name (atoi < 1) → read that table directly
	const single = new Table("2DA V1.0\n0\nNORM\n0 MISC07\n1 rt");
	const gd = gdWith({ randitem: single, rt });
	assert.equal(gd.readRandomItems(), true);
	assert.equal(gd.GoldResRef, "MISC07");
	assert.ok(gd.RtRows.has("rowa"));
	// row1 cell is a count (1) → read rows 2.. as prefixed tables
	const count = new Table("2DA V1.0\n0\nNORM\n0 MISC07\n1 1\n2 rt");
	const gd2 = gdWith({ randitem: count, rt });
	assert.equal(gd2.readRandomItems(), true);
	assert.ok(gd2.RtRows.has("201"), "prefix = row name '2' + 01");
	// missing randitem → false; star gold → false (a * cell resolves to the * default)
	assert.equal(gdWith({}).readRandomItems(), false);
	const starGold = new Table("2DA V1.0\n*\nNORM\n0 *\n1 rt");
	assert.equal(gdWith({ randitem: starGold, rt }).readRandomItems(), false);
});

test("ResolveRandomItem: gold / no_drop / regular / stack resolution (Interface.cpp:3407–3474)", () => {
	const gd = gdWith({}, { loadItem: validItem });
	gd.GoldResRef = "MISC07";
	// empty RtRows → true (no random tables loaded)
	assert.equal(gd.resolveRandomItem({ ItemResRef: "SW1H01", Usages: [0, 0, 0] }), true);
	// gold: a pure-number pick becomes GoldResRef with the amount as charges
	gd.RtRows.set("goldrow", { ResRefs: ["100"], WeightOdds: false });
	const gold = { ItemResRef: "GOLDROW", Usages: [0, 0, 0] };
	assert.equal(gd.resolveRandomItem(gold), true);
	assert.equal(gold.ItemResRef, "MISC07");
	assert.equal(gold.Usages[0], 100);
	// no_drop → false
	gd.RtRows.set("nodrop", { ResRefs: ["no_drop"], WeightOdds: false });
	assert.equal(gd.resolveRandomItem({ ItemResRef: "NODROP", Usages: [0, 0, 0] }), false);
	// regular item resolves via getItem
	gd.RtRows.set("reg", { ResRefs: ["SW1H01"], WeightOdds: false });
	const reg = { ItemResRef: "REG", Usages: [0, 0, 0] };
	assert.equal(gd.resolveRandomItem(reg), true);
	assert.equal(reg.ItemResRef, "SW1H01");
	// stack *1 → deterministic RAND(1,1)=1 charge
	gd.RtRows.set("stk", { ResRefs: ["BOLT04*1"], WeightOdds: false });
	const stk = { ItemResRef: "STK", Usages: [0, 0, 0] };
	assert.equal(gd.resolveRandomItem(stk), true);
	assert.equal(stk.ItemResRef, "BOLT04");
	assert.equal(stk.Usages[0], 1);
});

test("ResolveRandomItem: UP upgrade advances the tier (Interface.cpp:3359–3400,3436–3440)", () => {
	const gd = gdWith({}, { loadItem: validItem });
	gd.GoldResRef = "MISC07";
	gd.RtRows.set("rndm_l", { ResRefs: ["UP"], WeightOdds: false });
	gd.RtRows.set("rndm_m", { ResRefs: ["SW1H01"], WeightOdds: false });
	const itm = { ItemResRef: "RNDM_L", Usages: [0, 0, 0] };
	assert.equal(gd.resolveRandomItem(itm), true);
	assert.equal(itm.ItemResRef, "SW1H01", "tier l → m, then resolved");
});
