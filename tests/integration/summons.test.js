// SPDX-License-Identifier: GPL-2.0-or-later
// What a player sees of WEAPAI-1 and SUMMON-HOLD-1, on BG2:EE's own data: a summoned creature
// stays where it appears until its arrival has played, then goes for the enemy it can hurt.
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

test("BG2:EE: summoned creatures arrive, then fight whom they can hurt", { skip }, async (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-summons-"));
	let now = 1000;
	const eng = await bootOnSaves(root, { logger: quiet, getMilliseconds: () => now });
	t.after(() => {
		eng.close?.();
		rmSync(root, { recursive: true, force: true });
	});
	await buildMoment(eng, findRecipe("promenade-day"));
	const { game } = eng;
	const area = game.getCurrentArea();
	const caster = game.pcs[2];
	const frames = (count) => {
		for (let i = 0; i < count; i++) {
			now += 34;
			eng.updateGameLoop();
		}
	};
	// nobody else around, and a party that stands still
	area.actors = area.actors.filter((actor) => game.pcs.includes(actor));
	for (const pc of game.pcs) pc.setScript("", 4, true);
	frames(30);
	const ogre = (dx) => {
		const actor = eng.gameData.getCreature("OGRE01");
		area.addActor(actor, true);
		actor.setPosition({ x: caster.Pos.x + dx, y: caster.Pos.y + 40 }, true);
		for (let i = 0; i < 8; i++) actor.setScript("", i, false);
		actor.setBase(IE.IE_EA, IE.EA_ENEMY);
		actor.setBase(IE.IE_MAXHITPOINTS, 250);
		actor.setBase(IE.IE_HITPOINTS, 250);
		actor.refreshEffects();
		return actor;
	};
	const near = ogre(160);
	const far = ogre(260);
	// no weapon of any enchantment hurts the near one
	const shield = near.fxqueue.createEffect(
		{ name: "Protection:Weapons", opcode: -1 },
		0xffffffff,
		0,
		1,
	);
	near.fxqueue.addEffect(shield);
	near.refreshEffects();
	assert.equal(near.fxqueue.weaponImmunity(5, 0), true);

	const before = new Set(area.actors);
	caster.directlyCastSpellPoint(caster.Pos, "SPPR501", 14, true, false); // Animal Summoning II
	frames(1);
	const animals = area.actors.filter(
		(actor) => !before.has(actor) && actor.Scripts.some((s) => s?.getName() === "BDSUM00"),
	);
	assert.ok(animals.length > 0, "somebody came");
	const places = animals.map((actor) => `${actor.Pos.x},${actor.Pos.y}`);
	frames(60);
	for (const actor of animals) assert.equal(actor.getStat(IE.IE_AVATARREMOVAL), 1);
	assert.deepEqual(
		animals.map((actor) => `${actor.Pos.x},${actor.Pos.y}`),
		places,
		"nobody walks before the arrival has played",
	);
	const targets = new Set();
	for (let i = 0; i < 300; i++) {
		frames(1);
		for (const actor of animals) targets.add(actor.objects.LastTarget);
	}
	for (const actor of animals) assert.equal(actor.getStat(IE.IE_AVATARREMOVAL), 0);
	assert.ok(targets.has(far.getGlobalID()), "the far ogre is attacked");
	assert.ok(!targets.has(near.getGlobalID()), "nobody wastes blows on the immune one");
});
