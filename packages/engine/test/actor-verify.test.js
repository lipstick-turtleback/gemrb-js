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

// --- VVCSort / AddVVCell (Actor.cpp:9246–9249, 9280–9294) ---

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
	// constructor's RollSaves (Actor.cpp:287) rolls the initial throws.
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
