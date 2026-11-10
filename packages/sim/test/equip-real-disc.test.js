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
	const { buildSlotMatrix, canEquipType, autoEquip, deriveSlotTypes, ITEM_TWO_HANDED, SLOT_MASK } =
		await import("@grb/sim");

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
	const { slotTypes, slotEffect, packSlot, handSlot } = deriveSlotTypes(slottype);

	// BG2 has 39 item types in the demo's ITEMTYPE.2DA. SLOTTYPE's row-name
	// domain (Interface.cpp:2740–2743), 2026-11-10 disc dump: the paperdoll
	// is rows 0–9, quick items 15–17, the backpack band 18–33 ("Personal
	// Item", mask −1), magic weapon 34, quick weapons 35–38. FLAGS col5 is
	// NOT an existence gate (helmet row 6 has FLAGS 0 yet exists — bit0 is
	// FindStealableItem's stealability mask, Inventory.cpp:2108).
	assert.equal(matrix.length, 39);
	assert.equal(slotTypes[1], SLOT_MASK.armor); // Armor, FLAGS 0
	assert.equal(slotTypes[6], SLOT_MASK.helm); // Helmet, FLAGS 0
	assert.equal(slotTypes[9], SLOT_MASK.shield | SLOT_MASK.weapon); // off-hand
	assert.equal(slotTypes[7], SLOT_MASK.ring); // rings live at 7/8
	assert.equal(slotTypes[35] & SLOT_MASK.weapon, SLOT_MASK.weapon);
	assert.equal(slotTypes[10], 0); // Bare Hands — mask 0 accepts nothing
	assert.equal(slotTypes[34], 0); // magic weapon — mask 0, skipped by AUTOEQUIP
	assert.equal(slotEffect[34], 3); // SLOT_EFFECT_MAGIC
	assert.ok(packSlot[18] && packSlot[19] && packSlot[33]); // backpack band
	assert.ok(!packSlot[9] && !packSlot[35] && !packSlot[1]);
	assert.ok(handSlot[9] && handSlot[35] && handSlot[38]); // WhyCantEquip domain
	assert.ok(!handSlot[1] && !handSlot[18]);
	assert.equal(slotTypes[40], undefined); // no row → no slot

	const itmCache = new Map();
	const load = async (resref) => {
		let itm = itmCache.get(resref);
		if (!itm) {
			itm = parseItm({
				name: resref,
				bytes: await scheduler.getBytes(resref, TYPE_BY_EXT.itm),
			});
			itmCache.set(resref, itm);
		}
		return itm;
	};
	const typeOf = (resref) => itmCache.get(resref).itemType; // sync view, equip law's contract
	const sword = (await load("SW1H01")).itemType;
	const armor = (await load("LEAT01")).itemType;
	const potion = (await load("POTN54")).itemType;

	// The law itself: each real item type accepts its own equipment slot and
	// nothing else; the pack accepts all three.
	assert.ok(canEquipType(matrix, sword, SLOT_MASK.weapon));
	assert.ok(!canEquipType(matrix, sword, SLOT_MASK.armor));
	assert.ok(canEquipType(matrix, armor, SLOT_MASK.armor));
	assert.ok(!canEquipType(matrix, potion, SLOT_MASK.weapon));
	for (const t of [sword, armor, potion]) assert.ok(canEquipType(matrix, t, 0x8000));

	// AUTOEQUIP on the real tables (Inventory.cpp:610–652 walk): the pack
	// band 18–33 is skipped (this exact trap once "equipped" a sword into
	// backpack row 18), and the longsword — not two-handed, pin that —
	// lands in the first weapon-matching row 9, the BG2 off-hand slot,
	// ahead of the Quick Weapon band 35–38. The potion's ITEMTYPE row has
	// the Item bit, so the loop parks it in Quick Item row 15 — also
	// GemRB's own result. The round-77 user symptom ("equipping any items
	// seems to not work at all") was the FLAGS gate rejecting
	// armor/belt/boots/cloak/helmet/shield rows.
	const ctx = {
		slotTypes,
		slotEffect,
		packSlot,
		handSlot,
		matrix,
		itemTypeOf: typeOf,
		itemFlagsOf: (r) => itmCache.get(r)?.flags ?? 0,
	};
	assert.equal((itmCache.get("SW1H01").flags & ITEM_TWO_HANDED) >>> 0, 0);
	const bag = { items: [{ resref: "SW1H01", location: -1 }] };
	assert.equal(autoEquip({ inv: bag, index: 0, ...ctx }).slot, 9);
	const arm = { items: [{ resref: "LEAT01", location: -1 }] };
	assert.equal(autoEquip({ inv: arm, index: 0, ...ctx }).slot, 1);
	const pot = { items: [{ resref: "POTN54", location: -1 }] };
	assert.ok(matrix[potion] & SLOT_MASK.item);
	assert.equal(autoEquip({ inv: pot, index: 0, ...ctx }).slot, 15);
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
