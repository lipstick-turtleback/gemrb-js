// SPDX-License-Identifier: GPL-2.0-or-later
// What a player of BG1:EE meets first: a hero with a weapon in the hand, and lightning that ends.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/engine";
import { setPlayerStat } from "@gemrb-js/engine/GUIScripts/CharGenCommon.js";
import { setupHP } from "@gemrb-js/engine/GUIScripts/LUCommon.js";
import { buildMoment, createRandomHero } from "@gemrb-js/scenarios";
import { bootOnSaves } from "@gemrb-js/scenarios/node";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

async function boot(t) {
	const root = mkdtempSync(join(tmpdir(), "grb-bg1ee-"));
	let now = 1000;
	const eng = await bootOnSaves(root, {
		game: gameFolder("Baldur's Gate Enhanced Edition"),
		logger: quiet,
		getMilliseconds: () => now,
	});
	t.after(() => {
		eng.close?.();
		rmSync(root, { recursive: true, force: true });
	});
	const frames = (count, each = () => {}) => {
		for (let i = 0; i < count; i++) {
			now += 34;
			eng.updateGameLoop();
			each();
		}
	};
	return { eng, frames };
}

/** The same numbers in every run. A hero of true chance has too little Constitution for these checks in one run of four. */
function dice(seed) {
	let state = seed;
	return () => {
		state = (Math.imul(state, 48271) >>> 0) % 0x7fffffff;
		return state / 0x7fffffff;
	};
}

test("BG1:EE: a new hero holds the starting weapon (BGEE-EQUIP-1)", { skip }, async (t) => {
	const { eng, frames } = await boot(t);
	const svc = eng.guiScriptSvc();
	svc.setVar("oldgame", 1);
	svc.setVar("PlayMode", 0);
	await eng.loadCampaignTemplate("BALDUR");
	const { pc } = await createRandomHero(eng, { rand: dice(7) });
	const holdsStaff = (when) => {
		const { item, slot } = pc.inventory.getUsedWeapon(false);
		assert.equal(item?.ItemResRef.toUpperCase(), "STAF01", when);
		assert.equal(pc.PCStats.QuickWeaponSlots[0], slot, `${when}: the first button shows it`);
	};
	frames(10);
	holdsStaff("during the text of the chapter, when the game saves itself");
	eng.setPause(false);
	frames(30);
	holdsStaff("in the game");
});

test("BG1:EE: the first level always gives the full die (FIRSTHP-1)", { skip }, async (t) => {
	const { eng } = await boot(t);
	const svc = eng.guiScriptSvc();
	svc.setVar("oldgame", 1);
	svc.setVar("PlayMode", 0);
	await eng.loadCampaignTemplate("BALDUR");
	const { pc } = await createRandomHero(eng, { rand: dice(7) });
	svc.setVar("Difficulty Level", 3);
	svc.setVar("Maximum HP", 0);
	const gains = new Set();
	for (let i = 0; i < 12; i++) {
		setPlayerStat(svc, pc, IE.IE_MAXHITPOINTS, 0);
		setupHP(pc, svc, [1], [1]);
		gains.add(pc.getBase(IE.IE_MAXHITPOINTS));
	}
	assert.equal(gains.size, 1, `no roll of the die, but ${[...gains]}`);
	assert.ok([...gains][0] >= 4);
});

test("BG1:EE: Lightning Bolt hits once and ends (PRORAYS-1)", { skip }, async (t) => {
	const { eng, frames } = await boot(t);
	const map = await buildMoment(eng, {
		id: "bg1ee-lightning",
		area: "AR2700",
		at: [1500, 1200],
		party: ["Selune"],
	});
	const [caster] = eng.game.pcs;
	caster.setScript("", 4, true);
	map.actors = [caster];
	frames(30);
	const ogre = eng.gameData.getCreature("OGRE");
	map.addActor(ogre, true);
	for (let i = 0; i < 8; i++) ogre.setScript("", i, false);
	for (const save of ["DEATH", "WANDS", "POLY", "BREATH", "SPELL"])
		ogre.setBase(IE[`IE_SAVEVS${save}`], 60); // it never saves
	ogre.setBase(IE.IE_MAXHITPOINTS, 250);
	for (const [dx, dy] of [
		[120, 0],
		[0, 90],
		[-100, -60],
	]) {
		ogre.setPosition({ x: caster.Pos.x + dx, y: caster.Pos.y + dy }, false);
		ogre.setBase(IE.IE_HITPOINTS, 250);
		ogre.refreshEffects();
		caster.directlyCastSpell(ogre, "SPWI308", 10, true, false);
		let most = 0;
		frames(120, () => {
			most = Math.max(most, map.projectiles.length);
			assert.ok(most <= 4, "the bolt does not multiply");
		});
		const damage = 250 - ogre.getBase(IE.IE_HITPOINTS);
		assert.ok(damage >= 10 && damage <= 60, `10d6 once towards ${dx},${dy}, not ${damage}`);
		assert.equal(map.projectiles.length, 0, "nothing flies on");
	}
});

test("BG1:EE: creatures walk as its files say, and the hour has a name (BGEE-RATE-1, BGEE-DAY-1)", {
	skip,
}, async (t) => {
	const { eng } = await boot(t);
	const rate = (name) => eng.gameData.getCreature(name).getBase(IE.IE_MOVEMENTRATE);
	// they were 8, 8, 7 and 10, the speeds of the older games
	assert.deepEqual(["GNOLL", "SPIDHU", "KOBOLD", "IMOEN"].map(rate), [5, 5, 6, 9]);
	await buildMoment(eng, { id: "bg1ee-hour", area: "AR2700", at: [1500, 1200], party: ["Selune"] });
	const line = eng.guiScriptSvc().getString(7507);
	assert.match(line, /a great (morning|afternoon|evening|night)\./);
});
