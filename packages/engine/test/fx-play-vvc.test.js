// Real-disc verification for the opening cutscene's opcode 215 (FXOpcodes.cpp:6123).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION, FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { FX_RESULT } from "../src/core/EffectQueue.js";
import { setUpdateScripts } from "../src/core/Interface.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function bootScene() {
	let now = 1000;
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => now,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.initActors();
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, con: 16 },
	});
	eng.game.joinParty(pc);
	pc.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(pc, true);
	return {
		eng,
		map,
		pc,
		tick() {
			now += 67;
			eng.game.gameTime++;
			map.updateEffects();
			pc.updateVvcCells();
			map.updateVVCells();
		},
	};
}

async function visualEffects(eng, spell) {
	await eng.cache.prefetchSpell(spell);
	const spl = eng.gameData.getSpell(spell, true);
	assert.ok(spl, spell);
	return spl.ext_headers[0].features.filter((fx) => fx.Opcode === 215);
}

test("opening cutscene area effects play once, stay in place and expire", { skip }, async () => {
	const { eng, map, pc, tick } = await bootScene();
	const start = pc.Pos;
	for (const spell of ["SPIN726", "SPIN720", "SPIN721", "SPIN794"]) {
		for (const feature of await visualEffects(eng, spell)) {
			const fx = feature.clone();
			fx.Target = FX_TARGET.PRESET;
			assert.equal(pc.fxqueue.addEffectToTarget(fx, pc, pc, start), FX_RESULT.NOT_APPLIED);
			assert.equal(fx.TimingMode, FX_DURATION.JUST_EXPIRED);
		}
	}
	const cells = [...map.vvcCells];
	assert.ok(cells.length > 0, "the spells created area visuals");
	assert.equal(pc.vfxQueue?.length ?? 0, 0);
	const positions = cells.map(({ Pos }) => [Pos.x, Pos.y]);
	pc.setPos({ x: start.x + 100, y: start.y }, true);
	for (let i = 0; i < 15 * 15; i++) {
		tick();
		assert.ok(
			map.vvcCells.every((cell) => cells.includes(cell)),
			"refresh spawns no copies",
		);
	}
	assert.deepEqual(
		cells.map(({ Pos }) => [Pos.x, Pos.y]),
		positions,
	);
	assert.equal(map.vvcCells.length, 0, "all cutscene visuals finished");
});

test("sticky 215 is reactivated on refresh and released when removed", { skip }, async () => {
	const { eng, map, pc, tick } = await bootScene();
	const [feature] = await visualEffects(eng, "SPIN726");
	const fx = feature.clone();
	fx.Target = FX_TARGET.PRESET;
	fx.Parameter2 = 1;
	fx.TimingMode = FX_DURATION.INSTANT_PERMANENT;
	assert.equal(pc.fxqueue.addEffectToTarget(fx, pc, pc, pc.Pos), FX_RESULT.APPLIED);
	const [cell] = pc.vfxQueue;
	assert.equal(cell.effect_owned, true);
	pc.setPos({ x: pc.Pos.x + 20, y: pc.Pos.y }, true);
	tick();
	assert.deepEqual(pc.vfxQueue, [cell]);
	assert.equal(cell.active, true);
	assert.equal(cell.Pos.x, pc.Pos.x);

	pc.fxqueue.removeEffect(fx);
	for (let i = 0; i < 15 * 15 && pc.vfxQueue.length; i++) tick();
	assert.equal(pc.vfxQueue.length, 0);
	assert.equal(pc.vfxDict.size, 0);
	assert.equal(map.vvcCells?.length ?? 0, 0);
});
