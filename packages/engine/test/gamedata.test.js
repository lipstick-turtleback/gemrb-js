// Wave-1 faithful port pins: core/GameData caching/table slice (round 320).
// Resource caches (RCCache refcounts), LoadTable caching, the 2DA rule
// helpers, and the data vocabularies. Resource transport injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { CachePath, cacheDirectory } from "@gemrb-js/formats/core/Streams/FileCache.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

import {
	Actor,
	Effect,
	FactoryObject,
	Game,
	GameData,
	GFFlags,
	IE,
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
	const gd = new GameData({
		loadSpell: (ref) => Object.assign(new Spell(), { Name: ref }),
		loadEffect: (_ref) => Object.assign(new Effect(), { Opcode: 12, Parameter1: 7 }),
		loadStore: (ref) => Object.assign(new Store(), { Name: ref, version: 10 }),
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
	assert.ok(cacheDirectory.has(`${CachePath}/STORE1.sto`), "written into CachePath");
	assert.notEqual(gd.getStore("STORE1"), store, "evicted; the next GetStore loads it again");
	assert.throws(
		() => gd.saveStore(Object.assign(new Store(), { Name: "UNCACHED" })),
		/wasn't cached/,
	);
});

test("GetCreature preserves the importer PartySlot contract (GameData.cpp:49–58)", () => {
	const calls = [];
	const actor = { Name: "ACTOR" };
	const gd = new GameData({
		loadCreature: (ref, partySlot) => {
			calls.push([ref, partySlot]);
			return ref === "ACTOR" ? actor : null;
		},
	});
	assert.equal(gd.getCreature(""), null);
	assert.equal(gd.getCreature("ACTOR", 3), actor);
	assert.equal(gd.getCreature("MISSING"), null);
	assert.deepEqual(calls, [
		["ACTOR", 3],
		["MISSING", 0],
	]);
});

test("Factory resources cache by type/name and AddFactoryResource forwards constructor args (GameData.cpp:310–349, GameData.h:168–182)", () => {
	const imageFactory = new FactoryObject("PICTURE", SClassID.IE_BMP_CLASS_ID);
	const imageCalls = [];
	const gd = new GameData({
		getImageMgr: (ref, silent) => {
			imageCalls.push([ref, silent]);
			return ref === "PICTURE" ? { getImageFactory: () => imageFactory } : null;
		},
		getResourceStream: (ref) => {
			if (ref === "OPAQUE") return { data: "opaque stream" };
			if (ref === "BROKEN") return { data: new Uint8Array(8) };
			return null;
		},
	});
	assert.equal(gd.getFactoryResource("", SClassID.IE_BMP_CLASS_ID), null);
	assert.equal(gd.getFactoryResource("PICTURE", SClassID.IE_BMP_CLASS_ID, true), imageFactory);
	assert.equal(gd.getFactoryResourceAs("picture", SClassID.IE_BMP_CLASS_ID), imageFactory);
	assert.deepEqual(imageCalls, [["PICTURE", true]], "the typed lookup reuses the cached object");
	class CustomFactory extends FactoryObject {
		constructor(name, type, marker) {
			super(name, type);
			this.marker = marker;
		}
	}
	const added = gd.addFactoryResource(CustomFactory, "EXTRA", SClassID.IE_BMP_CLASS_ID, 42);
	assert.equal(added.marker, 42);
	assert.equal(gd.getFactoryResource("extra", SClassID.IE_BMP_CLASS_ID), added);
	assert.equal(gd.getFactoryResource("MISSING", SClassID.IE_BMP_CLASS_ID), null);
	assert.equal(gd.getFactoryResource("OPAQUE", SClassID.IE_BAM_CLASS_ID), null);
	assert.equal(gd.getFactoryResource("BROKEN", SClassID.IE_BAM_CLASS_ID), null);
	assert.equal(gd.getFactoryResource("UNSUPPORTED", SClassID.IE_CRE_CLASS_ID), null);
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

// ── AbilityTables loader + Get*Bonus (round 574, Interface.cpp:75–163,3955–4041) ──

// Build a 2DA with `rows` rows (labelled 0..rows-1) and `cols` columns.
const bonus2da = (rows, cols, fn) => {
	let s = "2DA V1.0\n0\n";
	for (let c = 0; c < cols; c++) s += ` C${c}`;
	s += "\n";
	for (let r = 0; r < rows; r++) {
		s += `${r}`;
		for (let c = 0; c < cols; c++) s += ` ${fn(r, c)}`;
		s += "\n";
	}
	return new Table(s);
};

function bonusGD(services = {}) {
	const tables = {
		strmod: bonus2da(26, 4, (r, c) => r * (c + 1)),
		strmodex: bonus2da(101, 4, (r) => r),
		intmod: bonus2da(26, 5, (r, c) => r + c),
		hpconbon: bonus2da(26, 5, (r, c) => r * 10 + c),
		dexmod: bonus2da(26, 3, (r, c) => r - c),
		chrmodst: bonus2da(1, 26, (_r, c) => c * 2),
		lorebon: bonus2da(26, 1, (r) => r * 3),
		wisxpbon: bonus2da(26, 1, (r) => r * 5),
	};
	// Upstream probes Exists("wisxpbon") before reading it (Interface.cpp:132).
	return new GameData({
		loadTable: (ref) => tables[ref] ?? null,
		exists: (ref) => tables[ref] != null,
		...services,
	});
}

test("ReadAbilityTable column-major + GetStrengthBonus strmodex (Interface.cpp:140,3955)", () => {
	const gd = bonusGD();
	// strmod[row*1 + col] layout: column-major, value=row
	assert.equal(gd.getStrengthBonus(0, 10), 10);
	assert.equal(gd.getStrengthBonus(1, 10), 20);
	assert.equal(gd.getStrengthBonus(3, 10), 40);
	// value 18 adds strmodex[column*101 + ex]
	assert.equal(gd.getStrengthBonus(0, 18, 50), 18 + 50);
	assert.equal(gd.getStrengthBonus(1, 18, 100), 36 + 100);
	// clamping + bad column
	assert.equal(gd.getStrengthBonus(0, 99), 25, "value clamped to max 25");
	assert.equal(gd.getStrengthBonus(4, 10), -9999, "bad column");
	assert.equal(gd.getStrengthBonus(-1, 10), -9999);
});

test("GetDexterity/Constitution/Intelligence bonuses (Interface.cpp:3974–4011)", () => {
	const gd = bonusGD();
	assert.equal(gd.getIntelligenceBonus(2, 10), 12, "intmod row+col");
	assert.equal(gd.getIntelligenceBonus(5, 10), -9999);
	assert.equal(gd.getDexterityBonus(2, 10), 8, "dexmod row-col");
	assert.equal(gd.getDexterityBonus(3, 10), -9999);
	assert.equal(gd.getConstitutionBonus(1, 10), 101, "conmod row*10+col");
	assert.equal(gd.getConstitutionBonus(5, 10), -9999);
});

test("3ed ability bonuses use value/2-5 (Interface.cpp:3985,4001)", () => {
	const gd = bonusGD({ hasFeature: (f) => f === GFFlags.RULES_3ED });
	assert.equal(gd.getDexterityBonus(0, 18), 4, "18/2-5");
	assert.equal(gd.getConstitutionBonus(0, 16), 3, "16/2-5");
	assert.equal(gd.getConstitutionBonus(3, 16), 0, "STAT_CON_HP_REGEN → 0");
	assert.equal(gd.getLoreBonus(0, 10), 0, "no lorebon in iwd2");
});

test("REG-1: actors share the Constitution table and only the TNO rate is unscaled (Actor.cpp:3158–3171)", () => {
	let pst = false;
	let third = false;
	const hasFeature = (f) =>
		(pst && f === GFFlags.AREA_OVERRIDE) || (third && f === GFFlags.RULES_3ED);
	const gd = bonusGD({ hasFeature });
	const game = new Game({ gameData: gd, hasFeature });
	const protagonist = new Actor({ game });
	const companion = new Actor({ game });
	protagonist.setBase(IE.IE_CON, 20);
	companion.setBase(IE.IE_CON, 20);
	game.pcs = [protagonist, companion];
	assert.equal(protagonist.getConHealAmount(), 203 * game.time.defaultTicksPerSec);
	assert.ok(gd.abilityTables, "uses the canonical column-major ability cache");
	pst = true;
	assert.equal(protagonist.getConHealAmount(), 204);
	assert.equal(companion.getConHealAmount(), 203 * game.time.defaultTicksPerSec);
	third = true;
	assert.equal(protagonist.getConHealAmount(), 5, "feature dispatch uses the selected TNO column");
	assert.equal(companion.getConHealAmount(), 0, "3ed has no ordinary Constitution regeneration");
});

test("GetCharisma/Lore/Wisdom bonuses (Interface.cpp:4013–4041)", () => {
	const gd = bonusGD();
	assert.equal(gd.getCharismaBonus(5, 0), 10, "chrmodst single row, col*2");
	assert.equal(gd.getCharismaBonus(26, 0), -9999, "column > max-1");
	assert.equal(gd.getLoreBonus(0, 10), 30, "lorebon row*3");
	assert.equal(gd.getLoreBonus(1, 10), -9999, "column != 0");
	assert.equal(gd.getWisdomBonus(0, 10), 50, "wisxpbon row*5");
	assert.equal(gd.getWisdomBonus(1, 10), -9999);
	// absent wisxpbon → 0
	const gdNoWis = new GameData({
		loadTable: (ref) => (ref === "strmod" ? bonus2da(26, 4, () => 0) : null),
	});
	assert.equal(gdNoWis.getWisdomBonus(0, 10), 0, "no wisbon table");
});

test("GetBAMSprite/GetAnySprite read BAM frames, else frame 0 of a static image (GameData.cpp:284–308)", async () => {
	const { SClassID } = await import("@gemrb-js/formats/includes/SClassID.js");
	const calls = [];
	const af = {
		resRef: "BAMREF",
		SuperClassID: SClassID.IE_BAM_CLASS_ID,
		getFrame: (frame, cycle) => (calls.push(["frame", frame, cycle]), { frame, cycle }),
		getFrameWithoutCycle: (frame) => (calls.push(["flat", frame]), { flat: frame }),
	};
	const images = [];
	const gd = new GameData({
		getImageMgr: (ref) => {
			images.push(ref);
			return ref === "PICTURE" ? { getSprite2D: () => "image sprite" } : null;
		},
		getResourceStream: () => null,
	});
	gd.factory.addFactoryObject(af);
	// (unsigned short) frame / (unsigned char) cycle casts (:288–291)
	assert.deepEqual(gd.getBAMSprite("bamref", 257, 65537, true), { frame: 1, cycle: 1 });
	assert.deepEqual(gd.getBAMSprite("BAMREF", -1, 3, true), { flat: 3 });
	assert.deepEqual(calls, [
		["frame", 1, 1],
		["flat", 3],
	]);
	assert.deepEqual(gd.getAnySprite("BAMREF", 0, 2), { frame: 2, cycle: 0 });
	assert.equal(images.length, 0, "a BAM hit never reaches the image path");
	// no BAM: only frame 0 falls back to the static image (:299–306)
	assert.equal(gd.getAnySprite("PICTURE", 0, 1), null);
	assert.equal(gd.getAnySprite("PICTURE", 0, 0), "image sprite");
	assert.equal(gd.getAnySprite("MISSING", 0, 0), null);
	assert.deepEqual(images, ["PICTURE", "MISSING"]);
});

test("GetScriptedAnimation prefers the VVC, else wraps the BAM; ResName is the effect (GameData.cpp:239–257)", async (t) => {
	const { ScriptedAnimation } = await import("../src/core/ScriptedAnimation.js");
	const { SClassID } = await import("@gemrb-js/formats/includes/SClassID.js");
	const seen = [];
	const proto = ScriptedAnimation.prototype;
	const { loadVVC, loadAnimationFactory } = proto;
	proto.loadVVC = (stream) => {
		seen.push(["vvc", stream]);
		return true;
	};
	proto.loadAnimationFactory = (af, part) => {
		seen.push(["bam", af, part]);
	};
	t.after(() => {
		proto.loadVVC = loadVVC;
		proto.loadAnimationFactory = loadAnimationFactory;
	});
	const gd = new GameData({});
	gd.exists = (ref, type) => ref === "SPVVC" && type === SClassID.IE_VVC_CLASS_ID;
	gd.getResourceStream = (ref) => `stream:${ref}`;
	gd.getFactoryResourceAs = (ref) => (ref === "SPBAM" ? "factory" : null);
	assert.equal(gd.getScriptedAnimation("SPVVC", false).ResName, "SPVVC");
	assert.equal(gd.getScriptedAnimation("SPBAM", true).ResName, "SPBAM");
	assert.equal(gd.getScriptedAnimation("SPBAM", false).ResName, "SPBAM");
	assert.equal(gd.getScriptedAnimation("NONE", false), null);
	assert.deepEqual(seen, [
		["vvc", "stream:SPVVC"],
		["bam", "factory", 2],
		["bam", "factory", 0],
	]);
});
