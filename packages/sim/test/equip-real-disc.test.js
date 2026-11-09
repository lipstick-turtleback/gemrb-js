// The equip tables exactly as the BG2 demo disc + vendored GemRB tables
// store them: ITEMTYPE.2DA slotmatrix, SLOTTYPE.2DA slot masks, and the
// canEquip verdict for real ITMs verified on the disc (longsword, leather
// armor, healing potion). Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo tables: slotmatrix + canEquip for real ITMs", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parse2da, parseItm } = await import("@grb/core");
	const { buildSlotMatrix, canEquipType, deriveSlotTypes, SLOT_MASK } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	const itemtype = parse2da(
		new TextDecoder().decode(await scheduler.getBytes("ITEMTYPE", TYPE_BY_EXT["2da"])),
		"ITEMTYPE",
	);
	const slottype = parse2da(
		new TextDecoder().decode(await scheduler.getBytes("SLOTTYPE", TYPE_BY_EXT["2da"])),
		"SLOTTYPE",
	);
	const matrix = buildSlotMatrix(itemtype);
	const { slotTypes, slotExists } = deriveSlotTypes(slottype);

	// BG2 has 39 item types in the demo's ITEMTYPE.2DA; SLOTTYPE covers the
	// 40-slot CRE layout with the equipment band (slots 0..18ish) existing.
	assert.equal(matrix.length, 39);
	assert.ok(slotTypes[16] > 0 && slotExists[16]); // rings live at 16/17 in BG2
	assert.ok(!slotExists[39]); // last CRE slot does not exist

	const typeOf = async (resref) => {
		const itm = parseItm({
			name: resref,
			bytes: await scheduler.getBytes(resref, TYPE_BY_EXT.itm),
		});
		return itm.itemType;
	};
	const sword = await typeOf("SW1H01");
	const armor = await typeOf("LEAT01");
	const potion = await typeOf("POTN54");

	// The law itself: each real item type accepts its own equipment slot and
	// nothing else; the pack accepts all three.
	assert.ok(canEquipType(matrix, sword, SLOT_MASK.weapon));
	assert.ok(!canEquipType(matrix, sword, SLOT_MASK.armor));
	assert.ok(canEquipType(matrix, armor, SLOT_MASK.armor));
	assert.ok(!canEquipType(matrix, potion, SLOT_MASK.weapon));
	for (const t of [sword, armor, potion]) assert.ok(canEquipType(matrix, t, 0x8000));
});

test("vampreg's equipping block regenerates a real actor from disc bytes", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm } = await import("@grb/core");
	const { applyEquipEffects, removeEquipEffects } = await import("@grb/sim");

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
	const game = { gameTime: 1000, time: { ticksPerSec: TPS }, rng: Math.random };
	const owner = { hp: 10, hpMax: 20 };
	// applyEquipEffects builds the fxqueue lazily (ensureFxqueue), stamping
	// every record with inventorySlot/casterLevel/sourceRef on the way in.
	applyEquipEffects({ owner, effects: ring.equippingEffects, resref: "VAMPREG", slot: 16, game });

	// vampreg's op 98 is RPD_SECONDS p1=2: 1 HP per 2 s (30 ticks). The first
	// apply only sets the next-heal clock (FXOpcodes.cpp:3529–3533 anti-cheat).
	// Upstream's guard is `Parameter5 >= gameTime` (:3492–3496), so the first
	// heal lands one tick AFTER the clock, and each resync drifts +1 per heal.
	// The other 10 records (op 101/173/206 — spell firing, no handlers ported)
	// pass through as ABORTs without touching HP.
	const end = game.gameTime + 30;
	for (let t = game.gameTime + 1; t <= end; t++) {
		game.gameTime = t;
		owner.fxqueue.refresh(game);
	}
	assert.equal(owner.hp, 10, "no healing at or before the 2 s clock (:3492–3496)");
	game.gameTime += 1;
	owner.fxqueue.refresh(game);
	assert.equal(owner.hp, 11, "first regen tick one tick past the clock");
	for (let t = 0; t < TPS * 2 + 1; t++) {
		game.gameTime += 1;
		owner.fxqueue.refresh(game);
	}
	assert.equal(owner.hp, 12, "regenerates continuously while equipped");
	// Unequipping stops it: the record is tombstoned, HP freezes.
	removeEquipEffects({ owner, slot: 16 });
	owner.fxqueue.cleanup();
	const hp = owner.hp;
	for (let t = 0; t < TPS * 3; t++) {
		game.gameTime += 1;
		owner.fxqueue.refresh(game);
	}
	assert.equal(owner.hp, hp, "regen stops when the ring leaves the slot");
});

test("LEAT01's equipping block caps a real actor's AC to 8 from disc bytes", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT, parseItm } = await import("@grb/core");
	const { applyEquipEffects, removeEquipEffects, refreshActorEffects, STAT, StatTable } =
		await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const armor = parseItm({
		bytes: (await scheduler.getBytes("LEAT01", TYPE_BY_EXT.itm)).slice(),
		name: "LEAT01",
	});
	// The full equipping block as the disc stores it (§1 of the spec):
	// the AC cap, two per-type −2 penalties, immunities, op145.
	assert.equal(armor.equippingEffects.length, 7);

	const TPS = 15;
	const game = { gameTime: 0, time: { ticksPerSec: TPS }, rng: Math.random };
	const owner = { hp: 20, hpMax: 20, stats: new StatTable() };
	owner.stats.setBase(STAT.AC, 10); // the CRE natural AC
	applyEquipEffects({ owner, effects: armor.equippingEffects, resref: "LEAT01", slot: 8, game });

	const pass = (t) => {
		game.gameTime = t;
		refreshActorEffects(owner, game); // map.js recompute bracket + haste
	};
	pass(1);
	assert.equal(owner.stats.getSignedStat(STAT.AC), 8, "op0 p1=8 p2=16 caps AC 10 → 8");
	// The per-type −2 records (FXOpcodes.cpp:1022–1033) land on the AC
	// modifier stats: piercing (p2=4) and missile (p2=2).
	assert.equal(
		owner.stats.getSignedStat(STAT.ACPIERCINGMOD),
		-2,
		"op0 p1=-2 p2=4 → piercing AC modifier −2",
	);
	assert.equal(
		owner.stats.getSignedStat(STAT.ACMISSILEMOD),
		-2,
		"op0 p1=-2 p2=2 → missile AC modifier −2",
	);
	assert.equal(
		owner.stats.getSignedStat(STAT.ACCRUSHINGMOD),
		0,
		"crushing and slashing modifiers untouched by LEAT01",
	);
	assert.equal(
		owner.stats.getSignedStat(STAT.ACSLASHINGMOD),
		0,
		"crushing and slashing modifiers untouched by LEAT01",
	);
	pass(2);
	assert.equal(owner.stats.getSignedStat(STAT.AC), 8, "cap is stable across passes");
	assert.equal(
		owner.stats.getSignedStat(STAT.ACPIERCINGMOD),
		-2,
		"per-type modifiers stable across passes",
	);
	// The op7/op145 records are unported; they stay queued inert, exactly
	// as an ABORT would upstream.
	removeEquipEffects({ owner, slot: 8 });
	owner.fxqueue.cleanup();
	pass(3);
	assert.equal(owner.stats.getSignedStat(STAT.AC), 10, "natural AC returns with the armor off");
	assert.equal(
		owner.stats.getSignedStat(STAT.ACPIERCINGMOD),
		0,
		"per-type modifiers return to 0 with the armor off",
	);
});
