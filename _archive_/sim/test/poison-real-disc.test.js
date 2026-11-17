// The poison-immunity ring exactly as the BG2 demo disc stores it:
// vampreg/vampreg1/vampreg2's equipping block carries an op 173
// PoisonResistanceModifier (effects.ids 0xad = FXOpcodes.cpp:5286–5295,
// NewStat(IE_RESISTPOISON, p1, p2)) with p1=100 — the whole disc census of
// opcode 173 (the KEY indexes no ITM/SPL/EFF at all; these six loose
// override files are the only effect-bearing content). With the ring on, a
// poison tick lands through damageActor's dmginfo pipeline (round 45) and
// is eaten whole by the 100% resistance. Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("the vampreg family equipping block holds the disc's only op 173 records: p1=100 p2=0 (:5286–5295)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm } = await import("@grb/core");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	for (const resref of ["VAMPREG", "VAMPREG1", "VAMPREG2"]) {
		const ring = parseItm({
			bytes: (await scheduler.getBytes(resref, TYPE_BY_EXT.itm)).slice(),
			name: resref,
		});
		const resists = ring.equippingEffects.filter((fx) => fx.opcode === 173);
		assert.equal(resists.length, 1, `${resref}: exactly one PoisonResistanceModifier`);
		const fx = resists[0];
		assert.equal(fx.parameter1, 100, `${resref}: +100 % poison resistance — total immunity`);
		assert.equal(fx.parameter2, 0, `${resref}: MOD_ADDITIVE`);
		// FX_DURATION_INSTANT_WHILE_EQUIPPED (EffectQueue.h:63) — the slot is
		// the clock, which is exactly why apply/remove equip effects matter.
		assert.equal(fx.timingMode & 0xff, 2, `${resref}: INSTANT_WHILE_EQUIPPED`);
		assert.equal(fx.duration, 0, `${resref}: no duration`);
	}
});

test("vampreg's op 173 feeds RESISTPOISON, and equipped poison damage is eaten whole from disc bytes", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm, parse2da, UNHARDCODED_SHARED } = await import(
		"@grb/core"
	);
	const {
		applyEquipEffects,
		DAMAGE_TYPE_POISON,
		ensureFxqueue,
		FX_DURATION,
		OPCODE_POISONED,
		parseDamageInfoTable,
		RPD_MODE,
		refreshActorEffects,
		STATE,
		STAT,
		StatTable,
	} = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const ring = parseItm({
		bytes: (await scheduler.getBytes("VAMPREG", TYPE_BY_EXT.itm)).slice(),
		name: "VAMPREG",
	});

	const TPS = 15;
	const game = {
		gameTime: 0,
		time: { ticksPerSec: TPS },
		rng: Math.random,
		// no tableLoader on the harness game → inject the vendored table
		// (its poison row identity is proven in poison.test.js):
		dmgInfo: parseDamageInfoTable(parse2da(UNHARDCODED_SHARED["dmginfo.2da"], "dmginfo")),
	};
	assert.equal(game.dmgInfo.get(DAMAGE_TYPE_POISON).resistStat, STAT.RESISTPOISON);

	const owner = { hp: 100, hpMax: 100, stats: new StatTable() };
	applyEquipEffects({ owner, effects: ring.equippingEffects, resref: "VAMPREG", slot: 16, game });
	refreshActorEffects(owner, game);
	assert.equal(owner.stats.getStat(STAT.RESISTPOISON), 100, "disc op 173 → IE_RESISTPOISON 100");

	// A synthetic State:Poisoned (POINTS p1=10, interval p4·tps) cast at a
	// cadence boundary: the state lands, the damage does not.
	ensureFxqueue(owner);
	owner.fxqueue.applyEffectOnTarget(
		{
			opcode: OPCODE_POISONED,
			target: 1,
			power: 0,
			parameter1: 10, // points per tick
			parameter2: RPD_MODE.POINTS,
			timingMode: FX_DURATION.ABSOLUTE,
			resistance: 1,
			duration: 9999,
			probabilityRangeMin: 0,
			probabilityRangeMax: 100,
			resource: "",
			diceThrown: 0,
			diceSides: 0,
			savingThrowType: 0,
			savingThrowBonus: 0,
			isVariable: 0,
			isSaveForHalfDamage: 0,
		},
		owner,
		game,
	);
	assert.notEqual(
		owner.stats.stateGet(STATE.POISONED),
		0,
		"poisoned despite immunity — resistance guards damage only",
	);
	assert.equal(owner.hp, 100, "the immunity ring eats the whole 10-point tick");
	game.gameTime = 15;
	refreshActorEffects(owner, game);
	assert.equal(owner.hp, 100, "and every further tick");
});
