// Equipping-effect law: the ITM equipping block lands on the wearer's fx
// queue stamped (Item.cpp:59–62), op 0 writes the AC line (CombatInfo.cpp:
// 44–57 via FXOpcodes.cpp:979–1016; the id is effects.ids' 0x0, not IESDP's
// EE-table 2), op 98 heals on an interval
// (FXOpcodes.cpp:3477–3535, `_nextHeal` deviation), and RemoveEquippingEffects
// drops one slot — tombstone swept before the recompute so the bonus is gone
// the same tick (Map.cpp:424 + EffectQueue.cpp:1396–1408).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applyEquipEffects,
	attackRoll,
	FX_DURATION,
	ITEM_CASTERLEVEL,
	OPCODE_AC,
	OPCODE_REGENERATION,
	RPD_MODE,
	refreshActorEffects,
	removeEquipEffects,
	SLOT_ALL,
	STAT,
	StatTable,
} from "@grb/sim";

const TPS = 15; // DEFAULT_TICKS_PER_SEC (Interface.h:101)
const gameAt = (t) => ({ gameTime: t, time: { ticksPerSec: TPS } });

/** Bare ITM equipping-block record in readEffectV1 shape (core effect.js). */
const eq = (o) => ({
	opcode: 0,
	target: 1, // FX_TARGET_SELF — equip effects belong to the wearer
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED, // 2 — the classic equipping timing
	resistance: 1, // NOT_RESISTABLE
	duration: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	resource: "",
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	isSaveForHalfDamage: 0,
	...o,
});

/** Actor with a StatTable whose natural AC is `ac` (host bootstrap law). */
const makeActor = ({ hp = 10, hpMax = 10, ac = 10 } = {}) => {
	const actor = { hp, hpMax };
	actor.stats = new StatTable();
	actor.stats.setBase(STAT.AC, ac);
	return actor;
};

/** The host's equip/unequip pass (apps/web/main.js refreshEquipPass): sweep
 * tombstones first, then the map-tick recompute bracket. */
const equipPass = (actor, t) => {
	actor.fxqueue?.cleanup();
	refreshActorEffects(actor, gameAt(t)); // map.js recompute bracket + haste
};

test("applyEquipEffects queues stamped records and the first pass writes AC (Item.cpp:59–62, CombatInfo.cpp:52–56)", () => {
	const owner = makeActor();
	const game = gameAt(100);
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 3 })],
		resref: "LEAT01",
		slot: 8,
		game,
	});
	assert.equal(owner.fxqueue.effects.length, 1, "timing-2 record lives on the queue");
	const fx = owner.fxqueue.effects[0];
	// Stamps: Item::GetEffectBlock InventorySlot/CasterLevel + the importer's
	// source identity (ITMImporter.cpp:349–357, SourceType 1 = item).
	assert.equal(fx.inventorySlot, 8);
	assert.equal(fx.casterLevel, ITEM_CASTERLEVEL); // miscrule.2da ITEM_CASTERLEVEL = 10
	assert.equal(fx.sourceType, 1);
	assert.equal(fx.sourceRef, "LEAT01");
	assert.equal(fx.caster, owner); // the wearer "casts" the item's block
	// Timed generic bonus: additive onto the natural base, no base mutation.
	assert.equal(owner.stats.getStat(STAT.AC), 13);
	assert.equal(owner.stats.getBase(STAT.AC), 10);
	// Idempotent across recompute passes (the stat-mods recompute law).
	equipPass(owner, 101);
	equipPass(owner, 102);
	assert.equal(owner.stats.getStat(STAT.AC), 13);
});

test("RemoveEquippingEffects targets one slot, leaves others and non-equipped records (EffectQueue.cpp:1396–1408)", () => {
	const owner = makeActor();
	const game = gameAt(0);
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 3 }), eq({ opcode: OPCODE_AC, parameter1: 1 })],
		resref: "RING1",
		slot: 16,
		game,
	});
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 4 })],
		resref: "RING2",
		slot: 17,
		game,
	});
	// A timed spell effect in the same queue must survive slot removal.
	owner.fxqueue.applyEffectOnTarget(
		eq({
			opcode: OPCODE_AC,
			parameter1: 2,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
		owner,
		game,
	);
	assert.equal(owner.stats.getStat(STAT.AC), 20); // 10 + 3 + 1 + 4 + 2
	assert.equal(owner.fxqueue.effects.length, 4);

	assert.equal(removeEquipEffects({ owner, slot: 16 }), true);
	assert.equal(removeEquipEffects({ owner, slot: 16 }), false, "nothing left in the slot");
	equipPass(owner, 1); // sweep the JUST_EXPIRED tombstones, then recompute
	assert.equal(
		owner.fxqueue.effects.filter(
			(f) => f.inventorySlot === 16 && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
		).length,
		0,
	);
	assert.ok(
		owner.fxqueue.effects.some((f) => f.inventorySlot === 17),
		"the other ring keeps its record",
	);
	assert.ok(
		owner.fxqueue.effects.some((f) => f.timingMode === FX_DURATION.ABSOLUTE),
		"timed spell effect untouched (INSTANT_LIMITED prepared to ABSOLUTE on apply)",
	);
	assert.equal(owner.stats.getStat(STAT.AC), 16); // 10 + 4 + 2
});

test("SLOT_ALL clears every equipped slot at once (the 0xffffffff full-clear, IniSpawn.cpp:607)", () => {
	const owner = makeActor();
	const game = gameAt(0);
	for (const [slot, p1] of [
		[8, 3],
		[16, 1],
	]) {
		applyEquipEffects({
			owner,
			effects: [eq({ opcode: OPCODE_AC, parameter1: p1 })],
			resref: `ITEM${slot}`,
			slot,
			game,
		});
	}
	assert.equal(owner.stats.getStat(STAT.AC), 14);
	assert.equal(removeEquipEffects({ owner, slot: SLOT_ALL }), true);
	equipPass(owner, 1);
	assert.equal(owner.stats.getStat(STAT.AC), 10);
	assert.equal(removeEquipEffects({ owner, slot: SLOT_ALL }), false);
});

test("op 0 INSTANT_PERMANENT raises natural AC via SetNatural, not a per-tick bonus (CombatInfo.cpp:46–51)", () => {
	const owner = makeActor();
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 5, timingMode: FX_DURATION.INSTANT_PERMANENT })],
		resref: "PERMAC",
		slot: 8,
		game: gameAt(0),
	});
	// The permanent variant executes once and is not kept on the queue
	// ("don't stick around if executed permanently", EffectQueue.cpp:1264–1274).
	assert.equal(owner.stats.getBase(STAT.AC), 15);
	assert.equal(owner.stats.getStat(STAT.AC), 15);
	equipPass(owner, 1); // swept tombstone must not re-raise the base
	assert.equal(owner.stats.getBase(STAT.AC), 15);
	assert.equal(owner.stats.getStat(STAT.AC), 15);
});

test("op 0 mask 16 caps AC to p1 while equipped — the LEAT01 armor path (FXOpcodes.cpp:1009–1016)", () => {
	// LEAT01's record verbatim: op0 p1=8 p2=16 timing 2 on an actor with
	// natural AC 10 (the CRE default). Armor must pin AC to 8, not add 8.
	const owner = makeActor(); // base AC 10
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 8, parameter2: 16 })],
		resref: "LEAT01",
		slot: 8,
		game: gameAt(0),
	});
	assert.equal(owner.stats.getSignedStat(STAT.AC), 8, "AC 10 → cap 8");
	assert.equal(
		owner.stats.getBase(STAT.AC),
		10,
		"cap lives on the mod, not the base (deflection analog)",
	);
	equipPass(owner, 1);
	assert.equal(owner.stats.getSignedStat(STAT.AC), 8, "idempotent across passes");
	assert.equal(removeEquipEffects({ owner, slot: 8 }), true);
	equipPass(owner, 2);
	assert.equal(owner.stats.getSignedStat(STAT.AC), 10, "cap gone with the armor");
	// The cap never raises an actor already at or under p1 (:1010 guard).
	const slick = makeActor({ ac: 5 });
	applyEquipEffects({
		owner: slick,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 8, parameter2: 16 })],
		resref: "LEAT01",
		slot: 8,
		game: gameAt(0),
	});
	equipPass(slick, 1);
	assert.equal(slick.stats.getSignedStat(STAT.AC), 5, "AC 5 stays 5 — a cap, never a floor");
});

test("op 0 damage-type bits 1/2/4/8 feed the per-type AC modifier stats (FXOpcodes.cpp:1022–1035)", () => {
	// LEAT01's two −2 records verbatim (piercing p2=4, missile p2=2) plus a
	// LEAT04-style +2 slashing (p2=8): each bit must write only its own stat,
	// signed, while the AC total stays untouched (that is the cap's job).
	const owner = makeActor(); // base AC 10
	applyEquipEffects({
		owner,
		effects: [
			eq({ opcode: OPCODE_AC, parameter1: -2, parameter2: 4 }),
			eq({ opcode: OPCODE_AC, parameter1: -2, parameter2: 2 }),
			eq({ opcode: OPCODE_AC, parameter1: 2, parameter2: 8 }),
		],
		resref: "TESTARM",
		slot: 8,
		game: gameAt(0),
	});
	assert.equal(owner.stats.getSignedStat(STAT.AC), 10, "total AC is not the per-type line");
	assert.equal(owner.stats.getSignedStat(STAT.ACPIERCINGMOD), -2);
	assert.equal(owner.stats.getSignedStat(STAT.ACMISSILEMOD), -2, "missile line");
	assert.equal(owner.stats.getSignedStat(STAT.ACCRUSHINGMOD), 0, "crushing line untouched");
	assert.equal(owner.stats.getSignedStat(STAT.ACSLASHINGMOD), 2);
	equipPass(owner, 1);
	assert.equal(owner.stats.getSignedStat(STAT.ACPIERCINGMOD), -2, "idempotent across passes");
	assert.equal(owner.stats.getSignedStat(STAT.ACSLASHINGMOD), 2);
	// A combined mask (1|4 = crushing+piercing) applies both (:1022–1030).
	const duo = makeActor();
	applyEquipEffects({
		owner: duo,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 1, parameter2: 1 | 4 })],
		resref: "TESTARM",
		slot: 8,
		game: gameAt(0),
	});
	assert.equal(duo.stats.getSignedStat(STAT.ACCRUSHINGMOD), 1);
	assert.equal(duo.stats.getSignedStat(STAT.ACPIERCINGMOD), 1);
	// Unequipping returns every line to zero.
	assert.equal(removeEquipEffects({ owner, slot: 8 }), true);
	equipPass(owner, 2);
	assert.equal(owner.stats.getSignedStat(STAT.ACPIERCINGMOD), 0);
	assert.equal(owner.stats.getSignedStat(STAT.ACSLASHINGMOD), 0);
});

test("op 98 RPD_SECONDS heals one HP per interval, never on first apply (FXOpcodes.cpp:3492–3535)", () => {
	const owner = makeActor({ hp: 5, hpMax: 10 });
	const game = gameAt(100);
	// vampreg's record: p1=2 s, p2=RPD_SECONDS — interval 2×15 = 30 ticks.
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_REGENERATION, parameter1: 2, parameter2: RPD_MODE.SECONDS })],
		resref: "VAMPREG",
		slot: 16,
		game,
	});
	assert.equal(owner.hp, 5, "first apply only sets the clock — no cheat heal (:3529–3532)");
	for (const t of [110, 120, 129]) equipPass(owner, t);
	assert.equal(owner.hp, 5, "healing only lands at the interval (:3494–3496)");
	equipPass(owner, 130); // first heal exactly at nextHeal
	assert.equal(owner.hp, 6);
	equipPass(owner, 159); // :3507 one call per interval — still inside [130,160)
	assert.equal(owner.hp, 6);
	equipPass(owner, 160); // second heal, one interval after the first
	assert.equal(owner.hp, 7);
	// Clamped to the endurance ceiling like the upstream HP base clamps.
	owner.hp = 10;
	equipPass(owner, 190);
	assert.equal(owner.hp, 10);
	// Dead actors are not healed (deviation: upstream strips effects at death).
	owner.hp = 0;
	equipPass(owner, 220);
	assert.equal(owner.hp, 0);
	// Unequipping stops the regen for good.
	assert.equal(removeEquipEffects({ owner, slot: 16 }), true);
	equipPass(owner, 250);
	equipPass(owner, 400);
	assert.equal(owner.hp, 0);
});

test("op 98 non-seconds modes decline with NOT_APPLIED, keeping the record (deviation: RPD_* subset)", () => {
	const owner = makeActor({ hp: 5, hpMax: 10 });
	applyEquipEffects({
		owner,
		effects: [eq({ opcode: OPCODE_REGENERATION, parameter1: 10, parameter2: RPD_MODE.PERCENT })],
		resref: "RINGX",
		slot: 16,
		game: gameAt(0),
	});
	assert.equal(owner.hp, 5);
	assert.equal(owner.fxqueue.effects.length, 1, "a declined record keeps its timing");
});

test("combat reads the recomputed AC line, not the legacy field (CombatInfo.cpp:88–94)", () => {
	const target = makeActor({ ac: -3 });
	target.hp = 20;
	target.hpMax = 20;
	// Fixed roll: d20 = 1+floor(0.3×20) = 6; THAC0 10 ⇒ needs AC ≥ +4 to be hit.
	const game = { rng: () => 0.3 };
	const attacker = {
		thac0: 10,
		weapon: { thac0Bonus: 0, diceThrown: 1, diceSides: 2, damageBonus: 0 },
	};
	assert.equal(attackRoll({ game, attacker, target }), null, "AC −3 ducks the swing");
	applyEquipEffects({
		owner: target,
		effects: [eq({ opcode: OPCODE_AC, parameter1: 7 })], // −3 + 7 = +4
		resref: "PLAT01",
		slot: 8,
		game: gameAt(0),
	});
	assert.equal(target.stats.getStat(STAT.AC), 4);
	assert.ok(attackRoll({ game, attacker, target }), "the same swing now connects");
	assert.ok(target.hp < 20);
});
