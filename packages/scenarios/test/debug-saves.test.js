// SPDX-License-Identifier: GPL-2.0-or-later
// Every prepared moment builds, saves and comes back the same. This is also the widest
// save/load round trip in the suite: 26 places and party states through the engine's own writer.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
	ControlStatus,
	extToType,
	GA,
	getGlobalScript,
	getWorldMapNames,
	IE,
} from "@gemrb-js/engine";
import { SLOT } from "@gemrb-js/engine/core/Inventory.js";
import { LSR_FAILED, LSR_OK } from "@gemrb-js/engine/core/Spellbook.js";
import { learnFromScroll } from "@gemrb-js/engine/GUIScripts/Spellbook.js";
import { getItemDict, ITM_ACTIONS } from "@gemrb-js/engine/plugins/GUIScript/GUIScript.js";
import { SAVE_RECIPES } from "../src/debug-save-recipes.js";
import {
	buildMoment,
	captureSave,
	findDebugSave,
	findRecipe,
	IWDEE_RECIPES,
	recipeWorldMap,
	snapshotGame,
} from "../src/debug-saves.js";
import { devEntryRecipe } from "../src/dev-entry.js";
import { bootOnSaves, loadDebugSave } from "../src/node.js";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("there are 30 to 40 prepared moments, each with its own id and a purpose", () => {
	assert.ok(SAVE_RECIPES.length >= 30 && SAVE_RECIPES.length <= 40, `${SAVE_RECIPES.length}`);
	assert.equal(new Set(SAVE_RECIPES.map((r) => r.id)).size, SAVE_RECIPES.length);
	for (const { id, about, area, party } of SAVE_RECIPES) {
		assert.match(id, /^[a-z-]+$/);
		assert.ok(about && area && party.length > 0 && party.length <= 6, id);
	}
	assert.equal(recipeWorldMap(findRecipe("tob-saradush")), "WORLDM25");
	assert.equal(recipeWorldMap(findRecipe("slums")), "WORLDMAP");
});

test("IWD:EE's prepared moments walk the campaign's own zones", () => {
	assert.ok(IWDEE_RECIPES.length >= 15, String(IWDEE_RECIPES.length));
	assert.equal(new Set(IWDEE_RECIPES.map((r) => r.id)).size, IWDEE_RECIPES.length);
	for (const { id, about, area, party } of IWDEE_RECIPES) {
		assert.match(id, /^iwdee-[a-z-]+$/, id);
		assert.match(area, /^[A-Z]{2}\d{4}$/, `${id} names a zone`);
		assert.ok(about && party.length > 0 && party.length <= 6, id);
	}
	// the chapter hubs, in the order the campaign walks them; the names come from the install's
	// own `worldmap.wmp` captions, so a hub that moves in the data shows up here
	const hubs = IWDEE_RECIPES.filter((r) => r.area).reduce((byArea, r) => {
		byArea[r.area] = r.id;
		return byArea;
	}, {});
	assert.equal(hubs.AR2000, "iwdee-pass");
	assert.equal(hubs.AR3000, "iwdee-vale");
	assert.equal(hubs.AR3600, "iwdee-temple");
	assert.equal(hubs.AR6000, "iwdee-dorns-deep");
	assert.equal(hubs.AR7000, "iwdee-wyrm");
});

test("an unknown moment is refused by name", () => {
	assert.throws(() => findRecipe("nowhere"), /debug save nowhere: unknown; choose one of /);
});

test("BG2:EE: every prepared moment survives save and load unchanged", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-debug-saves-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	let eng = await bootOnSaves(root, { logger: quiet });
	t.after(() => eng.close?.());

	for (const [at, recipe] of SAVE_RECIPES.entries()) {
		// An engine keeps what it decoded, and 36 places reach the memory ceiling (rule 22).
		if (at && at % 12 === 0) {
			eng.close?.();
			eng = await bootOnSaves(root, { logger: quiet });
		}
		await buildMoment(eng, recipe);
		const before = snapshotGame(eng, recipe);
		captureSave(eng, recipe.id);
		assert.ok(findDebugSave(eng, recipe.id), `${recipe.id} is listed`);
		await loadDebugSave(eng, root, recipe.id);
		const after = snapshotGame(eng, recipe);

		// Colours as character creation gives them: by race and class, not one set for everybody.
		if (recipe.party.includes("Brogan") && recipe.party.includes("Aelis")) {
			const skin = (name) =>
				eng.game.pcs.find((pc) => pc.getName() === name).getBase(IE.IE_SKIN_COLOR) & 0xff;
			const row = eng.gameData.loadTable("racecolr");
			assert.equal(skin("Brogan"), Number(row.queryField("SKIN", "DWARF")), recipe.id);
			assert.equal(skin("Aelis"), Number(row.queryField("SKIN", "HUMAN")), recipe.id);
		}
		// The moment is the one asked for, not merely one that came back.
		assert.equal(before.area, recipe.area, recipe.id);
		assert.equal(before.gold, recipe.gold ?? 1000, recipe.id);
		assert.equal(before.party.length, recipe.party.length, recipe.id);
		for (const pc of eng.game.pcs)
			assert.ok(
				eng.gameData.exists(pc.SmallPortrait, extToType("bmp"), true),
				`${recipe.id}: ${pc.getName()} has the portrait ${pc.SmallPortrait}`,
			);
		assert.deepEqual(before.globals, Object.entries(recipe.globals ?? {}), recipe.id);
		assert.deepEqual(before.areaVars, Object.entries(recipe.areaVars ?? {}), recipe.id);
		for (const [i, pc] of after.party.entries()) {
			// Poison hurts at each refresh on a whole second (FXOpcodes.cpp:2028), and loading
			// refreshes, so a poisoned member comes back a little weaker.
			if (!(pc.state & IE.STATE_POISONED)) continue;
			assert.ok(pc.hp <= before.party[i].hp, `${recipe.id}: ${pc.name}`);
			pc.hp = before.party[i].hp;
		}
		assert.deepEqual(after, before, recipe.id);
	}

	// PACKSAVE-1: goods go to the backpack. A free slot of any type put plate mail on the feet.
	const packs = findRecipe("full-packs");
	await buildMoment(eng, packs);
	for (const pc of eng.game.pcs) {
		const packed = pc.inventory.Slots.filter((_, slot) => pc.inventory.inBackpack(slot));
		const carried = packed.flatMap((item) => (item ? [item.ItemResRef] : []));
		const wanted = (packs.member[pc.getName()]?.items ?? []).map(([ref]) => ref);
		assert.deepEqual(carried, wanted, pc.getName());
	}

	// TRAINSAVE-1: members know what their level gives. They had no proficiency, no thief skill, a
	// beginner's experience and, above level 7, mostly empty spell slots.
	const { gameData } = eng;
	const limits = gameData.loadTable("weapprof", true);
	const classNames = { 1: "MAGE", 2: "FIGHTER", 3: "CLERIC", 4: "THIEF", 11: "DRUID" };
	// profs.2da: the first level's stars and one more every so many levels
	const stars = { MAGE: [1, 6], FIGHTER: [4, 3], CLERIC: [2, 4], THIEF: [2, 4], DRUID: [2, 4] };
	for (const id of ["slums", "tob-saradush"]) {
		const recipe = findRecipe(id);
		const level = recipe.level ?? 7;
		await buildMoment(eng, recipe);
		for (const pc of eng.game.pcs) {
			const name = classNames[pc.getBase(IE.IE_CLASS)];
			const [first, rate] = stars[name];
			let given = 0;
			for (let stat = IE.IE_PROFICIENCYBASTARDSWORD; stat <= IE.IE_PROFICIENCYCLUB; stat++) {
				const has = pc.getStat(stat);
				given += has;
				if (!has) continue;
				const row = limits.findTableValue("ID", stat);
				assert.ok(has <= limits.queryFieldSigned(row, name), `${id}: ${name} ${stat}`);
			}
			assert.equal(given, first + Math.floor(level / rate), `${id}: ${name} spends every star`);
			const xp = gameData.loadTable("xplevel", true);
			assert.equal(
				pc.getBase(IE.IE_XP),
				xp.queryFieldSigned(name, String(level)),
				`${id}: ${name}`,
			);
			for (const type of level > 7 ? [0, 1] : [])
				for (let i = 0; i < pc.spellbook.getSpellLevelCount(type); i++)
					assert.equal(
						pc.spellbook.getMemorizedSpellsCount(type, i, false),
						pc.spellbook.getMemorizableSpellsCount(type, i, true),
						`${id}: ${name} has no empty slot of level ${i + 1}`,
					);
		}
		// thiefskl.2da: 40 at first and 25 a level, up to 80 in each of the seven skills
		const thief = eng.game.pcs.find((pc) => pc.getBase(IE.IE_CLASS) === 4);
		const skills = [26, 27, 28, 29, 135, 136, 137].reduce((sum, s) => sum + thief.getBase(s), 0);
		assert.equal(skills, Math.min(560, 40 + 25 * (level - 1)), id);
	}

	const states = findRecipe("status-effects");
	await buildMoment(eng, states);
	const state = (i) => eng.game.pcs[i].getStat(IE.IE_STATE_ID) >>> 0;
	assert.ok(state(0) & IE.STATE_HASTED, "hasted");
	assert.ok(state(2) & IE.STATE_BLIND, "blind");
	assert.ok(state(3) & IE.STATE_CONFUSED, "confused");
	assert.ok(state(4) & IE.STATE_SLOWED, "slowed");

	// CONFUSE-1: a confused member finds somebody to attack; they used to stand still every round.
	const confused = eng.game.pcs[3];
	const runtime = confused.services.scriptRuntime;
	const attack = runtime.generateAction("Attack([ANYONE])");
	const victim = runtime.matching.getStoredActorFromObject(confused, attack, GA.NO_DEAD);
	assert.ok(victim && victim !== confused, "the nearest creature");

	// The dead member is one a temple can raise: SPPR504 works through splprot.2da row 103, which
	// asks for GENERAL = DEAD. A mere STATE_DEAD took the gold and raised nobody (DEADSAVE-1).
	await loadDebugSave(eng, root, "dead-member");
	const dead = eng.game.pcs.find((pc) => pc.getName() === "Pip");
	const isDead = () => Boolean(dead.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
	assert.ok(isDead());
	assert.equal(dead.getBase(IE.IE_GENERAL), IE.GEN_DEAD);
	const temple = eng.game.getMap(eng.game.currentArea, true);
	const priest = temple.actors.find((a) => a.getScriptName() === "helmpr");
	eng.guiScriptSvc().ApplySpell(dead, "SPPR504", priest.getGlobalID());
	for (let i = 0; i < 40 && isDead(); i++) eng.updateGameLoop();
	assert.equal(isDead(), false, "raised");
	assert.equal(dead.getBase(IE.IE_HITPOINTS), 1);

	const slots = eng.getSaveGames().length;
	captureSave(eng, "slums");
	assert.equal(eng.getSaveGames().length, slots, "the same name replaces its slot");
});

// SAVEMODE-1: the page enters a save without the start menu, so the entry itself has to say which
// campaign it is. A Shadows of Amn save used to be upgraded to Throne of Bhaal, which removed
// Yoshimo and Imoen from the party and swapped the campaign's scripts.
test("BG2:EE: entering a save keeps its campaign", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-debug-saves-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const writer = await bootOnSaves(root, { logger: quiet });
	for (const id of ["companions", "shop-poor", "tob-pocket-plane"]) {
		await buildMoment(writer, findRecipe(id));
		captureSave(writer, id);
	}
	writer.close?.();

	/** What the page does with `?save=`, up to the first frames of play. */
	const enter = async (id) => {
		const eng = await bootOnSaves(root, { logger: quiet });
		const worldMap = recipeWorldMap(findRecipe(id));
		let entered = false;
		eng.guiHooks.enterGame = () => {
			entered = true;
		};
		eng.armDevStart(
			devEntryRecipe(eng, {
				saveSlot: findDebugSave(eng, id).getPath(),
				saveWorldMap: worldMap,
			}),
		);
		for (let frame = 0; frame < 400 && !entered; frame++) {
			eng.updatePregameLoop();
			await new Promise((resolve) => setImmediate(resolve));
		}
		assert.ok(entered, `${id} is entered`);
		for (let frame = 0; frame < 5; frame++) eng.updateGameLoop();
		return eng;
	};

	const soa = await enter("companions");
	assert.equal(soa.game.expansion, 4);
	assert.equal(getGlobalScript(), "BALDUR");
	assert.equal(getWorldMapNames()[0], "WORLDMAP");
	assert.notEqual(soa.game.getGlobal("INTOB"), 1);
	const names = soa.game.pcs.map((pc) => pc.getScriptName().toUpperCase());
	assert.ok(names.includes("YOSHIMO"), names.join(" "));
	const minsc = soa.game.pcs[names.indexOf("MINSC")];
	assert.equal(String(minsc.getDialog(0)).toUpperCase(), "MINSCJ", "he joined by JoinParty()");
	soa.close?.();

	const poor = await enter("shop-poor");
	assert.equal(poor.game.reputation, 30, "the recipe's reputation survives entry");
	poor.close?.();

	const tob = await enter("tob-pocket-plane");
	assert.equal(tob.game.expansion, 5);
	assert.equal(getGlobalScript(), "BALDUR25");
	assert.equal(getWorldMapNames()[0], "WORLDM25");
	assert.equal(tob.game.getGlobal("INTOB"), 1);

	// SAVEAI-1: FIGHTER1 exists only as an AI script (.BS), CLERIC1 as both kinds with different
	// rules, so a member read as an outsider has no script or the wrong one. Only an engine that did
	// not build the party shows it: the builder still holds the scripts in its cache.
	const rules = (name) =>
		tob.game.pcs.find((pc) => pc.getName() === name)?.Scripts[4]?.script?.responseBlocks.length;
	assert.deepEqual([rules("Brogan"), rules("Aelis")], [4, 15]);
	// SIEGESAVE-1: a prepared party acts by itself, as a party made by the dev start does
	assert.equal(tob.game.controlStatus & ControlStatus.PARTY_AI, ControlStatus.PARTY_AI);
	tob.close?.();
});

test("BG2:EE: a mage's scroll is one to learn from in the booted game (SCROLL-LEARN-1)", {
	skip,
}, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-debug-saves-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const eng = await bootOnSaves(root, { logger: quiet });
	t.after(() => eng.close?.());
	// the services the boot itself wired: a hand-made resolver hid that nothing connected it
	await buildMoment(eng, findRecipe("full-packs"));
	const svc = eng.guiScriptSvc();
	const item = getItemDict(svc.gs, "SCRL1B");
	assert.equal(item.Function & ITM_ACTIONS.READ, ITM_ACTIONS.READ);
	assert.equal(String(item.Spell).toUpperCase(), "SPWI217", "Agannazar's Scorcher");

	// the item page's own path: each try spends the scroll, and a success is in the book
	const pc = eng.game.pcs.find((member) => member.getName() === "Selune");
	const known = () => Boolean(pc.spellbook.knowSpell("SPWI217"));
	const scrolls = () => pc.inventory.countItems("SCRL1B", true);
	const scrollSlot = () => {
		for (let slot = 0; slot < pc.inventory.getSlotCount(); slot++) {
			const native = eng.game.slotTable.querySlot(slot);
			if (String(pc.inventory.getSlotItem(native)?.ItemResRef).toUpperCase() === "SCRL1B")
				return slot;
		}
		return -1;
	};
	const xp = pc.getStat(IE.IE_XP);
	assert.equal(known(), false);
	let learned = LSR_FAILED;
	let failed = 0;
	for (; failed < 40; failed++) {
		if (!scrolls()) {
			const spare = pc.inventory.findCandidateSlot(SLOT.INVENTORY, 0);
			pc.inventory.addSlotItemRes("SCRL1B", spare, 1, 0, 0);
		}
		learned = learnFromScroll(svc, pc, scrollSlot(), "SCRL1B", "SPWI217");
		assert.equal(scrolls(), 0, "one scroll is spent either way");
		if (learned === LSR_OK) break;
		assert.equal(known(), false, "a failed copy teaches nothing");
	}
	assert.equal(learned, LSR_OK, "18 intelligence copies 85 in 100");
	assert.equal(known(), true);
	assert.ok(pc.getStat(IE.IE_XP) > xp, "learning gives experience");
});
