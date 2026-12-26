// SPDX-License-Identifier: GPL-2.0-or-later
// What a player sees of BOLT-1, DICE-SPECIAL-1 and DRAIN-CAP-1, on BG2:EE's own spells: a bolt hits
// the creature it was cast at, a spell does the damage its description gives, and a drain works in
// the hands of an unhurt mage, whose extra hit points go away again.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/engine";
import { buildMoment, findRecipe } from "@gemrb-js/scenarios";
import { bootOnSaves } from "@gemrb-js/scenarios/node";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("BG2:EE: bolts, dice and drains", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-damage-"));
	let now = 1000;
	const eng = await bootOnSaves(root, { logger: quiet, getMilliseconds: () => now });
	t.after(() => {
		eng.close?.();
		rmSync(root, { recursive: true, force: true });
	});
	await buildMoment(eng, findRecipe("umar-hills"));
	const { game } = eng;
	const area = game.getCurrentArea();
	const caster = game.pcs[2];
	const frames = (count) => {
		for (let i = 0; i < count; i++) {
			now += 34;
			eng.updateGameLoop();
		}
	};
	area.actors = [caster]; // nobody else in the way
	caster.setScript("", 4, true);
	frames(30);
	const ogre = eng.gameData.getCreature("OGRE01");
	area.addActor(ogre, true);
	for (let i = 0; i < 8; i++) ogre.setScript("", i, false);
	for (const save of ["DEATH", "WANDS", "POLY", "BREATH", "SPELL"])
		ogre.setBase(IE[`IE_SAVEVS${save}`], 60); // it never saves
	ogre.setBase(IE.IE_MAXHITPOINTS, 250);
	const place = (dx, dy) => ogre.setPosition({ x: caster.Pos.x + dx, y: caster.Pos.y + dy }, false);
	/** What one spell at the given level takes from the ogre. */
	const cast = (spell, level) => {
		ogre.setBase(IE.IE_HITPOINTS, 250);
		ogre.refreshEffects();
		caster.directlyCastSpell(ogre, spell, level, true, false);
		frames(60);
		return 250 - ogre.getBase(IE.IE_HITPOINTS);
	};

	// Lightning Bolt, 10d6 at level 10, from eight sides. It hits once, also beside a wall.
	let flown = 0;
	for (const [dx, dy] of [
		[120, 0],
		[100, 60],
		[0, 90],
		[-100, 60],
		[-120, 0],
		[-100, -60],
		[0, -90],
		[100, -60],
	]) {
		place(dx, dy);
		if (!area.isVisibleLOS(caster.Pos, ogre.Pos)) continue;
		flown++;
		const damage = cast("SPWI308", 10);
		assert.ok(damage >= 10 && damage <= 60, `the bolt towards ${dx},${dy} does ${damage}`);
	}
	assert.ok(flown >= 4, "most sides are open");

	place(60, 20);
	for (let i = 0; i < 6; i++) {
		const damage = cast("SPWI314", 12); // Vampiric Touch, "to a maximum drain of 6d6"
		assert.ok(damage >= 6 && damage <= 36, `Vampiric Touch takes ${damage}`);
	}
	game.advanceTime(5000, false); // its points last for one hour
	frames(40);

	const full = caster.getBase(IE.IE_MAXHITPOINTS);
	const points = () => [caster.getBase(IE.IE_HITPOINTS), caster.getStat(IE.IE_MAXHITPOINTS)];
	caster.setBase(IE.IE_HITPOINTS, full);
	assert.deepEqual(points(), [full, full]);
	assert.equal(cast("SPWI119", 12), 4, "Larloch's Minor Drain takes four from the target");
	assert.deepEqual(points(), [full + 4, full + 4]);
	assert.equal(cast("SPWI119", 12), 4);
	assert.deepEqual(points(), [full + 4, full + 4], "a second one adds nothing");
	game.advanceTime(1000, false);
	frames(40);
	assert.deepEqual(points(), [full, full], "after a turn the extra hit points are gone");
});
