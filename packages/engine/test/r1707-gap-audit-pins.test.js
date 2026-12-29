// Pins for the behavioural-gap audit of 2026-12-03
// (docs/engine/archive/audits/audit-gaps-2026-12-03.md, round 1707): one test per finding —
// INV-n Inventory, GD-n Game/GameData, MAP-n Map/Scriptable.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FX_DURATION, FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	setConsoleSink,
	setConsoleWindowLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { RCCache } from "../src/core/Cache.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { EFFECT_FLAGS } from "../src/core/EffectQueue.js";
import { getDictionary } from "../src/core/Interface.js";
import { CREItem, Inventory, SLOT } from "../src/core/Inventory.js";
import { Scriptable } from "../src/core/Scriptable/Scriptable.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { AreaMap, Game, GameData, IE, Point, Table } from "../src/index.js";

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/** Capture every engine Log line while `fn` runs (Logging.cpp console-window sink). */
function captureLogs(fn) {
	const lines = [];
	setConsoleWindowLogLevel(LogLevel.DEBUG);
	setConsoleSink((msg) => lines.push(msg));
	try {
		fn();
	} finally {
		setConsoleSink(null);
	}
	return lines;
}

/** Item objects the inventory resolves: a bag, a plain item, or nothing. */
const itemFactory =
	(table = {}) =>
	(ref) =>
		table[String(ref).toUpperCase()] ?? null;

function creatureInventory(services = {}) {
	const inv = new Inventory(services);
	return inv;
}

// ---------------------------------------------------------------------------
// P1 — Inventory
// ---------------------------------------------------------------------------

test("INV-1: CountItems recurses into a bag through the storeCountItems seam", () => {
	const inv = creatureInventory({
		getItem: itemFactory({ BAG01: { ItemType: 0 } }),
		// Interface::CheckItemType — the bag item type exposes the BAG slot bit
		checkItemType: (_item, slot) => (slot === SLOT.BAG ? SLOT.BAG : 0),
		storeCountItems: (storeRef, itemRef) => (storeRef === "BAG01" && itemRef === "MISC07" ? 3 : 0),
	});
	inv.Slots = [null, { ItemResRef: "BAG01", Flags: 0, Usages: [1, 0, 0] }];
	assert.equal(inv.countItems("MISC07", false, true), 3, "bag contents are counted");
	assert.equal(inv.countItems("MISC07", false, false), 0, "checkBags=false stops at the bag");
});

test("INV-1b: an unwired storeCountItems seam logs instead of answering 0 silently", () => {
	const inv = creatureInventory({
		getItem: itemFactory({ BAG01: { ItemType: 0 } }),
		checkItemType: () => SLOT.BAG,
	});
	inv.Slots = [null, { ItemResRef: "BAG01", Flags: 0, Usages: [1, 0, 0] }];
	const lines = captureLogs(() => assert.equal(inv.countItems("MISC07", false, true), 0));
	assert.equal(lines.length, 1, "exactly one named warning (rule 12)");
	assert.match(lines[0].message, /no storeCountItems seam; bag BAG01 not counted for MISC07/);
});

test("INV-2: DestroyItem shows the centred Item Lost message for a party member only", () => {
	const shown = [];
	const inv = creatureInventory({
		getItem: itemFactory({ SW1H01: { ItemType: 0 } }),
		displaymsg: { displayMsgCentered: (ref, type, color) => shown.push({ ref, type, color }) },
	});
	inv.killSlot = (slot) => {
		inv.Slots[slot] = null;
	};
	inv.Slots = [null, Object.assign(new CREItem(), { ItemResRef: "SW1H01" })];
	const owner = { InParty: 1 };
	inv.Owner = owner;
	assert.equal(inv.destroyItem("SW1H01", 0, 0), 1);
	assert.deepEqual(shown, [{ ref: HCStrings.LostItem, type: FT.ANY, color: GUIColors.XPCHANGE }]);

	shown.length = 0;
	owner.InParty = 0;
	inv.Slots[1] = Object.assign(new CREItem(), { ItemResRef: "SW1H01" });
	inv.destroyItem("SW1H01", 0, 0);
	assert.deepEqual(shown, [], "non-party owners get no float");
});

test("INV-3: a breaking RANGED weapon vanishes; a melee one keeps its ReplacementItem", () => {
	const services = {
		hasFeature: () => false, // BG2 has no HAS_PICK_SOUND
		getItem: itemFactory({ AXE01: { ItemType: 1, ReplacementItem: "AXE02" } }),
		querySlotEffects: () => 0,
	};
	const inv = creatureInventory(services);
	inv.cacheAllWeaponInfo = () => {};
	const written = [];
	inv.setSlotItemRes = (resref) => written.push(resref);
	// BreakItemSlot reads `weaponInfo[Owner->usedLeftHand ? 1 : 0].wflags`
	const arm = (usedLeftHand, usedWflags) => {
		const weaponInfo = [
			{ wflags: 0, range: 1 },
			{ wflags: 0, range: 1 },
		];
		weaponInfo[usedLeftHand ? 1 : 0].wflags = usedWflags;
		return { InParty: 0, usedLeftHand, weaponInfo };
	};
	const axe = () => Object.assign(new CREItem(), { ItemResRef: "AXE01" });

	inv.Slots = [null, axe()];
	inv.Owner = arm(true, 2 /* WEAPON_RANGED */);
	inv.breakItemSlot(1);
	assert.deepEqual(written, [""], "ranged: removed, not replaced");

	written.length = 0;
	inv.Slots = [null, axe()];
	inv.Owner = arm(false, 1 /* WEAPON_MELEE */);
	inv.breakItemSlot(1);
	assert.deepEqual(written, ["AXE02"], "melee: ReplacementItem law applies");
});

test("INV-4: a dropped gold pile is a sanitized CREItem, not a bare literal", () => {
	const added = [];
	const map = { addItemToLocation: (_loc, item) => added.push(item) };
	const inv = creatureInventory({
		gameData: { GoldResRef: "MISC07" },
		getItem: itemFactory({ MISC07: { ItemType: 0, MaxStackAmount: 1000 } }),
	});
	inv.Owner = { InParty: 0, BaseStats: { [IE.IE_GOLD]: 250 } };
	inv.Slots = [];
	assert.equal(inv.dropItemAtLocation("", 0, map, new Point(1, 1)), false, "nothing droppable");
	assert.equal(added.length, 1);
	const pile = added[0];
	assert.ok(pile instanceof CREItem, "a real CREItem (Weight/MaxStackAmount/Expired)");
	assert.equal(pile.ItemResRef, "MISC07");
	assert.equal(pile.Usages[0], 250);
	assert.equal(pile.Weight, -1, "CREItem's invalid-weight default survives");
	assert.equal(pile.MaxStackAmount, 1000, "SanitizeItem cached MISC07's stack limit");
	assert.equal(inv.Owner.BaseStats[IE.IE_GOLD], 0, "the gold leaves the owner");
});

test("INV-5: a missing launcher resets wi.range instead of keeping a stale one", () => {
	const ammo = {
		ItemResRef: "AMMO01",
		ItemType: 2,
		Enchantment: 0,
		WeaProf: 0,
		getExtHeaderCount: () => 1,
		getExtHeader: () => ({ AttackType: 2 /* ITEM_AT.PROJECTILE */, Range: 0, RechargeFlags: 0 }),
	};
	const inv = creatureInventory({
		getItem: itemFactory({ AMMO01: ammo }),
		querySlotEffects: () => 0,
	});
	const dart = Object.assign(new CREItem(), { ItemResRef: "AMMO01" });
	inv.Slots = [dart, null];
	inv.Owner = {
		weaponInfo: [
			{ wflags: 0, range: 99 },
			{ wflags: 0, range: 0 },
		],
		PCStats: { getHeaderForSlot: () => 0 },
		isDualWielding: () => false,
	};
	let usedWeaponCalls = 0;
	inv.getUsedWeapon = (leftOrRight) => {
		usedWeaponCalls++;
		// first call: the thrown item itself; the launcher lookup finds nothing
		if (leftOrRight || usedWeaponCalls > 1) return { item: null, slot: -1 };
		return { item: dart, slot: 0 };
	};
	inv.getEquippedSlot = () => 0;
	const lines = captureLogs(() => inv.cacheWeaponInfo(false));
	assert.equal(inv.Owner.weaponInfo[0].range, 0, "range reset, not inherited from the last weapon");
	assert.ok(
		lines.some((l) => /CacheWeaponInfo: ranged weapon AMMO01 has no launcher/.test(l.message)),
		"the invariant break is named (the two upstream asserts)",
	);
});

test("INV-6: Item.GetEffectBlock forces PRESET for an EFFECT_PRESET_TARGET opcode", async () => {
	// the real EffectQueue, as EffectQueueFactory gives every actor
	const { makeDefaultEffectQueue } = await import("@gemrb-js/formats/core/EffectQueueFactory.js");
	const item = new Item();
	item.equipping_features = [
		{
			Opcode: 40,
			Target: FX_TARGET.OTHER_SIDE,
			Projectile: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			Duration: 0,
			Parameter1: 0,
			Parameter2: 0,
			Parameter3: 0,
			Parameter4: 0,
			clone() {
				return { ...this };
			},
		},
	];
	const applied = [];
	const block = item.getEffectBlock({ Type: 0, getGlobalID: () => 1 }, new Point(0, 0), -1, 1, 0, {
		opcodeFlags: (opcode) => (opcode === 40 ? EFFECT_FLAGS.PRESET_TARGET : 0),
		makeQueue: () => makeDefaultEffectQueue(),
		applyEffectQueue: (queue) => applied.push(queue.getEffectsCount()),
	});
	// PRESET keeps the effect in the projectile queue but re-targets it (Item.cpp:76–78)
	assert.deepEqual(applied, [], "not the self queue");
	assert.equal(block.getEffectsCount(), 1, "one projectile effect");
	assert.equal(block.effects[0].Target, FX_TARGET.PRESET, "the override rewrote its target");
});

// ---------------------------------------------------------------------------
// P1 — Game / GameData
// ---------------------------------------------------------------------------

/** A GameData over a fake randitem table pair, as the existing core pins build it. */
function randomItemData(tables) {
	const data = new GameData({
		log: () => {},
		loadTable: (name) => tables[name] ?? null,
		loadItem: (ref) => ({
			ItemName: 1,
			ItemNameIdentified: 1,
			ItemType: 0,
			getExtHeader: () => ({}),
		}),
		getItem: () => null,
		freeItem: () => {},
	});
	return data;
}

test("GD-1: ResolveRandomItem recognises a lowercase `up` cell (case-insensitive ResRef compare)", () => {
	const data = randomItemData({});
	data.GoldResRef = "MISC07";
	data.RtRows.set("rndm_l", { ResRefs: ["up"], WeightOdds: false });
	data.RtRows.set("rndm_m", { ResRefs: ["SW1H01"], WeightOdds: false });
	const itm = { ItemResRef: "RNDM_L", Usages: [0, 0, 0] };
	assert.equal(data.resolveRandomItem(itm), true);
	assert.equal(itm.ItemResRef, "SW1H01", "lowercase up advanced tier l → m like `UP` does");

	// and the same for a lowercase no_drop cell
	data.RtRows.set("nodrop", { ResRefs: ["NO_DROP"], WeightOdds: false });
	assert.equal(data.resolveRandomItem({ ItemResRef: "NODROP", Usages: [0, 0, 0] }), false);
});

test("GD-2: SetExpansion(0) sets PlayMode 2 and re-places every PC", () => {
	const placed = [];
	const game = new Game({ gameData: randomItemData({}) });
	game.initActorPos = (actor) => placed.push(actor.InParty);
	game.pcs = [
		{ InParty: 1, PCStats: {} },
		{ InParty: 2, PCStats: {} },
	];
	game.setExpansion(0);
	assert.deepEqual(placed, [2, 1], "`while (i--)` visits size-1 … 0 (Game.cpp:2463)");
	assert.equal(getDictionary().get("PlayMode"), 2, "the PlayMode hack (Game.cpp:2461)");
});

test("GD-2b: SetExpansion(n) only upgrades and never re-places the party", () => {
	const placed = [];
	const game = new Game({ gameData: randomItemData({}) });
	game.initActorPos = () => placed.push(1);
	game.pcs = [{ InParty: 1, PCStats: {} }];
	game.setExpansion(2);
	assert.equal(game.expansion, 2);
	assert.deepEqual(placed, [], "no case for a non-zero value");
	game.setExpansion(1);
	assert.equal(game.expansion, 2, "a lower value never downgrades");
});

test("GD-3: entering an area runs Maze.CustomizeArea for an AREA_OVERRIDE game only", () => {
	const calls = [];
	const makeGame = (hasFeature) => {
		const game = new Game({
			gameData: randomItemData({}),
			hasFeature,
			guiScriptEngine: { runFunction: (module, fn) => calls.push([module, fn]) },
		});
		game.maps = [
			{
				getScriptRef: () => "AR0000",
				getScriptName: () => "AR0000",
				changeMap() {},
				setupAmbients() {},
				masterArea: false,
			},
		];
		game.changeSong = () => {};
		game.infravision = () => {};
		game.setMap = () => {};
		game.placePersistents = () => {};
		return game;
	};
	// Game.cpp:709–717 guards on GFFlags::AREA_OVERRIDE
	makeGame((flag) => flag === GFFlags.AREA_OVERRIDE).getMap("AR0000", true);
	assert.deepEqual(calls, [["Maze", "CustomizeArea"]]);
	calls.length = 0;
	makeGame(() => false).getMap("AR0000", true);
	assert.deepEqual(calls, [], "a non-override game runs no area customization");
});

test("GD-4: the constructor fills restmovies from restmov.2da column 0 (GetDream's law)", () => {
	const restmov = new Table(
		"2DA V1.0\n*\nDAY NIGHT\nDREAM0 D0 N0\nDREAM1 D1 N1\nDREAM2 D2 N2\nDREAM3 D3 N3",
	);
	const game = new Game({
		gameData: randomItemData({}),
		loadTable: (name) => (name === "restmov" ? restmov : null),
	});
	assert.ok(game.restmovies.length >= 8, "the Game.h array has its eight rows");
	assert.equal(game.restmovies[0], "D0", "restmov column 0, row 0");
	assert.equal(game.restmovies[3], "D3", "…and row 3");
	// an area without its own Dream block falls back to its area-type row
	const dream = game.getDream({ AreaType: 8 /* AT_FOREST */, dreams: [] });
	assert.equal(dream, game.restmovies[1], "restmovies[(AreaType & mask) >> 3]");
});

test("GD-5: the GetSpellProt sentinel keeps stat = USHRT_MAX (its doc said all-zero)", () => {
	const data = randomItemData({});
	assert.equal(data.getSpellProt(9999).stat, 0xffff, "GameData.h:43 default member init");
	const doc = readFileSync(new URL("../src/core/GameData.js", import.meta.url).pathname, "utf8");
	assert.ok(doc.includes("stat = USHRT_MAX"), "the comment names the real value");
	assert.ok(!doc.includes("badEntry (all fields zero"), "and no longer claims zeroes");
});

test("GD-6: the ResRef caches are case-insensitive, so one entry serves every spelling", () => {
	const cache = new RCCache((key) => String(key).toUpperCase());
	const value = { id: 1 };
	assert.deepEqual(cache.setAt("SWORD01", value), { value, inserted: true });
	assert.equal(cache.getResource("sword01"), value, "another case hits the same entry");
	assert.equal(cache.refCount("Sword01"), 2, "and bumps the same refCount");
	assert.equal(cache.decRef("sWoRd01", true), 1);
	assert.equal(cache.decRef("SWORD01", true), 0, "DecRef(…, true) now evicts at zero");
	assert.equal(cache.getResource("sword01"), null);
	const data = randomItemData({});
	assert.equal(typeof data.ItemCache.hash, "function", "ItemCache keyed like CstrHashCI");
	assert.equal(typeof data.SpellCache.hash, "function", "SpellCache keyed like CstrHashCI");
});

test("GD-7: ConsolidateParty releases the bardsong spell it fetched", () => {
	const freed = [];
	const song = { SpellType: 5 /* IE_SPL_SONG */, Name: "Bardsong" };
	const game = new Game({
		gameData: {
			getSpell: () => song,
			freeSpell: (spell, ref, free) => freed.push([spell.Name, ref, free]),
		},
	});
	game.pcs = [
		{
			InParty: 1,
			PCStats: { QuickSpells: ["SPWI001"] },
			Modal: { State: 1 },
			refreshEffects() {},
			setModalSpell() {},
		},
	];
	game.consolidateParty();
	assert.deepEqual(freed, [["Bardsong", "SPWI001", false]], "GetSpell/FreeSpell paired");
});

// ---------------------------------------------------------------------------
// P1/P2 — Map / Scriptable
// ---------------------------------------------------------------------------

test("MAP-1: the NPCBump fallback effect uses the seconds timing mode, not ticks", () => {
	const src = readFileSync(new URL("../src/core/Map.js", import.meta.url).pathname, "utf8");
	const start = src.indexOf("applyNPCBump(actor, game)");
	assert.ok(start > 0, "the NPCBump fallback exists");
	const body = src.slice(start, src.indexOf("DeleteActor (Map.cpp", start));
	assert.ok(
		body.includes("FX_DURATION.INSTANT_LIMITED)"),
		"cf82209b, Map.cpp line 554's FX_DURATION_INSTANT_LIMITED (0)",
	);
	assert.ok(
		!body.includes("INSTANT_LIMITED_TICKS"),
		"the ticks mode (10) would expire the nudge after round_sec ticks, not seconds",
	);
});

test("MAP-2: painting a search map with no tile props warns once instead of vanishing", () => {
	const map = new AreaMap("area", null, {});
	const actor = { Pos: new Point(16, 16), SMPos: { x: 0, y: 0 } };
	const lines = captureLogs(() => {
		map.clearSearchMapFor(actor);
		map.blockSearchMapFor(actor);
	});
	assert.equal(lines.length, 1, "one named warning per map (rule 12), no second limb");
	assert.match(lines[0].message, /has no tile properties; actor footprints not painted/);
});

test("MAP-3: a dead script's slot is released after Update (documented deviation)", () => {
	// Scriptable.cpp:352–357 keeps a dead script in its slot (the Holder copy means
	// `script.reset()` only drops the local reference) and GameScript::Update has no
	// `dead` test, so upstream keeps re-evaluating it. The port follows the header's
	// intent (GameScript.h:367 "should be deleted when done running") and releases it —
	// recorded in docs/engine/decisions.md (r1707).
	const calls = [];
	const scriptable = new Scriptable(2 /* ST_TRIGGER */, { hasFeature: () => false });
	const script = {
		dead: true,
		update: () => {
			calls.push(1);
			return false;
		},
		getName: () => "selfcleared",
		dispose() {
			this.disposed = true;
		},
	};
	scriptable.Scripts[0] = script;
	scriptable.executeScript(1);
	assert.equal(script.disposed, true, "disposed so its cached BCS is released");
	assert.equal(scriptable.Scripts[0], null, "and the slot no longer holds it");
	scriptable.executeScript(1);
	assert.equal(calls.length, 1, "a self-cleared script does not run again");
});

test("MAP-4: AddActor derives walk speed whether or not the search map was decoded", () => {
	const map = new AreaMap("area", null, {}); // deliberately no tileProps
	const speeds = [];
	const actor = {
		InParty: 0,
		Pos: new Point(16, 16),
		setMap() {},
		setSpeed: (feedback) => speeds.push(feedback),
	};
	map.addActor(actor, true);
	assert.deepEqual(speeds, [false], "unconditional (recorded W-4 deviation), not tileProps-gated");
});

test("MAP-5: UpdateFog without a fog bitmap still runs the actor/spawn pass", () => {
	const map = new AreaMap("area", null, {});
	assert.ok(!map.visibleBitmap, "this map has no decoded fog bitmap");
	const spawn = { id: "spawn" };
	const triggered = [];
	let explored = 0;
	map.spawns = [spawn]; // Map.cpp:3109–3111 triggers points from the map's own list, in order
	map.getSpawnRadius = () => spawn;
	map.triggerSpawn = (s) => triggered.push(s);
	map.exploreMapChunk = () => {
		explored++;
		return false;
	};
	map.actors = [
		{
			Modified: { [IE.IE_EXPLORE]: 1, [IE.IE_STATE_ID]: 0 },
			getAnims: () => ({ getCircleSize: () => 1 }),
			getVisualRange: () => 5,
			SMPos: { x: 1, y: 1 },
			Pos: new Point(32, 32),
		},
	];
	const lines = captureLogs(() => map.updateFog());
	assert.equal(explored, 1, "the exploration pass ran");
	assert.deepEqual(triggered, [spawn], "TriggerSpawn ran despite the missing bitmap");
	assert.equal(lines.length, 1, "and the missing bitmap is named once (rule 12)");
});
