// SPDX-License-Identifier: GPL-2.0-or-later
// What a player of BG2:EE sees of the fixes taken over from GemRB's master (r2338-upstream-fixes.test.js):
// a real party rests, is searched for items and asked about its spells, on the game's own data.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/engine";
import { CREItem } from "../../packages/engine/src/core/Inventory.js";
import { bootOnSaves } from "../../tools/debug-saves.mjs";
import { buildMoment, findRecipe } from "./debug-saves.js";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("BG2:EE: resting, scripts and equipment as in GemRB's master", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-upstream-"));
	let now = 1000;
	const eng = await bootOnSaves(root, { logger: quiet, getMilliseconds: () => now });
	t.after(() => {
		eng.close?.();
		rmSync(root, { recursive: true, force: true });
	});
	await buildMoment(eng, findRecipe("umar-hills"));
	const { game } = eng;
	const party = game.pcs;
	const scripts = game.services.scriptRuntime ?? eng.scriptRuntime;
	const ask = (who, text) => scripts.evaluateTrigger(scripts.generateTrigger(text), who);
	const frames = (count) => {
		for (let i = 0; i < count; i++) {
			now += 34;
			eng.updateGameLoop();
		}
	};
	const kill = (pc) => {
		pc.setBase(IE.IE_HITPOINTS, 0);
		pc.BaseStats[IE.IE_STATE_ID] |= IE.STATE_DEAD;
		pc.Modified[IE.IE_STATE_ID] |= IE.STATE_DEAD;
	};
	frames(10);

	// HAVESPELL-1
	const memorized = (pc) =>
		pc.spellbook.spells
			.flat()
			.flatMap((page) => page.memorizedSpells)
			.find((spell) => spell.Flags)?.SpellResRef;
	const caster = party.find(memorized);
	assert.equal(ask(caster, `HaveSpellRES("${memorized(caster)}")`), 1);
	assert.equal(ask(caster, 'HaveSpellRES("SPWI999")'), 0);
	assert.equal(ask(caster, "HaveAnySpells()"), 1);

	// MYSELF-1
	const [player] = party;
	const ogre = eng.gameData.getCreature("OGRE01");
	game.getCurrentArea().addActor(ogre, true);
	for (let i = 0; i < 8; i++) ogre.setScript("", i, false);
	ogre.setPosition({ x: player.Pos.x + 60, y: player.Pos.y }, false);
	ogre.refreshEffects();
	player.refreshEffects();
	player.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	assert.equal(ask(player, "See(NearestEnemyOf(Myself))"), 1, "an invisible caster sees enemies");
	ogre.destroySelf();
	frames(5);

	// SHIELDRING-1
	const { inventory } = player;
	for (const ref of ["RING01", "BOOT01", "AMUL01"]) {
		inventory.updateShieldAnimation(eng.gameData.getItem("SHLD05", true));
		const shield = player.ShieldRef;
		assert.ok(shield.trim(), "the shield is in the hand");
		const item = Object.assign(new CREItem(), { ItemResRef: ref, Usages: [1, 0, 0], Flags: 1 });
		inventory.addSlotItem(item, -1);
		inventory.equipItem(inventory.Slots.indexOf(item));
		assert.equal(player.ShieldRef, shield, `${ref} leaves it there`);
	}

	// LIVING-1
	const last = party.at(-1);
	const others = party.slice(0, -1).flatMap((pc) => pc.inventory.Slots.map((s) => s?.ItemResRef));
	const own = last.inventory.Slots.find((s) => s && !others.includes(s.ItemResRef)).ItemResRef;
	assert.equal(ask(player, `PartyHasItem("${own}")`), 1);
	kill(party[1]);
	assert.equal(ask(player, `PartyHasItem("${own}")`), 1, "also behind a dead member");

	// RESTDEAD-1
	const { getDictionary } = game.services;
	game.services.getDictionary = (name, value) =>
		name === "Heal Party on Rest" ? 1 : getDictionary(name, value);
	let nights = 0;
	const { castOnRest } = game;
	game.castOnRest = function (...args) {
		assert.ok(++nights < 40, "the rest never ends");
		return castOnRest.apply(this, args);
	};
	const living = party.filter((pc) => pc !== party[1]);
	for (const pc of living)
		pc.setBase(IE.IE_HITPOINTS, Math.max(1, pc.getStat(IE.IE_MAXHITPOINTS) - 30));
	game.restParty(0, 0, 1);
	for (const pc of living)
		assert.equal(pc.getBase(IE.IE_HITPOINTS), pc.getStat(IE.IE_MAXHITPOINTS), pc.getScriptName());
	assert.ok(nights > 1, `${nights} nights`);
	t.diagnostic(`healed 30 points each in ${nights} nights`);
	assert.ok(party[1].getStat(IE.IE_STATE_ID) & IE.STATE_DEAD, "the dead stay dead");
});
