// SPDX-License-Identifier: GPL-2.0-or-later

import { CRE_ITEM_SLOTS, Cre, decodeCreEffect, encodeCreEffectV2, serializeCre } from "@grb/core";
import { ANI, IF_REALLYDIED } from "./constants.js";
import { delayType, FX_DURATION, isEquippedTiming } from "./effects.js";
import { ensureFxqueue } from "./spells.js";
import { STAT, STATE } from "./stats.js";

export const ACTR_SLOTS = ["override", "general", "class", "race", "default", "specifics"];
const CRE_SCRIPT_SLOTS = [0, 2, 3, 1, 4];
const CRE_CLASSES = { mage: 1, fighter: 2, thief: 4 };
const EMPTY = 0xffff;
const LOCAL_VARIABLE = 187; // CREImporter.cpp:2539–2579, FAKE_VARIABLE_OPCODE
const SAVE_STATS = [
	STAT.SAVEVSDEATH,
	STAT.SAVEVSWANDS,
	STAT.SAVEVSPOLY,
	STAT.SAVEVSBREATH,
	STAT.SAVEVSSPELL,
];
const RESIST_STATS = [
	STAT.RESISTFIRE,
	STAT.RESISTCOLD,
	STAT.RESISTELECTRICITY,
	STAT.RESISTACID,
	STAT.RESISTMAGIC,
	STAT.RESISTMAGICFIRE,
	STAT.RESISTMAGICCOLD,
	STAT.RESISTSLASHING,
	STAT.RESISTCRUSHING,
	STAT.RESISTPIERCING,
	STAT.RESISTMISSILE,
];
const AC_STATS = [STAT.ACCRUSHINGMOD, STAT.ACMISSILEMOD, STAT.ACPIERCINGMOD, STAT.ACSLASHINGMOD];
const ABILITIES = {
	strength: STAT.STR,
	strengthExtra: STAT.STREXTRA,
	dexterity: STAT.DEX,
	constitution: STAT.CON,
	intelligence: STAT.INT,
	wisdom: STAT.WIS,
	charisma: STAT.CHR,
};

// QuerySlot(i + 1) skips the fist row (Interface.cpp:2740–2744,
// CREImporter.cpp:1129/1896). BG2's row order differs from its SAVEORDER
// column, which orders item records and does not index the slot table.
export function classicInventorySlots(table) {
	const rows = table && Array.from(table.rows.keys(), Number).slice(1);
	return rows?.length === CRE_ITEM_SLOTS
		? rows
		: [
				6, 1, 9, 5, 7, 8, 0, 2, 3, 35, 36, 37, 38, 11, 12, 13, 14, 4, 15, 16, 17, 18, 19, 20, 21,
				22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,
			];
}

export function isBackpackSlot(slot) {
	return slot >= 18 && slot <= 33;
}

function writeInventory(cre, actor, slots) {
	if (!actor.inv) return;
	const items = actor.inv.items;
	const indices = new Array(CRE_ITEM_SLOTS).fill(EMPTY);
	const unplaced = [];
	for (const [i, item] of items.entries()) {
		const index =
			item.location >= 0
				? slots.indexOf(item.location)
				: item.location === -1
					? -1
					: (actor.creItemSlots?.get(item) ?? -1);
		if (index >= 0 && indices[index] === EMPTY) indices[index] = i;
		else unplaced.push(i);
	}
	// The sim's backpack is unbounded. Reject native slot overflow
	// instead of dropping possessions (Inventory.cpp:1615–1633).
	for (const i of slots.keys()) {
		if (isBackpackSlot(slots[i]) && indices[i] === EMPTY && unplaced.length)
			indices[i] = unplaced.shift();
	}
	if (unplaced.length) {
		throw new Error(`${actor.scriptName} has more loose items than the BG2 backpack can hold`);
	}
	const weapon = indices.findIndex(
		(index, i) =>
			index !== EMPTY &&
			slots[i] >= 35 &&
			slots[i] <= 38 &&
			items[index].resref.toUpperCase() === actor.weapon?.resRef?.toUpperCase(),
	);
	cre.itemSlots = [
		...indices,
		weapon === -1 ? EMPTY : slots[weapon] - 35,
		cre.itemSlots[CRE_ITEM_SLOTS + 1],
	];
	cre.items = items.map((item) => ({
		resRef: item.resref,
		expiredDays: item.expired ?? 0,
		charge1: item.usages[0],
		charge2: item.usages[1],
		charge3: item.usages[2],
		flags: item.flags,
	}));
}

/** CREImporter.cpp:2625–2780. Overlay live fields on the imported CRE. */
export function captureActorCre(actor, slots, game) {
	const original = actor.cre;
	const cre = Object.assign(new Cre(), original);
	const base = (stat, fallback) => actor.stats?.getBase(stat) ?? fallback;
	cre.hp = actor.hp ?? cre.hp;
	cre.maxHp = actor.hpMax ?? cre.maxHp;
	cre.ea = actor.allegiance ?? cre.ea;
	cre.animId = actor.animId ?? cre.animId;
	cre.colors = actor.colors ?? cre.colors;
	cre.thac0 = actor.thac0 ?? cre.thac0;
	cre.effectiveAc = base(STAT.AC, actor.ac ?? cre.effectiveAc);
	if (!original) cre.naturalAc = cre.effectiveAc;
	cre.flags = base(STAT.MC_FLAGS, actor.mcFlags ?? cre.flags);
	cre.state =
		base(STAT.STATE_ID, 0) |
		(actor.savedCreEffects ? 0 : cre.state) |
		(actor.dead ? STATE.DEAD : 0);
	cre.gold = actor.isPC && actor === game.party[0] ? 0 : (actor.inv?.gold ?? cre.gold);
	cre.level = actor.level ?? base(STAT.LEVEL, cre.level);
	cre.xp = actor.xp ?? base(STAT.XP, cre.xp);
	cre.sex = actor.sex ?? cre.sex;
	cre.class = actor.classId ?? CRE_CLASSES[actor.className] ?? cre.class;
	cre.dialogResRef = actor.dialogResRef ?? cre.dialogResRef;
	if (!original || cre.scriptName !== actor.scriptName) {
		cre.scriptNameRaw = new Uint8Array(32);
		cre.scriptNameRaw.set(new TextEncoder().encode(actor.scriptName).subarray(0, 32));
	}
	if (actor.name) cre.shortStrRef = cre.longStrRef = 0xffffffff;
	for (const [name, stat] of Object.entries(ABILITIES))
		cre[name] = actor[name] ?? base(stat, cre[name]);
	cre.saves = SAVE_STATS.map((stat, i) => base(stat, cre.saves[i]));
	cre.resistances = RESIST_STATS.map((stat, i) => base(stat, cre.resistances[i]));
	cre.acMods = AC_STATS.map((stat, i) => base(stat, cre.acMods[i]));
	cre.skills = [...cre.skills];
	cre.skills[9] = actor.thieving?.luck ?? base(STAT.LUCK, cre.skills[9]);
	if (actor.thieving) {
		cre.skills[3] = actor.thieving.lockpicking;
		cre.skills[5] = actor.thieving.traps;
		cre.skills[6] = actor.thieving.pickpocket;
	}
	const apr = actor.numAttacks ?? 0;
	if (!original) cre.numAttacks = apr % 2 ? (apr + 11) / 2 : apr / 2;
	if (actor.spells && !original) {
		cre.knownSpells = actor.spells.map((resRef) => ({ resRef, level: 0, type: 2 }));
	}
	cre.scripts = CRE_SCRIPT_SLOTS.map((slot) => actor.scripts[slot]?.resRef ?? "");
	writeInventory(cre, actor, slots);
	writeEffects(cre, actor, game.gameTime);
	return serializeCre(cre);
}

function writeEffects(cre, actor, gameTime) {
	// Effect.cpp:150–175. Item features are reapplied from equipped ITMs
	// and expired/unsaved effects don't travel with the CRE.
	const live = (actor.fxqueue?.effects ?? []).filter(
		(fx) =>
			!isEquippedTiming(fx.timingMode) &&
			(fx.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED &&
			!(fx.timingMode === FX_DURATION.ABSOLUTE && fx.duration <= gameTime + 1),
	);
	if (!actor.savedCreEffects && !live.length && !actor.scriptVariables?.size) return;
	const effects = actor.savedCreEffects
		? []
		: cre.effects
				.map(({ bytes }) => decodeCreEffect(bytes))
				.filter((fx) => fx.opcode !== LOCAL_VARIABLE);
	for (const fx of live) {
		effects.push({
			...fx,
			probabilityMax: fx.probabilityRangeMax,
			probabilityMin: fx.probabilityRangeMin,
			saveForHalf: fx.isSaveForHalfDamage,
			posX: fx.position?.x,
			posY: fx.position?.y,
			// SecondaryDelay has no EFF field. Parameter6 carries it for
			// the sim's delayed modes, which do not use that parameter.
			parameter6: delayType(fx.timingMode) === "delayed" ? fx.secondaryDelay : fx.parameter6,
		});
	}
	for (const [variableName, parameter1] of actor.scriptVariables ?? []) {
		effects.push({
			opcode: LOCAL_VARIABLE,
			variableName,
			parameter1,
			timingMode: 1,
			isVariable: 1,
		});
	}
	cre.totSceff = 1;
	cre.effects = effects.map(encodeCreEffectV2);
}

/** Rehydrate the saved state read by CREImporter.cpp:1383–1397. */
export function restoreActorCreState(actor, cre) {
	actor.savedCreEffects = true;
	if (cre.state & STATE.DEAD) {
		actor.internalFlags |= IF_REALLYDIED;
		actor.stance = ANI.DIE;
	}
	for (const { bytes } of cre.effects) {
		const fx = decodeCreEffect(bytes);
		if (fx.opcode === LOCAL_VARIABLE) {
			actor.scriptVariables ??= new Map();
			actor.scriptVariables.set(fx.variableName.toUpperCase(), fx.parameter1);
			continue;
		}
		ensureFxqueue(actor).addEffect({
			...fx,
			parameter1: fx.parameter1 | 0,
			secondaryDelay: delayType(fx.timingMode) === "delayed" ? fx.parameter6 : undefined,
			position: fx.version === 2 ? { x: fx.posX | 0, y: fx.posY | 0 } : undefined,
			probabilityRangeMax: fx.probabilityMax,
			probabilityRangeMin: fx.probabilityMin,
			isSaveForHalfDamage: fx.saveForHalf,
			caster: null, // live GlobalIDs are reassigned on load
		});
	}
	// EffectQueue.cpp:431-444: re-run first apply for REINIT_ON_LOAD opcodes so
	// decoded state the CRE record doesn't carry (op120 Parameter3/4) is rebuilt.
	actor.fxqueue?.reinitOnLoad(actor);
}

/** Fields the current character sheet and skill reads project on PCs. */
export function restorePartySheet(actor, cre) {
	actor.className = Object.keys(CRE_CLASSES).find((name) => CRE_CLASSES[name] === cre.class);
	actor.level = cre.level;
	actor.xp = cre.xp;
	actor.sex = cre.sex;
	actor.spells = cre.knownSpells.map((spell) => spell.resRef);
	for (const name of Object.keys(ABILITIES)) actor[name] = cre[name];
	actor.thieving = {
		lockpicking: cre.skills[3],
		pickpocket: cre.skills[6],
		traps: cre.skills[5],
		luck: cre.skills[9],
	};
}
