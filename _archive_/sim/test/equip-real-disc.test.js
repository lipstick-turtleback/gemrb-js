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
	// the AC cap, two per-type −2 records (negated to +2 by BG2's
	// ReverseToHit HandleBonus SUB arms), immunities, op145.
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
	// modifier stats NEGATED (HandleBonus SUB arm, BG2 ReverseToHit=1,
	// gemrb.ini:146): piercing (p2=4) and missile (p2=2) get +2 (worse).
	assert.equal(
		owner.stats.getSignedStat(STAT.ACPIERCINGMOD),
		2,
		"op0 p1=-2 p2=4 → piercing AC modifier +2 (BG2 negation)",
	);
	assert.equal(
		owner.stats.getSignedStat(STAT.ACMISSILEMOD),
		2,
		"op0 p1=-2 p2=2 → missile AC modifier +2 (BG2 negation)",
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
		2,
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

test("equip-to-swing: shield cannot mask the weapon; projection keeps every combat field (P09)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parse2da, parseItm, findWeaponExtHeader, TYPE_BY_EXT } = await import(
		"@grb/core"
	);
	const { deriveSlotTypes, equippedMainHand, weaponInfoFromHeader } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const slottype = parse2da(
		new TextDecoder().decode(await scheduler.getBytes("SLOTTYPE", TYPE_BY_EXT["2da"])),
		"SLOTTYPE",
	);
	const ctx = deriveSlotTypes(slottype);
	const load = async (resref) =>
		parseItm({ name: resref, bytes: await scheduler.getBytes(resref, TYPE_BY_EXT.itm) });

	// Audit P09 symptom: the web equip path scanned the lowest occupied
	// weapon-masked row, and BG2's off-hand row 9 (mask shield|weapon, 260)
	// holds the shield — the shield won and the equipped sword was invisible
	// to combat. equippedMainHand takes the Quick Weapon band 35–38 first.
	const inv = {
		items: [
			{ resref: "SHLD01", location: 9 },
			{ resref: "SW1H01", location: 35 },
		],
	};
	const pick = equippedMainHand({ inv, ...ctx });
	assert.equal(pick.slot, 35);
	assert.equal(pick.entry?.resref, "SW1H01");
	// The shield itself projects to fists: no weapon extended header on disc.
	assert.equal(weaponInfoFromHeader(findWeaponExtHeader(await load("SHLD01")), "SHLD01"), null);

	// AUTOEQUIP lands a lone one-handed weapon on row 9 (round-81 pin), so
	// that row is the fallback main hand when the band is empty; nothing
	// equipped stays on the fist fallback.
	assert.equal(
		equippedMainHand({ inv: { items: [{ resref: "SW1H01", location: 9 }] }, ...ctx }).slot,
		9,
	);
	assert.equal(equippedMainHand({ inv: { items: [] }, ...ctx }).slot, -1);

	// P09's second half: the web projection copied dice but dropped `range`,
	// `rechargeFlags` and the `altDice*` triplet that combat.js consumes.
	// One full-shape pin proves the shared writer carries them all. Round 252
	// adds enchantment + itemflags (Protection:Weapons op 120 prerequisite):
	// SW1H01 on disc is enchantment 0, flags 0x2c → itemflags 0x2c00 (<<8).
	const sw1h01 = await load("SW1H01");
	const w = weaponInfoFromHeader(findWeaponExtHeader(sw1h01), "SW1H01", sw1h01);
	assert.deepEqual(w, {
		resRef: "SW1H01",
		diceThrown: 2,
		diceSides: 4,
		damageBonus: 0,
		damageType: 3,
		thac0Bonus: 0,
		range: 1,
		altDiceSides: 0,
		altDiceThrown: 0,
		altDamageBonus: 0,
		rechargeFlags: 3, // USESTRENGTH|USESTRENGTH_DMG (Item.h:55/57)
		enchantment: 0,
		itemflags: 0x2c00,
	});
	// Reach law: the greatsword header carries range 2 (Inventory.cpp:1515
	// +1 → 3 feet), so an equipped reach weapon swings before fists would walk.
	assert.equal(weaponInfoFromHeader(findWeaponExtHeader(await load("SW2H10")), "SW2H10").range, 2);
});
