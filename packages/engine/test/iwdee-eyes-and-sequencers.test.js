// SPDX-License-Identifier: GPL-2.0-or-later
// SEVENEYES-1 and SEQUENCER-1 on the game's own spells: each of the seven eyes blocks what 7EYES.2DA says, once,
// and a sequencer of spells for a place can be thrown at a place. Enable with GRB_TEST_IWDEE=1 (rule 2).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

import { bootEngine, composeAreaView, FX_DURATION, IE, Point } from "../src/index.js";

const GAME = gameFolder("Icewind Dale Enhanced Edition/");
const skip =
	process.env.GRB_TEST_IWDEE === "1" && existsSync(`${GAME}chitin.key`)
		? false
		: "set GRB_TEST_IWDEE=1 to check against IWD:EE data";
const AREA = "AR1000";

async function scene(t) {
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		getMilliseconds: () => clock,
	});
	t.after(() => eng.close?.());
	eng.clearNextScript();
	const view = await composeAreaView({
		scheduler: eng.scheduler,
		name: AREA,
		compression: nodeCompression,
	});
	eng.cache.setSearchmap(AREA, view.searchmap);
	await eng.cache.prefetchArea(AREA);
	const map = eng.game.getMap(AREA, true);
	const mage = eng.createPartyMember({ classId: 1, level: 20, animId: 0x6200, name: "Mage" });
	mage.setPos(new Point(1200, 1000), true);
	map.addActor(mage, true);
	eng.game.joinParty(mage);
	const tick = (n = 1) => {
		for (let i = 0; i < n; i++) {
			clock += 66;
			eng.updateGameLoop();
		}
	};
	tick(3);
	return { eng, mage, map, tick };
}

const knows = (mage, ref) => Boolean(mage.spellbook.haveSpell(ref, 0));
const pictures = (mage) =>
	[...(mage.vfxDict ?? new Map())]
		.filter(([, cells]) => cells.some((cell) => cell.active))
		.map(([name]) => name);

test("Seven Eyes: each eye stops its own kind of effect, once", { skip }, async (t) => {
	const { eng, mage, tick } = await scene(t);
	mage.directlyCastSpell(mage, "SPWI725", 20, true, false);
	tick(3);
	const EYES = [107, 108, 109, 110, 111, 112, 113].map((n) => `SPIN${n}`);
	assert.deepEqual(
		EYES.map((ref) => knows(mage, ref)),
		EYES.map(() => true),
	);
	assert.deepEqual(pictures(mage).sort(), ["#7EYES1G", "#7EYES2G"]);

	const strike = (opcode, param1, param2) => {
		const fx = mage.fxqueue.createEffect(opcode, param1, param2, FX_DURATION.INSTANT_LIMITED);
		fx.Duration = 60;
		return mage.services.applyEffect(fx, mage, mage);
	};
	const has = (opcode) =>
		mage.fxqueue.effects.some(
			(fx) => fx.Opcode === opcode && fx.TimingMode !== FX_DURATION.JUST_EXPIRED,
		);
	// fear, missile damage, cold damage, poison, kill, silence, stone
	const attacks = [
		[24, 0, 0],
		[12, 5, 0x800000],
		[12, 5, 0x20000],
		[25, 1, 2],
		[13, 0, 4],
		[38, 0, 0],
		[134, 0, 0],
	];
	const health = mage.getStat(IE.IE_HITPOINTS);
	for (const [i, attack] of attacks.entries()) {
		strike(...attack);
		tick(2);
		assert.ok(!has(attack[0]), `effect ${attack[0]} is blocked`);
		assert.deepEqual(
			EYES.map((ref) => knows(mage, ref)),
			EYES.map((_, n) => n > i),
			`eye ${i} and only that one is gone`,
		);
		const left = attacks.length - 1 - i;
		const letter = String.fromCharCode(64 + left);
		tick(2);
		assert.deepEqual(pictures(mage).sort(), left ? [`#7EYES1${letter}`, `#7EYES2${letter}`] : []);
	}
	assert.equal(mage.getStat(IE.IE_HITPOINTS), health);
	strike(38, 0, 0);
	tick(1);
	assert.ok(has(38), "nothing is left to stop the second silence");
	assert.ok(eng.gameData.getSpell("SPWI725"));
});

test("a sequencer of spells for a place goes off at that place", { skip }, async (t) => {
	const { mage, tick } = await scene(t);
	const store = (source, ...spells) => {
		const fx = mage.fxqueue.createEffect("Sequencer:Store", 0, 0, FX_DURATION.INSTANT_PERMANENT);
		[fx.Resource, fx.Resource2 = "", fx.Resource3 = ""] = spells;
		fx.SourceRef = source;
		mage.services.applyEffect(fx, mage, mage);
	};
	store("SPWI420", "SPWI211", "SPWI211");
	store("SPWI710", "SPWI304");
	tick(1);
	const cast = [];
	const original = mage.directlyCastSpellPoint;
	const place = new Point(1400, 1100);
	mage.directlyCastSpellPoint = function (at, ref, ...rest) {
		cast.push([at.x, at.y, ref]);
		return original.call(this, at, ref, ...rest);
	};
	mage.directlyCastSpellPoint(place, "SPWI710P", 20, true, false);
	tick(3);
	assert.deepEqual(
		cast,
		[
			[1400, 1100, "SPWI710P"],
			[1400, 1100, "SPWI304"],
		],
		"the one it belongs to, not the first",
	);
	assert.ok(mage.fxqueue.hasEffectWithSource("Sequencer:Store", "SPWI420"));
	assert.ok(!mage.fxqueue.hasEffectWithSource("Sequencer:Store", "SPWI710"));
});
