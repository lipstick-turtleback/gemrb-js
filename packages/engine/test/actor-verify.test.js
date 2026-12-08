// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the unchecked Actor methods reviewed this round (owner r1217):
// VVCSort, AddVVCell, RollSaves, ResetStats, IsRunning, IsWarrior,
// GetDefaultName, dump, plus the clab trio ApplyClab_internal/ApplyClabEntry,
// WeaponSlotMatchesHand and ApplyCriticalEffect. ResetStats gained the missing
// anims->CheckColorMod() call (Actor.cpp:2671–2673); RollSaves mirrors the
// misc-rule function-local static (Actor.cpp:3235); AddVVCell fixed to the
// multiset UPPER bound.

import assert from "node:assert/strict";
import test from "node:test";
import { adjustEnchantment, vvcSort, weaponSlotMatchesHand } from "../src/core/Scriptable/Actor.js";
import { Actor, GFFlags, IE, IE_ITEM, IF, Point } from "../src/index.js";

function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	a.activate();
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

// --- VVCSort (Actor.cpp:9246–9249) / AddVVCell (Actor.cpp:9280–9294) ---

test("vvcSort orders by YOffset (Actor.cpp:9246–9249)", () => {
	assert.equal(vvcSort({ YOffset: 3 }, { YOffset: 5 }), true);
	assert.equal(vvcSort({ YOffset: 5 }, { YOffset: 3 }), false);
	assert.equal(vvcSort({ YOffset: 4 }, { YOffset: 4 }), false, "equal keys are not 'less'");
});

test("addVVCell: positions the cell, groups the dict by ResRef, keeps the multiset order", () => {
	const mkVvc = (resName, yOffset) => ({
		ResName: resName,
		YOffset: yOffset,
		pos: null,
		setPos(p) {
			this.pos = p;
		},
	});
	const actor = mkActor();
	actor.Pos = new Point(40, 60);
	const a = mkVvc("fx_fire", 10);
	const b = mkVvc("fx_fire", 30);
	const c = mkVvc("fx_ice", 20);
	const d = mkVvc("fx_fire", 10); // equal YOffset — insertion order preserved
	actor.addVVCell(a);
	actor.addVVCell(b);
	actor.addVVCell(c);
	actor.addVVCell(d);
	assert.equal(a.pos, actor.Pos, "SetPos(Pos)");
	assert.deepEqual(actor.getVVCCells("fx_fire"), [a, b, d], "multimap equal keys keep call order");
	assert.deepEqual(
		actor.vfxQueue,
		[a, d, c, b],
		"sorted by YOffset, equal keys appended (multiset upper bound)",
	);
	assert.equal(
		flatCount(actor.vfxDict),
		actor.vfxQueue.length,
		"dict and queue stay in lockstep (Actor.cpp:9293 assert)",
	);
	function flatCount(dict) {
		let n = 0;
		for (const cells of dict.values()) n += cells.length;
		return n;
	}
});

// --- RollSaves (Actor.cpp:3233–3242) ---

test("rollSaves: ctor pre-rolls, re-rolls only with IF_USEDSAVE, clears the flag", () => {
	// Scriptable.cpp:52 gives new actors IF_VISIBLE | IF_USEDSAVE, so the Actor
	// constructor's RollSaves (Actor.cpp:3233–3242) rolls the initial throws.
	let next = 0;
	const rand = (lo, hi) => {
		next++;
		assert.equal(hi, 20, "BG2 misc-rule dice sides");
		return lo + (next % 20);
	};
	const actor = mkActor(
		{},
		{ rand, gameData: { getMiscRule: (row) => (row === "SAVING_THROW_DICE_SIDES" ? 20 : 0) } },
	);
	assert.ok(
		actor.lastSave.savingThrow.every((v) => v >= 1 && v <= 20),
		"initial throws pre-rolled at construction",
	);
	assert.equal(actor.InternalFlags & IF.USEDSAVE, 0, "IF_USEDSAVE cleared by the ctor roll");
	const snapshot = [...actor.lastSave.savingThrow];
	actor.rollSaves();
	assert.deepEqual(actor.lastSave.savingThrow, snapshot, "no flag → no rolls");
	actor.InternalFlags |= IF.USEDSAVE;
	actor.rollSaves();
	assert.ok(actor.lastSave.savingThrow.every((v) => v >= 1 && v <= 20));
	assert.notDeepEqual(actor.lastSave.savingThrow, snapshot, "re-rolled");
	assert.equal(actor.InternalFlags & IF.USEDSAVE, 0);
	// The dice sides are a per-process static (Actor.cpp:3235): a second actor
	// with different gameData still rolls d20.
	const second = mkActor({}, { rand: (lo) => lo, gameData: { getMiscRule: () => 12 } });
	assert.deepEqual(second.lastSave.savingThrow, [1, 1, 1, 1, 1], "cached static, not re-read");
});

// --- IsRunning (Actor.h:789) ---

test("isRunning mirrors IF_RUNFLAGS", () => {
	const actor = mkActor();
	assert.equal(actor.isRunning(), false);
	actor.InternalFlags |= IF.RUNFLAGS;
	assert.equal(actor.isRunning(), true);
	actor.InternalFlags &= ~IF.RUNFLAGS;
	assert.equal(actor.isRunning(), false);
});

// --- IsWarrior (Actor.h:1024) ---

test("isWarrior: fighter/barbarian/ranger/paladin levels, nothing else", () => {
	const warrior = mkActor({}, { getFighterLevel: () => 2 });
	assert.equal(warrior.isWarrior(), true);
	const paladin = mkActor({}, { getPaladinLevel: () => 1 });
	assert.equal(paladin.isWarrior(), true);
	const ranger = mkActor({}, { getRangerLevel: () => 3 });
	assert.equal(ranger.isWarrior(), true);
	const barbarian = mkActor({}, { getBarbarianLevel: () => 1 });
	assert.equal(barbarian.isWarrior(), true);
	const mage = mkActor(
		{},
		{ getMageLevel: () => 9, getThiefLevel: () => 4, getBardLevel: () => 2 },
	);
	assert.equal(mage.isWarrior(), false);
});

// --- GetDefaultName (Actor.h:687–690) ---

test("getDefaultName: long name while talking, short name otherwise", () => {
	const actor = mkActor();
	actor.ShortName = "Minsc";
	actor.LongName = "Minsc, Boo's Friend";
	actor.TalkCount = 0;
	assert.equal(actor.getDefaultName(), "Minsc");
	actor.TalkCount = 3;
	assert.equal(actor.getDefaultName(), "Minsc, Boo's Friend");
});

// --- ResetStats (Actor.cpp:2669–2700) ---

test("resetStats: clears effect scratch, snapshots PrevStats, restores BaseStats", () => {
	const calls = [];
	const actor = mkActor(
		{ [IE.IE_STR]: 16, [IE.IE_HITPOINTS]: 30 },
		{
			spellbook: { clearBonus: () => calls.push("clearBonus") },
		},
	);
	actor.anims = { checkColorMod: () => calls.push("checkColorMod") }; // Actor.cpp:2671–2673
	actor.Modified[IE.IE_STR] = 18;
	const oldModified = [...actor.Modified];
	actor.projectileImmunity.push(true);
	actor.BardSong = "bard_song";
	actor.spellStates.fill(5);

	const prev = actor.resetStats(false);
	assert.deepEqual(prev, oldModified, "prev is the OLD Modified snapshot (Actor.cpp:2685–2689)");
	assert.equal(actor.Modified[IE.IE_STR], 16, "Modified copied back from BaseStats");
	assert.equal(actor.BardSong, "");
	assert.equal(actor.projectileImmunity.length, 0);
	assert.equal(actor.spellStates.length, actor.spellStatesSize);
	assert.ok(actor.spellStates.every((v) => v === 0));
	assert.deepEqual(
		calls,
		["checkColorMod", "clearBonus"],
		"color mods expire before bonus spells (Actor.cpp order)",
	);
	assert.equal(actor.InternalFlags & IF.INITIALIZED, 0, "init=false does not latch IF_INITIALIZED");

	actor.Modified[IE.IE_STR] = 20;
	const prevInit = actor.resetStats(true);
	assert.deepEqual(prevInit, [...actor.BaseStats], "init snapshot is BaseStats");
	assert.equal(actor.InternalFlags & IF.INITIALIZED, IF.INITIALIZED, "IF_INITIALIZED latched");
	assert.equal(actor.Modified[IE.IE_STR], 16);
});

// --- dump (Actor.cpp:5004–5069) ---

test("dump returns the debug buffer with the upstream field set", () => {
	const actor = mkActor({ [IE.IE_HITPOINTS]: 27, [IE.IE_STATE_ID]: 0x1, [IE.IE_MC_FLAGS]: 0x2000 });
	actor.Name = "Test Actor";
	actor.ShortName = "Tester";
	actor.LongName = "Tester the Tester";
	actor.Dialog = "dlgref";
	actor.TalkCount = 2;
	actor.InParty = 1;
	actor.AreaName = "AR0600";
	actor.Pos = new Point(10, 20);
	actor.Destination = new Point(30, 40);
	actor.scriptName = "scr01";
	actor.InternalFlags = IF.USEDSAVE;
	const buffer = actor.dump(false); // capture without the DEBUG log
	assert.match(buffer, /^Debugdump of Actor .* \(Tester, Tester the Tester\):/);
	assert.match(buffer, /Scripts:/);
	assert.match(buffer, /Area: {7}AR0600 .* Dest: /);
	assert.match(buffer, /Dialog: {5}dlgref {4}TalkCount: {2}2/);
	assert.match(buffer, /Global ID: {2}\d+ {3}PartySlot: 1/);
	assert.match(buffer, /Script name: scr01\s+ {4}Current action: -1 {4}Total: 0/);
	assert.match(buffer, /Int\. Flags: 0x400 {4}MC Flags: 0x2000/);
	assert.match(buffer, /State: 0x1 {5}current state: 0x1/);
	assert.match(buffer, /Levels \(average: \d+\):/);
	assert.match(buffer, /current HP: 27/);
	assert.match(buffer, /WaitCounter: \d+/);
	assert.match(buffer, /LastTarget: 0/);
});

test("dump reflects the ONE_BYTE_ANIMID color-count branch", () => {
	const actor = mkActor(
		{ [IE.IE_COLORCOUNT]: 3 },
		{ hasFeature: (flag) => flag === GFFlags.ONE_BYTE_ANIMID },
	);
	actor.Modified[IE.IE_COLORS] = 4;
	actor.Modified[IE.IE_COLORS + 1] = 5;
	actor.Modified[IE.IE_COLORS + 2] = 6;
	const buffer = actor.dump(false);
	const colorsLine = buffer.split("\n").find((line) => line.startsWith("Colors:"));
	assert.equal(colorsLine, "Colors:      4   5   6", "IE_COLORCOUNT colors, not the fixed 7");
	const plain = mkActor({}, { hasFeature: () => false }).dump(false);
	const plainLine = plain.split("\n").find((line) => line.startsWith("Colors:"));
	assert.equal(plainLine.split("   ").length, 9, "7 colors for non-one-byte games");
});

// --- WeaponSlotMatchesHand (Actor.cpp:9537–9550) ---

test("weaponSlotMatchesHand: 0 current weapon, 1 main, 2 off-hand, 3 all", () => {
	const wi = { item: { Name: "sw01" } };
	assert.equal(weaponSlotMatchesHand(0, wi, { SourceRef: "sw01" }, false), true);
	assert.equal(weaponSlotMatchesHand(0, wi, { SourceRef: "sw02" }, false), false);
	assert.equal(weaponSlotMatchesHand(1, wi, { SourceRef: "zz" }, false), true, "main hand");
	assert.equal(weaponSlotMatchesHand(1, wi, { SourceRef: "zz" }, true), false, "not off-hand");
	assert.equal(weaponSlotMatchesHand(2, wi, { SourceRef: "zz" }, true), true, "off-hand");
	assert.equal(weaponSlotMatchesHand(2, wi, { SourceRef: "zz" }, false), false);
	assert.equal(weaponSlotMatchesHand(3, wi, { SourceRef: "zz" }, true), true, "all weapons");
	assert.equal(weaponSlotMatchesHand(3, wi, { SourceRef: "zz" }, false), true);
	assert.equal(weaponSlotMatchesHand(4, wi, { SourceRef: "sw01" }, false), false, "unknown slot");
});

// --- AdjustEnchantment (Actor.cpp:9552–9615) ---

function enchantmentWeapon(flags = 0, enchantment = 0) {
	return {
		enchantment,
		itemflags: 0,
		wflags: 0,
		critmulti: 1,
		item: { Name: "SW01", ItemType: 1, Flags: flags },
	};
}

function enchantmentTarget(race = 7) {
	return { getStat: (stat) => (stat === IE.IE_RACE ? race : 0) };
}

function enchantmentQueue(effects = []) {
	return { hasEffect: (ref) => effects.find((fx) => fx.name === ref.name) ?? null };
}

test("adjustEnchantment: creature-type override respects IDS, item type and hand filters", () => {
	const wi = enchantmentWeapon(0, 2);
	const target = enchantmentTarget();
	const fx = {
		name: "EnchantmentVsCreatureType",
		Parameter1: 7,
		Parameter2: 4, // RACE
		Parameter3: 1, // main hand
		Parameter4: 0,
		IsVariable: 5,
		SourceRef: "SW01",
	};
	const wielder = (effect = fx, left = false) => ({
		usedLeftHand: left,
		fxqueue: enchantmentQueue(effect ? [effect] : []),
	});
	assert.equal(adjustEnchantment(wielder(), target, wi), 5);
	assert.equal(adjustEnchantment(wielder(), enchantmentTarget(8), wi), 2, "race mismatch");
	assert.equal(
		adjustEnchantment(wielder({ ...fx, Parameter1: 0 }), enchantmentTarget(8), wi),
		5,
		"IDS wildcard",
	);
	assert.equal(
		adjustEnchantment(wielder({ ...fx, Parameter4: 2 }), target, wi),
		2,
		"item type mismatch",
	);
	assert.equal(
		adjustEnchantment(wielder(fx, true), target, wi),
		2,
		"off-hand does not match main-hand slot",
	);
	assert.equal(
		adjustEnchantment(wielder({ ...fx, Parameter3: 0, SourceRef: "SW02" }), target, wi),
		2,
		"current-weapon name mismatch",
	);
	assert.equal(adjustEnchantment(wielder(null), target, wi), 2, "no override keeps the base value");
});

test("adjustEnchantment: bonus selector covers all twelve upstream weapon categories", () => {
	const { MAGICAL, SILVER, TWO_HANDED, CURSED, COLD_IRON } = IE_ITEM;
	const cases = [
		[0, 0, 0, true],
		[0, 0, 5, false],
		[1, MAGICAL, 0, true],
		[1, 0, 0, false],
		[2, 0, 0, true],
		[2, MAGICAL, 0, false],
		[3, SILVER, 0, true],
		[3, 0, 0, false],
		[4, 0, 0, true],
		[4, SILVER, 0, false],
		[5, 0, 0, true],
		[5, MAGICAL | SILVER, 0, false],
		[6, TWO_HANDED, 0, true],
		[6, 0, 0, false],
		[7, 0, 0, true],
		[7, TWO_HANDED, 0, false],
		[8, CURSED, 0, true],
		[8, 0, 0, false],
		[9, 0, 0, true],
		[9, CURSED, 0, false],
		[10, COLD_IRON, 0, true],
		[10, 0, 0, false],
		[11, 0, 0, true],
		[11, COLD_IRON, 0, false],
		[12, MAGICAL | SILVER | TWO_HANDED | CURSED | COLD_IRON, 0, false],
	];
	for (const [mode, flags, enchantment, matches] of cases) {
		const fx = {
			name: "EnchantmentBonus",
			Parameter1: 4,
			Parameter2: mode,
			Parameter4: 0,
			IsVariable: 3, // all weapons
			SourceRef: "SW01",
		};
		const wielder = { usedLeftHand: false, fxqueue: enchantmentQueue([fx]) };
		assert.equal(
			adjustEnchantment(wielder, enchantmentTarget(), enchantmentWeapon(flags, enchantment)),
			matches ? enchantment + 4 : enchantment,
			`selector ${mode}, flags ${flags}, enchantment ${enchantment}`,
		);
	}
});

test("adjustEnchantment: bonus gates and override-then-bonus order match upstream", () => {
	const wi = enchantmentWeapon(IE_ITEM.MAGICAL, 2);
	const target = enchantmentTarget();
	const bonus = {
		name: "EnchantmentBonus",
		Parameter1: 4,
		Parameter2: 0, // compares the ORIGINAL wi.enchantment, not the override
		Parameter4: 0,
		IsVariable: 1, // main hand
		SourceRef: "SW01",
	};
	const override = {
		name: "EnchantmentVsCreatureType",
		Parameter1: 7,
		Parameter2: 4,
		Parameter3: 1,
		Parameter4: 0,
		IsVariable: 9,
		SourceRef: "SW01",
	};
	const wielder = (effects, left = false) => ({
		usedLeftHand: left,
		fxqueue: enchantmentQueue(effects),
	});
	assert.equal(adjustEnchantment(wielder([bonus]), target, wi), 6);
	assert.equal(
		adjustEnchantment(wielder([{ ...bonus, Parameter4: 2 }]), target, wi),
		2,
		"item type mismatch",
	);
	assert.equal(adjustEnchantment(wielder([bonus], true), target, wi), 2, "hand mismatch");
	assert.equal(
		adjustEnchantment(wielder([override, bonus]), target, wi),
		13,
		"override first, then bonus",
	);
	assert.equal(
		adjustEnchantment(wielder([bonus, override]), target, wi),
		13,
		"lookup order is by effect name",
	);
});

test("modifyWeaponDamage receives the wrapped ieDword adjusted enchantment", () => {
	const wielder = mkActor();
	const target = mkActor();
	const calls = [];
	wielder.fxqueue = enchantmentQueue([
		{
			name: "EnchantmentBonus",
			Parameter1: 1,
			Parameter2: 1,
			Parameter4: 0,
			IsVariable: 3,
			SourceRef: "SW01",
		},
	]);
	target.fxqueue = {
		weaponImmunity(...args) {
			calls.push(args);
			return false;
		},
	};
	const result = wielder.modifyWeaponDamage(
		enchantmentWeapon(IE_ITEM.MAGICAL, 0xffffffff),
		target,
		5,
		false,
	);
	assert.deepEqual(result, { damage: 5, critical: false });
	assert.deepEqual(calls, [[0, 0]], "0xffffffff + 1 wraps to zero before WeaponImmunity");
});

// --- ApplyClab_internal / ApplyClabEntry (Actor.cpp:586–604, 531–584) ---

test("applyClab: remove pass clamps levels by diff; prefix dispatch AP_/GA_/RA_", () => {
	const applies = [];
	const removesFx = [];
	const removesSpell = [];
	const removesById = [];
	const table = (cells) => ({
		getRowCount: () => cells[0].length,
		queryField: (row, level) => cells[level][row], // QueryField(j=row, i=level)
	});
	const actor = mkActor(
		{},
		{
			gameData: {
				loadTable: (ref) =>
					ref === "CLABTEST"
						? table([
								["AP_fx01", "GA_sp01", "RA_7"],
								["AP_fx02", "*", "RA_8"],
								["AP_fx03", "", ""],
							])
						: null,
				hasFeature: () => false,
				getSpell: () => null, // GA_ apply path hits Actor.LearnSpell → LSR_INVALID
			},
			applySpell: (ref, _caster, _target, level) => applies.push([ref, level]),
			fxqueue: {
				setOwner: () => {},
				removeAllEffectsBySource: (ref) => removesFx.push(ref),
				hasEffect: () => null,
			},
			spellbook: {
				haveSpell: () => false,
				removeSpell: (ref) => removesSpell.push(ref),
				removeSpellById: (id) => removesById.push(id),
			},
		},
	);
	actor.applyClab("CLABTEST", 3, false, 1);
	assert.deepEqual(
		removesFx,
		["fx01", "fx02"],
		"remove pass covers levels 0..1 only (maxLevel -= diff, Actor.cpp:595)",
	);
	assert.deepEqual(
		applies.map(([ref]) => ref),
		["fx01", "fx02", "fx03"],
		"apply pass covers all three levels",
	);
	assert.deepEqual(
		applies.map(([, level]) => level),
		[0, 0, 0],
		"ApplySpell(ref, actor, actor, 0)",
	);
	assert.ok(removesSpell.includes("sp01"), "GA_ remove path");
	assert.deepEqual(removesById, [7, 8, 7, 8], "RA_ removes the ability id in both passes (atoi)");
	actor.applyClab("MISSING", 3, false, 0);
	assert.equal(applies.length, 3, "missing table → no-op (Actor.cpp:589)");
});

test("applyClab2MC: class-mask order, kit override and dual-class removal match upstream", () => {
	const calls = [];
	const levels = { 1: 3, 2: 5, 3: 7 };
	const actor = mkActor(
		{},
		{
			classcount: 4,
			class2kits: [null, { clab: "CLABFI" }, { clab: "CLABMA" }, { clab: "CLABTH" }],
		},
	);
	actor.multiclass = 0b1111;
	actor.isDualClassed = () => false;
	actor.isKitInactive = () => false;
	actor.getLevelInClass = (index) => levels[index];
	actor.applyClab = (...args) => calls.push(args);
	actor.applyClab2MC("CLABKI", 2, false, 2);
	assert.deepEqual(calls, [
		["CLABFI", 3, false, 2],
		["CLABKI", 5, false, 2],
		["CLABTH", 7, false, 2],
	]);

	calls.length = 0;
	actor.isDualClassed = () => true;
	actor.applyClab2MC("CLABKI", 2, false, 2);
	assert.deepEqual(calls, [
		["CLABFI", 3, false, 2],
		["CLABKI", 5, 2, 0],
		["CLABTH", 7, false, 2],
	]);

	calls.length = 0;
	actor.isKitInactive = () => true;
	actor.applyClab2MC("CLABKI", 2, true, 2);
	assert.deepEqual(calls, [
		["CLABFI", 3, true, 2],
		["CLABMA", 5, true, 2],
		["CLABTH", 7, true, 2],
	]);

	calls.length = 0;
	actor.multiclass = 0b1101;
	actor.applyClab2MC("CLABKI", 2, false, 2);
	assert.deepEqual(
		calls,
		[
			["CLABFI", 3, false, 2],
			["CLABTH", 7, false, 2],
		],
		"classes absent from the multiclass mask are skipped",
	);
});

// --- ApplyCriticalEffect (Actor.cpp:7336–7352) ---

test("applyCriticalEffect: casts the qualifying crit spell, respects eligibility gates", () => {
	const casts = [];
	const fx = { Resource: "splcrit", Parameter2: 0, Parameter3: 0, IsVariable: 0 };
	const actor = mkActor(
		{},
		{
			fxqueue: {
				setOwner: () => {},
				hasEffect: (ref) => (ref.name === "CastSpellOnCriticalHit" ? fx : null),
			},
			applySpell: (res, _target, _caster, level) => casts.push([res, level]),
		},
	);
	const target = mkActor();
	const wi = { item: { Name: "sw01", ItemType: 0 }, extHeader: { AttackType: 1 } };
	Actor.applyCriticalEffect(actor, target, wi, true);
	assert.deepEqual(casts, [["splcrit", 0]], "hit casts at target with GetXPLevel(false)");
	Actor.applyCriticalEffect(actor, target, wi, false);
	assert.equal(casts.length, 1, "miss effect absent from queue → nothing");
	const gated = mkActor(
		{},
		{
			fxqueue: {
				setOwner: () => {},
				hasEffect: () => ({
					Resource: "splg",
					Parameter2: 1,
					SourceRef: "other",
					Parameter3: 0,
					IsVariable: 0,
				}),
			},
			applySpell: (res) => casts.push([res, 0]),
		},
	);
	Actor.applyCriticalEffect(gated, target, wi, true);
	assert.equal(
		casts.length,
		1,
		"Parameter2=1 requires SourceRef == hitting weapon (Actor.cpp:7323)",
	);
});

// --- r1324 combat/death batch (Actor.cpp) ---

test("ProcessKillXP shares divided COMBAT XP; CR only with CHALLENGERATING (Actor.cpp:5573–5611, Game.h:38–40)", () => {
	const shares = [];
	let cr = false;
	const game = { shareXP: (xp, flags) => shares.push([xp, flags]) };
	const victim = mkActor(
		{ [IE.IE_XPVALUE]: 420 },
		{ game, hasFeature: (f) => f === GFFlags.CHALLENGERATING && cr },
	);
	const kills = [];
	const pc = mkActor();
	pc.InParty = 1;
	pc.PCStats = { notifyKill: (xp, ref) => kills.push([xp, ref]) };
	victim.ShortStrRef = 77;
	assert.equal(victim.processKillXP(pc, true), true);
	// SX_DIVIDE 1 | SX_COMBAT 4 — not 1|2, which routed BG2 kills through the CR table
	assert.deepEqual(shares.pop(), [420, 1 | 4]);
	assert.deepEqual(kills, [[420, 77]]);
	cr = true;
	victim.processKillXP(pc, true);
	assert.deepEqual(shares.pop(), [420, 1 | 4 | 2], "SX_CR joins under CHALLENGERATING");

	// controlled summons and familiars grant XP; an ordinary NPC killer does not
	const summon = mkActor({ [IE.IE_SEX]: 6, [IE.IE_EA]: 5 });
	assert.equal(victim.processKillXP(summon, true), true);
	const familiar = mkActor({ [IE.IE_EA]: 3 });
	assert.equal(victim.processKillXP(familiar, true), true);
	const npc = mkActor({ [IE.IE_EA]: 128 });
	assert.equal(victim.processKillXP(npc, true), false);
	// no XP for party victims, disabled grants or a missing killer
	assert.equal(victim.processKillXP(null, true), false);
	assert.equal(victim.processKillXP(pc, false), false);
	victim.InParty = 2;
	assert.equal(victim.processKillXP(pc, true), false);
});

test("WeaponDamageBonus: 3E bonus halves truncate toward zero for penalties (Actor.cpp:7675–7690)", () => {
	const a = mkActor(
		{ [IE.IE_STR]: 18, [IE.IE_STREXTRA]: 50 },
		{
			getStrengthBonus: (col, str, ex) => (col === 1 ? str + ex : 0),
		},
	);
	a.svc = () => a.services;
	assert.equal(a.weaponDamageBonus({ wflags: 0 }), 0, "no strength flag");
	assert.equal(a.weaponDamageBonus({ wflags: 32 }), 68, "STRMOD damage column");
	a.third = true;
	let bonus = -3;
	a.getAbilityBonus = () => bonus;
	// -3 two-handed: -3 + trunc(-1.5) = -4 (floor would give -5)
	assert.equal(a.weaponDamageBonus({ wflags: 64, itemflags: 0x200 }), -4);
	// -3 offhand: trunc(-1.5) = -1
	assert.equal(a.weaponDamageBonus({ wflags: 32 | 16, itemflags: 0 }), -1);
	bonus = 3;
	assert.equal(a.weaponDamageBonus({ wflags: 32, itemflags: 0x200 }), 4);
});

test("IncrementDeathVariable caps ieVariable at 32 chars and logs (Actor.cpp:5924–5934)", () => {
	const seen = [];
	const a = mkActor();
	a.incrementOrCreateVariable = (_vars, key, value) => seen.push([key, value]);
	a.incrementDeathVariable({}, "SPRITE_IS_DEAD{}", "IMOEN2");
	assert.deepEqual(seen.pop(), ["SPRITE_IS_DEADIMOEN2", 1]);
	a.incrementDeathVariable({}, "SPRITE_IS_DEAD{}", "A_VERY_LONG_SCRIPT_NAME_X");
	const [capped] = seen.pop();
	assert.equal(capped, "SPRITE_IS_DEADA_VERY_LONG_SCRIPT");
	assert.equal(capped.length, 32, "FixedSizeString<32> (ie_types.h:103)");
	a.incrementDeathVariable({}, "SPRITE_IS_DEAD{}", "");
	assert.equal(seen.length, 0, "an empty name sets nothing");
});

test("ShouldStopAttack / CalculateSpeed dispatch (Actor.cpp:8476–8479, 5333–5340)", () => {
	const a = mkActor();
	assert.equal(a.shouldStopAttack(), false);
	a.InternalFlags |= IF.STOPATTACK;
	assert.equal(a.shouldStopAttack(), true);
	let ini = false;
	const b = mkActor({}, { hasFeature: (f) => f === GFFlags.RESDATA_INI && ini });
	b.calculateSpeedFromINI = () => "ini";
	b.calculateSpeedFromRate = () => "rate";
	assert.equal(b.calculateSpeed(false), "rate");
	ini = true;
	assert.equal(b.calculateSpeed(false), "ini");
});

test("ReactToDeath: death.2da 0/1 verbals, Explode sound lists, IWD fallback (Actor.cpp:3623–3659)", async () => {
	const { Table } = await import("../src/core/Table.js");
	const table = new Table(
		"2DA V1.0\n0\n IMOEN2 JAHEIRA\nMINSC 0 1\nNALIA NOR103 NOR104,,NOR105\n",
		"death",
	);
	const verbals = [];
	const sounds = [];
	const rolls = [];
	const mk = (name, loadTable) => {
		const a = mkActor(
			{},
			{
				gameData: { loadTable, getVBData: (k) => (k === "SPECIAL_COUNT" ? 3 : 0) },
				roll: (n, size, add) => {
					rolls.push([n, size, add]);
					return size - 1; // pick the last entry
				},
				playSound: (ref) => {
					sounds.push(ref);
					return { getLengthMs: () => 1200 };
				},
			},
		);
		a.getScriptName = () => name;
		a.verbalConstant = (start, count, flags) => verbals.push([start, count, flags]);
		return a;
	};
	const minsc = mk("MINSC", () => table);
	assert.equal(minsc.reactToDeath("IMOEN2"), 0);
	assert.equal(minsc.reactToDeath("JAHEIRA"), 0);
	assert.equal(verbals.length, 2);
	assert.notEqual(verbals[0][0], verbals[1][0], "0 → React, 1 → ReactSpecific");
	assert.deepEqual(
		verbals.map(([, count, flags]) => [count, flags]),
		[
			[1, 256],
			[1, 256],
		],
	);
	// "NOR104,,NOR105": Explode keeps the empty middle field → 3 entries (String.h:121–157)
	const nalia = mk("NALIA", () => table);
	assert.equal(nalia.reactToDeath("JAHEIRA"), 1200);
	assert.deepEqual(rolls.pop(), [1, 3, -1]);
	assert.deepEqual(sounds, ["NOR105"]);
	// no death.2da (IWDs): React over SPECIAL_COUNT, queued
	verbals.length = 0;
	assert.equal(mk("X", () => null).reactToDeath("Y"), 0);
	assert.equal(verbals[0][1], 3);
	assert.equal(verbals[0][2], 256, "DS_QUEUE (GameScript.h:38)");
});

test("Untargetable releases the spell reference on both paths (Actor.cpp:11242–11253)", () => {
	const freed = [];
	const spells = { SEEINV: { Flags: 0x1000000 }, PLAIN: { Flags: 0 } };
	const a = mkActor(
		{},
		{
			gameData: {
				getSpell: (ref) => spells[ref] ?? null,
				freeSpell: (_s, ref, free) => freed.push([ref, free]),
			},
		},
	);
	a.isInvisibleTo = (_src, flags) => flags === 7;
	assert.equal(a.untargetable("SEEINV", null), false, "SF_TARGETS_INVISIBLE ignores invisibility");
	assert.equal(a.untargetable("PLAIN", null), true);
	assert.equal(a.untargetable("", null), true, "no spell: plain IsInvisibleTo(source, 7)");
	assert.deepEqual(freed, [
		["SEEINV", false],
		["PLAIN", false],
	]);
});

test("InvalidSpellTarget: dead/sanctuary, already affected, cannot cast, out of range (Actor.cpp:11256–11278)", () => {
	const a = mkActor();
	assert.equal(a.invalidSpellTarget(), false);
	a.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	assert.equal(a.invalidSpellTarget(), true);
	a.Modified[IE.IE_STATE_ID] = 0;
	a.hasSpellState = () => true;
	assert.equal(a.invalidSpellTarget(), true, "SS_SANCTUARY");

	const b = mkActor();
	let affected = false;
	b.fxqueue = { hasSource: () => affected };
	let castable = true;
	const caster = { canCast: () => castable, Pos: new Point(0, 0) };
	assert.equal(b.invalidSpellTarget(1101, caster, 0), false, "range 0 skips the distance check");
	affected = true;
	assert.equal(b.invalidSpellTarget(1101, caster, 0), true, "already affected by the spell");
	affected = false;
	castable = false;
	assert.equal(b.invalidSpellTarget(1101, caster, 0), true, "caster cannot cast it");
});

test("VerbalConstant toggles CONSOLE|SPEECH|CIRCLE and resolves soundset lines (Actor.cpp:3577–3611)", async () => {
	const { DSF } = await import("../src/core/GameScript/ScriptFlags.js");
	const shown = [];
	const a = mkActor(
		{},
		{
			displayStringCore: (_s, ref, flags) => shown.push(["str", ref, flags]),
			displayStringCoreVC: (_s, vc, flags) => shown.push(["vc", vc, flags]),
			gameData: { exists: () => true },
		},
	);
	a.getVerbalConstant = () => 1234;
	assert.equal(a.verbalConstant(5, 1, DSF.QUEUE), true);
	// DS_QUEUE kept; CONSOLE|SPEECH|CIRCLE toggled on — never WAIT/HEAD (the old 1|2|4)
	assert.deepEqual(shown.pop(), ["str", 1234, DSF.QUEUE | DSF.CONSOLE | DSF.SPEECH | DSF.CIRCLE]);
	// a passed DS_CIRCLE is toggled back off
	a.verbalConstant(5, 1, DSF.CIRCLE);
	assert.equal(shown.pop()[2], DSF.CONSOLE | DSF.SPEECH);
	// soundset characters add DS_CONST | DS_RESOLVED — not NONAME|SILENT (the old 16|32)
	a.PCStats = { SoundSet: "MYVOICE" };
	a.getVerbalConstantSound = (ref) => {
		ref.ref = "SND";
	};
	a.getSoundFolder = () => "MYVOICE/SND";
	a.verbalConstant(5, 1, 0);
	const [kind, , flags] = shown.pop();
	assert.equal(kind, "vc");
	assert.equal(flags, DSF.CONSOLE | DSF.SPEECH | DSF.CIRCLE | DSF.CONST | DSF.RESOLVED);
	assert.equal(flags & (DSF.WAIT | DSF.NONAME | DSF.SILENT), 0);
});

test("pcf_hitpoint: the hurt cry when HP crosses below a third of max (Actor.cpp:1145–1175)", async () => {
	const { pcf_hitpoint } = await import("../src/core/Scriptable/Actor.js");
	const { DSF } = await import("../src/core/GameScript/ScriptFlags.js");
	const a = mkActor({ [IE.IE_MAXHITPOINTS]: 30 }, { gameData: { getVBData: () => 2 } });
	const cries = [];
	a.verbalConstant = (vc, count, flags) => cries.push([vc, count, flags]);
	a.Timers.checkHP = 0; // 2 suppresses the handler (:1147)
	pcf_hitpoint(a, 20, 12); // 60 > 30 and 36 > 30: still above a third
	assert.equal(cries.length, 0);
	pcf_hitpoint(a, 12, 9); // 36 > 30 and 27 < 30: crossed
	assert.equal(cries.length, 1);
	assert.deepEqual(cries[0].slice(1), [2, DSF.QUEUE]);
	pcf_hitpoint(a, 9, 5); // already below: no repeat
	assert.equal(cries.length, 1);
	assert.equal(a.BaseStats[IE.IE_HITPOINTS], 5);
});

test("CheckOnDeath: PST APP_* death counters and disintegration use the upstream bits (Actor.cpp:5788–5922, Actor.h:199–212)", async () => {
	const { IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const vars = [];
	const kaputz = { tag: "kaputz" };
	const locals = { tag: "locals" };
	const game = { kaputz, locals, gameTime: 0, protagonistMode: 1, getPC: () => null };
	const a = mkActor({}, { game, hasFeature: (f) => f === GFFlags.HAS_KAPUTZ });
	a.incrementDeathVariable = (v, fmt, name) => vars.push([v.tag, fmt, name]);
	a.updateOrCreateVariable = () => {};
	a.incrementOrCreateVariable = (v, key, n) => vars.push([v.tag, key, n]);
	a.getScriptName = () => "DEAD1";
	a.persistent = () => true;
	a.KillVar = "SKELETON";
	a.DeathCounters = [5, 0, 7, 0];
	a.InternalFlags |= IF.REALLYDIED;
	a.AppearanceFlags = 0x40 | 0x20 | 0x10 | 0x400 | 0x1000; // ADDKILL|DEATHTYPE|DEATHVAR|GOOD|LADY
	a.checkOnDeath();
	assert.deepEqual(
		vars.filter(([v]) => v === "kaputz"),
		[
			["kaputz", "KILL_{}", "SKELETON"],
			["kaputz", "{}_DEAD", "DEAD1"],
		],
		"APP_ADDKILL 0x40 + APP_DEATHTYPE 0x20; FACTION/TEAM (0x80/0x100) unset",
	);
	assert.deepEqual(
		vars.filter(([, key]) => key === "GOOD" || key === "LADY"),
		[
			["locals", "GOOD", 5],
			["locals", "LADY", 7],
		],
		"APP_GOOD 0x400 doubling through LAW/LADY/MURDER",
	);

	// disintegration destroys DESTRUCTIBLE (0x20) items only past Difficulty::Core
	// (`gameDifficulty > Difficulty::Core`, Core = 3 — Actor.cpp:5803, Actor.h:101–109),
	// not EQUIPPED (0x40)
	const destroyed = [];
	const b = mkActor({}, { game, gameDifficulty: 4 }); // Hard > Core
	b.svc = () => ({ gameDifficulty: 4 });
	b.inventory.destroyItem = (ref, flags) => destroyed.push(flags);
	b.dropItem = () => {};
	b.LastDamageType = 0x10000; // DAMAGE_DISINTEGRATE (internal gemrb marker)
	b.InternalFlags |= IF.JUSTDIED;
	b.checkOnDeath();
	assert.deepEqual(destroyed, [IE_INV_ITEM.DESTRUCTIBLE]);
	assert.equal(IE_INV_ITEM.DESTRUCTIBLE, 0x20);
	// at Core (3, the default — Actor.cpp:103) nothing is destroyed
	const destroyedCore = [];
	const c = mkActor({}, { game, gameDifficulty: 3 });
	c.svc = () => ({ gameDifficulty: 3 });
	c.inventory.destroyItem = (ref, flags) => destroyedCore.push(flags);
	c.dropItem = () => {};
	c.LastDamageType = 0x10000;
	c.InternalFlags |= IF.JUSTDIED;
	c.checkOnDeath();
	assert.deepEqual(destroyedCore, [], "Core difficulty (3) keeps DESTRUCTIBLE items");
});

test("Turn: no turn level, or a non-evil cleric against a paladin, does nothing (Actor.cpp:5387–5419)", () => {
	const calls = [];
	const paladin = mkActor(
		{ [IE.IE_GENERAL]: 1 },
		{
			gameData: { getMiscRule: () => 0, exists: () => true },
			applySpell: () => calls.push("spell"),
		},
	);
	paladin.panic = () => calls.push("panic");
	paladin.die = () => calls.push("die");
	paladin.addTrigger = () => calls.push("trigger");
	paladin.getPaladinLevel = () => 2;
	const cleric = { Type: 0, getGlobalID: () => 9, Pos: new Point(0, 0) };
	paladin.turn(cleric, 0);
	paladin.turn(cleric, 50);
	assert.deepEqual(calls, [], "only evil clerics turn paladins (:5413–5414)");
});

test("CreateDerivedStatsBG: only KIT_SWASHBUCKLER (0x400C) loses the backstab multiplier (Actor.cpp:10498–10503)", () => {
	const mult = (kit) => {
		// a PC class (thief 4) below classcount, so the BG derivation runs (:10475)
		const a = mkActor(
			{ [IE.IE_KIT]: kit, [IE.IE_CLASS]: 4 },
			{ gameData: { loadTable: () => null }, classcount: 21 },
		);
		a.getThiefLevel = () => 9;
		a.getClassLevel = () => 0;
		a.createDerivedStatsBG();
		return a.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER];
	};
	assert.equal(mult(0x400c), 1, "swashbucklers can't backstab");
	// the old fallback 0x4009 must keep the (9 + 7) / 4 = 4 thief multiplier
	assert.equal(mult(0x4009), 4);
	assert.equal(mult(0), 4);
});

test("RefreshPCStats sets PI_DRUNK at 50+ intoxication and clears it below (Actor.cpp:3031–3174)", async () => {
	const { PI } = await import("../src/includes/opcode_params.js");
	const a = mkActor(
		{},
		{ game: { gameTime: 0, svc: () => ({ hasFeature: () => false }), services: {} } },
	);
	a.PCStats = { QuickWeaponSlots: [], QuickSpells: [], QuickItemSlots: [] };
	const icons = [];
	a.addPortraitIcon = (i) => icons.push(["add", i]);
	a.disablePortraitIcon = (i) => icons.push(["off", i]);
	a.BaseStats[IE.IE_INTOXICATION] = 60;
	a.refreshPCStats();
	a.BaseStats[IE.IE_INTOXICATION] = 10;
	a.refreshPCStats();
	// the old code passed an unset service (undefined) here, so the icon never cleared
	const drunk = icons.filter(([, i]) => i === PI.DRUNK || i === undefined);
	assert.deepEqual(drunk.slice(0, 2), [
		["add", PI.DRUNK],
		["off", PI.DRUNK],
	]);
});
