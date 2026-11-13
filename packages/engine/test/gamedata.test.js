// Wave-1 faithful port pins: core/GameData caching/table slice (round 320).
// Resource caches (RCCache refcounts), LoadTable caching, the 2DA rule
// helpers, and the data vocabularies. Resource transport injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Effect,
	GameData,
	Item,
	SevenEyes,
	SpecialSpell,
	Spell,
	Store,
	Table,
	WS,
	WSB,
} from "../src/index.js";

const t2da = (text) => new Table(text);

test("LoadTable caches (GameData.cpp:108–129)", () => {
	let loads = 0;
	const gd = new GameData({
		loadTable: (ref) => {
			loads++;
			return ref === "miscrule" ? t2da("2DA V1.0\n0\n  VALUE\nRULE  42\n") : null;
		},
	});
	const a = gd.loadTable("miscrule");
	const b = gd.loadTable("miscrule");
	assert.equal(a, b);
	assert.equal(loads, 1, "cached after first load");
	assert.equal(gd.loadTable("missing"), null);
});

test("GetItem/FreeItem RCCache refcounts (GameData.cpp:150–177)", () => {
	const gd = new GameData({
		loadItem: (ref) => Object.assign(new Item(), { Name: ref, Weight: 3 }),
	});
	assert.equal(gd.getItem(""), null);
	const it = gd.getItem("SW1H01");
	assert.equal(it.Name, "SW1H01");
	assert.equal(gd.ItemCache.refCount("SW1H01"), 1);
	const it2 = gd.getItem("SW1H01");
	assert.equal(it2, it, "cached instance");
	assert.equal(gd.ItemCache.refCount("SW1H01"), 2, "GetItem bumps refcount");
	gd.freeItem(it, "SW1H01", false);
	assert.equal(gd.ItemCache.refCount("SW1H01"), 1);
	gd.freeItem(it, "SW1H01", true);
	assert.equal(gd.ItemCache.refCount("SW1H01"), -1, "evicted when count hits 0 with remove");
});

test("GetSpell + GetEffect clone + GetStore/SaveStore (GameData.cpp:179–400)", () => {
	const saved = [];
	const gd = new GameData({
		loadSpell: (ref) => Object.assign(new Spell(), { Name: ref }),
		loadEffect: (_ref) => Object.assign(new Effect(), { Opcode: 12, Parameter1: 7 }),
		loadStore: (ref) => Object.assign(new Store(), { Name: ref }),
		saveStore: (s) => saved.push(s.Name),
	});
	assert.equal(gd.getSpell("SPWI113").Name, "SPWI113");
	const fx1 = gd.getEffect("EFF1");
	const fx2 = gd.getEffect("EFF1");
	assert.equal(fx1.Opcode, 12);
	assert.notEqual(fx1, fx2, "fresh copy each call");
	fx2.Parameter1 = 99;
	assert.equal(gd.getEffect("EFF1").Parameter1, 7, "cache untouched");
	const store = gd.getStore("STORE1");
	assert.equal(gd.getStore("STORE1"), store, "cached");
	gd.saveStore(store);
	assert.deepEqual(saved, ["STORE1"]);
	assert.throws(
		() => gd.saveStore(Object.assign(new Store(), { Name: "UNCACHED" })),
		/wasn't cached/,
	);
});

test("GetMiscRule + GetReputationMod clamp (GameData.cpp:672–686,995–1001)", () => {
	const gd = new GameData({
		loadTable: (ref) => {
			if (ref === "miscrule") return t2da("2DA V1.0\n0\n  VALUE\nITEM_CASTERLEVEL  10\n");
			if (ref === "reputati") return t2da("2DA V1.0\n0\n  MOD\n0  -5\n1  0\n19  7\n");
			return null;
		},
		getReputation: () => 100,
	});
	assert.equal(gd.getMiscRule("ITEM_CASTERLEVEL"), 10);
	// reputation 100 → 100/10-1 = 9
	assert.equal(gd.getReputationMod(0), 0, "row 9 default... use defined rows");
	const gd2 = new GameData({
		loadTable: () => t2da("2DA V1.0\n0\n  MOD\n0  -5\n1  3\n"),
		getReputation: () => 20,
	});
	assert.equal(gd2.getReputationMod(0), 3, "20/10-1 = 1");
	const gd3 = new GameData({
		loadTable: () =>
			t2da(
				"2DA V1.0\n0\n  MOD\n" +
					Array.from({ length: 20 }, (_, i) => `${i}  ${i === 19 ? 7 : 0}`).join("\n") +
					"\n",
			),
		getReputation: () => 999,
	});
	assert.equal(gd3.getReputationMod(0), 7, "clamped to row 19");
});

test("GetSpecialSpell + CheckSpecialSpell (GameData.cpp:717–770)", () => {
	const gd = new GameData({
		loadTable: (ref) =>
			ref === "splspec"
				? t2da("2DA V1.0\n0\n  FLAGS AMOUNT LIMIT\nSPWI111  1  0  0\nSPWI112  2  0  0\n")
				: null,
	});
	assert.equal(gd.getSpecialSpell("SPWI111"), SpecialSpell.Identify);
	assert.equal(gd.getSpecialSpell("SPWI112"), SpecialSpell.Silence);
	assert.equal(gd.getSpecialSpell("NOPE"), 0);
	const silenced = { checkSilenced: () => true };
	assert.equal(
		gd.checkSpecialSpell("SPWI111", silenced),
		SpecialSpell.Identify,
		"identify always disabled",
	);
	// a normal spell (no Silence flag) disabled when silenced
	const gd2 = new GameData({
		loadTable: () => t2da("2DA V1.0\n0\n  FLAGS AMOUNT LIMIT\nSPWI113  0  0  0\n"),
	});
	assert.equal(gd2.checkSpecialSpell("SPWI113", silenced), SpecialSpell.Silence);
	assert.equal(gd2.checkSpecialSpell("SPWI113", { checkSilenced: () => false }), 0);
});

test("GetSurgeSpell + GetWeaponStyleBonus + GetWSpecialBonus (GameData.cpp:772–894)", () => {
	const gd = new GameData({
		loadTable: (ref) => {
			if (ref === "wildmag")
				return t2da("2DA V1.0\n0\n  SPELL MESSAGE\n0  SPWI101  500\n1  SPWI102  501\n");
			if (ref === "stylbonu") return t2da("2DA V1.0\n0\n  DAMAGE_RIGHT SPEED\nTWOHANDED-2  3  1\n");
			if (ref === "wspecial") return t2da("2DA V1.0\n0\n  B0 B1\n0  0  0\n1  2  1\n2  4  2\n");
			return null;
		},
	});
	assert.deepEqual(gd.getSurgeSpell(1), { spell: "SPWI102", message: 501 });
	assert.equal(gd.getWeaponStyleBonus(WS.TwoHanded, 2, WSB.DamageRight), 3);
	assert.equal(gd.getWeaponStyleBonus(WS.None, 2, WSB.DamageRight), 0);
	assert.equal(gd.getWSpecialBonus(0, 1), 2);
	assert.equal(gd.getWSpecialBonus(0, 99), 4, "stars clamped to last row");
});

test("GetBonusSpells + GetWeaponStyleAPRBonus encoding + GetItemAnimation", () => {
	const gd = new GameData({
		loadTable: (ref) => {
			if (ref === "mxsplwis") return t2da("2DA V1.0\n0\n  L1 L2\n13  1  0\n14  2  1\n");
			if (ref === "wspatck") return t2da("2DA V1.0\n0\n  C0 C1\n0  1  -1\n1  2  0\n");
			if (ref === "itemanim") return t2da("2DA V1.0\n0\n  ANIM\nSW1H01  5\n");
			return null;
		},
		getMaximumAbility: () => 25,
	});
	assert.deepEqual(gd.getBonusSpells(14), [2, 1]);
	assert.deepEqual(gd.getBonusSpells(0), new Array(9).fill(0), "ability 0 → no bonus");
	// wspatck: 1 → 2, -1 → -2*(-1)-1 = 1
	assert.equal(gd.getWeaponStyleAPRBonus(0, 0), 2);
	assert.equal(gd.getWeaponStyleAPRBonus(0, 1), 1);
	assert.equal(gd.getWeaponStyleAPRBonus(99, 99), 0, "clamped to last cell (1,1)=0");
	assert.equal(gd.getItemAnimation("SW1H01"), 5);
	assert.equal(gd.getItemAnimation("NOPE"), 0);
});

test("GameData vocabularies (GameData.h:38–81)", () => {
	assert.equal(SevenEyes.length, 7);
	assert.equal(SevenEyes[0], "spin126");
	assert.equal(WS.TwoWeapons, 4);
	assert.equal(WSB.CriticalRoll, 7);
	assert.equal(SpecialSpell.NoClone, 128);
	const gd = new GameData();
	gd.setStepTime(15);
	gd.setTextSpeed(30);
	assert.equal(gd.getStepTime(), 15);
	assert.equal(gd.getTextSpeed(), 30);
});
