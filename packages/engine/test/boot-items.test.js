// Boot item-use pins (docs/engine/boot-plan.md "item-use actions"): the ported
// UseItem chain (action → Actor.useItem → projectile → effects → ChargeItem) on
// the real demo disc, plus the string/resref parameter union (GameScript.h:196).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView, Point } from "@grb/engine";
import { bootEngine } from "../src/boot.js";
import { TargetMode } from "../src/core/GUI/GameControl.js";
import { CHG } from "../src/core/Item.js";
import { getOrient } from "../src/core/Orientation.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;

async function bootItemArena() {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null);
	const pump = (ticks) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
		}
	};
	return { eng, map, pump };
}

test("action string/resref parameters are one union field (GameScript.h:196)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootItemArena();
	const action = eng.textCompiler.generateAction('UseItem("POTN08",Myself)');
	assert.equal(action.string0Parameter, "potn08");
	assert.equal(action.resref0Parameter, "potn08", "resref0 aliases string0 (upstream union)");
	action.resref0Parameter = "POTN09";
	assert.equal(action.string0Parameter, "POTN09", "writes through the alias");
});

test("resistance scroll: UseItem applies the resistance bonus (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootItemArena();
	await eng.cache.prefetchItem("SCRL03");
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	// the fighter kit already carries one SCRL03 at slot 19 (a stack of 1); adding
	// another would merge into a stack of 2 (sanitizeItem sets MaxStackAmount).
	assert.equal(fighter.inventory.Slots[19].ItemResRef, "SCRL03");
	const before = fighter.getStat(17 /* IE_RESISTACID */);
	assert.ok(eng.useItemCommand(fighter, "SCRL03")); // self-use
	pump(80);
	assert.equal(
		fighter.getStat(17 /* IE_RESISTACID */),
		before + 50,
		"Scroll of Acid Resistance +50",
	);
	assert.equal(fighter.inventory.Slots[19], null, "scroll consumed");
});

test("cast-spell scroll: ForceSpellRES casts the spell at the target (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootItemArena();
	await eng.cache.prefetchItem("SCRL1B");
	await eng.cache.prefetchSpell("SPWI217"); // Agannazar's Scorcher
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3720, y: 2878 }, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null);
	foe.InternalFlags |= 0x10000 | 0x40000;
	fighter.inventory.addSlotItemRes("SCRL1B", 20, -1, 0, 0);
	const hp0 = foe.getStat(0);
	// the demo gemact.ids lacks ForceSpellRES — the vendored shared fallback supplies it
	assert.ok(eng.useItemCommand(fighter, "SCRL1B", foe));
	pump(250);
	// MEPFIR01 (fire mephit) has 125% RESISTFIRE (IE 14); with dmginfo.2da wired
	// (r1333) HandleDamageTypeMods resists the full 3d6 fire damage → DR_IMMUNE
	// (Actor.cpp:7858–7867) — the same outcome upstream has on the demo disc.
	assert.equal(foe.getStat(0), hp0, "fire-immune mephit takes no scorcher damage");
	assert.equal(fighter.inventory.Slots[20], null, "scroll consumed");
});

test("Potion of Healing: UseItem heals and the charge breaks the item (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootItemArena();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	const invSlot = fighter.inventory.Slots.findIndex((s) => s?.ItemResRef === "POTN08");
	assert.ok(invSlot >= 0, "kit carries a Potion of Healing");
	assert.equal(fighter.inventory.Slots[invSlot].Usages[0], 1, "default charge (-1 → item default)");
	// the charge law: 1-charge potion → CHG_BREAK on expend
	const itm = eng.gameData.getItem("POTN08", true);
	assert.equal(itm.getExtHeader(0).ChargeDepletion, CHG.BREAK);
	assert.equal(itm.useCharge([1], 0, true), CHG.BREAK);
	// wound and drink
	fighter.damage(20, 0, null, 0, 0, 0, 0);
	const hp0 = fighter.getStat(0);
	assert.ok(hp0 < fighter.getStat(1), "fighter wounded");
	fighter.commandActor(eng.textCompiler.generateActionDirect('UseItem("POTN08",Myself)', fighter));
	pump(100);
	assert.ok(fighter.getStat(0) > hp0, "potion healed");
	assert.equal(fighter.inventory.Slots[invSlot], null, "CHG_BREAK consumed the potion");
});

test("ground item use compiles the action and fires a charged projectile at the clicked point", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { eng, map } = await bootItemArena();
	const caster = eng.createPartyMember({ classId: 1, level: 7, name: "MAGE" });
	caster.setPos(new Point(3666, 2878));
	map.addActor(caster, true);
	eng.game.joinParty(caster);
	eng.game.selectActor(caster, true);
	const slot = eng.slotLayout().quick[0];
	caster.inventory.addSlotItemRes("WAND05", slot, 2, 0, 0);
	const item = caster.inventory.getSlotItem(slot);
	assert.equal(item.Usages[0], 2);

	const target = new Point(caster.Pos.x + 80, caster.Pos.y);
	const launches = [];
	const addProjectile = map.addProjectile.bind(map);
	map.addProjectile = (projectile, from, to) => {
		launches.push(to);
		return addProjectile(projectile, from, to);
	};
	assert.equal(eng.useItem(caster, slot, 0), true);
	assert.equal(eng.control.getTargetMode(), TargetMode.Cast);
	assert.deepEqual(launches, []);
	eng.control.performSelectedAction(target);
	assert.equal(eng.control.getTargetMode(), TargetMode.None);
	caster.processActions(eng.scriptRuntime);
	assert.deepEqual(launches, [target]);
	assert.equal(item.Usages[0], 1);
	assert.equal(caster.getOrientation(), getOrient(caster.Pos, target));
});

test("HasItem checks bags by item type, so a sword is not opened as a store (Interface.cpp:3011–3014)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map } = await bootItemArena();
	const pc = eng.createPartyMember({ classId: 2, level: 3, animId: 0x6000, name: "F" });
	map.addActor(pc, true); // Myself resolves on the actor's area
	const stores = [];
	const peek = eng.cache.peekStore;
	eng.cache.peekStore = (ref) => (stores.push(ref), peek(ref));
	assert.equal(eng.scriptRuntime.evaluateString(pc, 'HasItem("POTN08",Myself)'), 1);
	assert.equal(eng.scriptRuntime.evaluateString(pc, 'HasItem("MISC01",Myself)'), 0);
	assert.deepEqual(stores, [], "the fighter carries no bags: no STO lookups");
});

test("actors read IDS symbols: the racial kill counter's race name (Actor.cpp:5873, GetVarName :5510)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const actor = eng.game.getMap("AR0602", true).actors[0];
	const race = actor.services.loadSymbol("race");
	assert.notEqual(race, -1, "loadSymbol was unset: KILL_<RACE>_CNT never counted");
	assert.equal(race.getValue(1).toUpperCase(), "HUMAN");
	assert.equal(actor.services.loadSymbol("NOSUCHIDS"), -1);
});

test("engine displaymsg output reaches the host sink; Game reads the dictionary (DisplayMessage.cpp:199)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const { GUIColors } = await import("../src/core/DisplayMessage.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const said = [];
	eng.onDisplayString = (text) => said.push(text);
	// the demo's own strings.2da has HEALING_REST at -1 (game data beats unhardcoded); use DOORLOCKED
	eng.game.services.displaymsg.displayConstantString(HCStrings.DoorLocked, GUIColors.WHITE);
	const dm = eng.game.services.displaymsg;
	const ref = dm.getStringReference(HCStrings.DoorLocked);
	assert.equal(
		said.length,
		1,
		`no sink: ref ${ref} text ${JSON.stringify(dm.services.getString?.(ref))} sink ${typeof dm.services.displayMessage}`,
	);
	assert.ok(said[0].length > 0);
	assert.equal(
		eng.game.services.getDictionary("Heal Party on Rest", 7),
		eng.dictionary.get("Heal Party on Rest"),
	);
	assert.equal(eng.game.services.getDictionary("GRB_TEST_MISSING_VARIABLE", 7), 7);
	assert.ok(eng.game.services.getTokenDictionary() instanceof Map);
});

test("boot reads the random treasure tables (Interface.cpp:611–615 ReadRandomItems)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	assert.ok(eng.gameData.RtRows.size > 0, "RtRows was empty: no random item ever resolved");
	assert.ok(eng.gameData.GoldResRef);
});

test("DisableSpriteDither reaches the maps through core->DitherSprites (Interface.h:696, Map.cpp:1436)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { eng, map } = await bootItemArena();
	const rt = eng.game.services.scriptRuntime;
	assert.equal(map.services.ditherSprites, true, "default true");
	rt.ditherSprites = false;
	assert.equal(
		map.services.ditherSprites,
		false,
		"the action wrote a runtime field the map never read",
	);
	rt.ditherSprites = true;
});

test("SetWorldmap swaps the world map and keeps area status (Interface.cpp:2624–2650)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.loadCampaignTemplate(); // UpdateWorldMap carries status from the loaded campaign map.
	const rt = eng.game.services.scriptRuntime;
	eng.game.currentArea = "AR0602";
	rt.updateWorldMap("worldmap");
	const wm = rt.worldmap;
	assert.ok(wm, "the hook was unset: SetWorldmap did nothing");
	const first = wm.getEntry(0);
	first.setAreaStatus(0x4, 1 /* BitOp.SET */);
	rt.updateWorldMap("worldmap");
	assert.notEqual(rt.worldmap, wm, "a fresh map was swapped in");
	assert.equal(rt.worldmap.getArea(first.AreaResRef).getAreaStatus(), 0x4, "status carried over");
});

test("a silent GetItem probe logs nothing; a bad random item logs upstream's error (Interface.cpp:3427)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const lines = [];
	const capture = {
		...quiet,
		warning: (owner, ...a) => lines.push(["warning", owner, a.join(" ")]),
		error: (owner, ...a) => lines.push(["error", owner, a.join(" ")]),
		message: (owner, ...a) => lines.push(["message", owner, a.join(" ")]),
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: capture,
	});
	lines.length = 0;
	assert.equal(eng.gameData.getItem("NOSUCH01", true), null);
	assert.equal(lines.filter((l) => /NOSUCH01/.test(l[2])).length, 0, "silent probe was reported");
	eng.gameData.getItem("NOSUCH02", false);
	assert.ok(
		lines.some((l) => /NOSUCH02/.test(l[2])),
		"a normal miss still reports",
	);
	lines.length = 0;
	const map = eng.game.getMap("AR0602");
	const skeleton = map.actors.find((actor) => actor.creResRef === "SKELDED");
	assert.ok(skeleton);
	const cre = eng.cache.peekCreature(skeleton.creResRef);
	const itemIndex = cre.items.findIndex((item) => item.resRef === "RNDMAG03");
	assert.ok(itemIndex >= 0);
	const fileSlot = cre.itemSlots.indexOf(itemIndex);
	assert.ok(fileSlot >= 0 && fileSlot < 38);
	assert.equal(skeleton.inventory.getSlotItem(eng.game.slotTable.querySlot(fileSlot + 1)), null);
	assert.equal(
		lines.filter(([level, , text]) => level === "error" && /RNDMAG03/.test(text)).length,
		1,
	);
	assert.equal(
		lines.some(([, , text]) => /Invalid item index \(0\)/.test(text)),
		false,
	);
});

test("ChangeStoreMarkup changes the real cached Store (Interface.cpp:3517–3546, Actions.cpp:6408)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { eng } = await bootItemArena();
	const rt = eng.game.services.scriptRuntime;
	const store = rt.setCurrentStore("TEMPLE", 7);
	assert.equal(store, eng.gameData.getStore("TEMPLE"), "was a {Name, owner} stand-in");
	assert.equal(store.getOwnerID(), 7);
	// Interface.cpp:3534 — opening the store sets BARTER_PC (set once, not updated
	// when changing PC); PortraitWindow.SetIcons (:335) keys the shopping icon on it.
	assert.equal(
		eng.guiScript.getVar("BARTER_PC"),
		eng.game.getSelectedPCSingle()?.InParty ?? 0,
		"SetCurrentStore sets BARTER_PC to the pcID (:3534)",
	);
	rt.closeCurrentStore();
	assert.equal(eng.guiScript.getVar("BARTER_PC"), 0, "CloseCurrentStore clears it (:3514)");
	const { defineStringUnion } = await import("../src/core/GameScript/ActionParams.js");
	const act = defineStringUnion({
		string0Parameter: "TEMPLE",
		int0Parameter: 150,
		int1Parameter: 40,
		int2Parameter: 5,
	});
	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	actionLinksBatch.find(([n]) => n === "changestoremarkup")[1]({}, act, rt);
	const s = eng.gameData.getStore("TEMPLE");
	assert.deepEqual([s.SellMarkup, s.BuyMarkup, s.DepreciationRate], [150, 40, 5]);
	assert.equal(rt.getCurrentStore(), null, "closed again");
	assert.equal(eng.guiScript.getVar("BARTER_PC"), 0, "the batch's close clears it (:3514)");
	assert.equal(rt.setCurrentStore("NOPESTORE", 7), null, "a missing store opens nothing");
	assert.equal(eng.guiScript.getVar("BARTER_PC"), 0, "a failed open clears it (:3530)");
});
