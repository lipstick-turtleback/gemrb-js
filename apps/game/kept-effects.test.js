// SPDX-License-Identifier: GPL-2.0-or-later
// What a player sees of the kept-effect laws, on BG2:EE's own data: worn items count once, a
// vampire's drain ends with Restoration, a hero turned into a rabbit gets the weapon back, and
// a starting weapon always lies where the player can reach it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/engine";
import { createEffect } from "@gemrb-js/engine/core/Effect.js";
import { EffectQueue } from "@gemrb-js/engine/core/EffectQueue.js";
import { applyEffect, applySpell } from "@gemrb-js/engine/core/Interface.js";
import { setPlayerStat } from "../../packages/engine/src/GUIScripts/CharGenCommon.js";
import { giveEquipment } from "../../packages/engine/src/GUIScripts/CharGenEnd.js";
import {
	createPlayer,
	getSlotType,
} from "../../packages/engine/src/plugins/GUIScript/GUIScript.js";
import { bootOnSaves } from "../../tools/debug-saves.mjs";
import { buildMoment, findRecipe } from "./debug-saves.js";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const SAVES = ["DEATH", "WANDS", "POLY", "BREATH", "SPELL"].map((n) => IE[`IE_SAVEVS${n}`]);

/** How often each effect of a worn item is held; an item may carry the same one twice itself. */
function wornCounts(actor) {
	const counts = new Map();
	for (const fx of actor.fxqueue.effects) {
		if (fx.TimingMode !== 2) continue;
		counts.set(fx.SourceRef, (counts.get(fx.SourceRef) ?? 0) + 1);
	}
	return counts;
}

test("BG2:EE: effects that stay are counted once and end", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-kept-effects-"));
	const eng = await bootOnSaves(root, { logger: quiet });
	t.after(() => {
		eng.close?.();
		rmSync(root, { recursive: true, force: true });
	});
	await buildMoment(eng, findRecipe("promenade-day"));
	const { game } = eng;
	const area = game.getCurrentArea();
	const saves = (pc) => SAVES.map((stat) => pc.getStat(stat));

	await t.test("a worn cloak of protection gives its bonus once", () => {
		const mage = game.pcs[2];
		assert.equal(wornCounts(mage).get("CLCK01"), 6, "one armor class and five saves");
	});

	await t.test("an image wears the items once and leaves the caster's effects alone", () => {
		const mage = game.pcs[2];
		const image = mage.copySelf(false);
		assert.equal(mage.fxqueue.getOwner(), mage);
		assert.equal(image.fxqueue.getOwner(), image);
		assert.equal(wornCounts(image).get("CLCK01"), 6);
		assert.deepEqual(saves(image), saves(mage));
		image.destroySelf();
	});

	await t.test("a drained hero's saves fall once and Restoration returns them", () => {
		const cleric = game.pcs[1];
		const healthy = saves(cleric);
		const drain = createEffect(216, 2, 0, 1); // as VAMP1.ITM: two levels, permanent
		drain.Target = 2;
		const createQueue = () => new EffectQueue(cleric.fxqueue.services);
		applyEffect(drain, cleric, cleric, { createQueue });
		for (let i = 0; i < 5; i++) cleric.refreshEffects();
		assert.deepEqual(
			saves(cleric),
			healthy.map((save) => save + 2),
		);
		applySpell("SPPR417", cleric, cleric, 12); // Lesser Restoration
		cleric.refreshEffects();
		assert.deepEqual(saves(cleric), healthy);
	});

	await t.test("a hero turned into a rabbit gets the weapon back", () => {
		const [fighter, , caster] = game.pcs;
		const inHand = () =>
			fighter.inventory.getSlotItem(fighter.inventory.getEquippedSlot()).ItemResRef.toUpperCase();
		const weapon = inHand();
		const start = game.gameTime;
		applySpell("SPIN623", fighter, caster, 20);
		fighter.refreshEffects();
		assert.equal(inHand(), "SQUIRP");
		assert.equal(fighter.getStat(IE.IE_POLYMORPHED), 1);
		game.gameTime = start + 120 * 15 + 30;
		fighter.refreshEffects();
		fighter.refreshEffects();
		assert.equal(inHand(), weapon);
		assert.equal(fighter.getStat(IE.IE_POLYMORPHED), 0);
		game.gameTime = start;
	});

	await t.test("a new thief's third weapon goes to the backpack, and gear counts once", () => {
		const svc = eng.guiScriptSvc();
		const pcs = game.pcs.length;
		createPlayer(game, eng.gameData, "charbase", pcs + 1);
		const thief = game.findPC(pcs + 1);
		setPlayerStat(svc, thief, IE.IE_CLASS, 4);
		giveEquipment(thief, 0, { ...svc, gameData: eng.gameData });
		const given = wornCounts(thief);
		const items = thief.inventory.Slots;
		const unseen = Array.from({ length: 60 }, (_, row) => getSlotType(svc.gs, row, thief)).filter(
			({ Slot, ResRef }) => ResRef === "" && items[Slot],
		);
		assert.deepEqual(unseen, []);
		assert.ok(items.some((item) => item?.ItemResRef.toUpperCase() === "STAF08"));
		area.addActor(thief, true);
		assert.deepEqual(wornCounts(thief), given);
	});
});
