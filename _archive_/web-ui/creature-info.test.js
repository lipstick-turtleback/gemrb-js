// Unit tests for the creature inspector snapshot (apps/web/creature-info.js).
// The snapshot is a pure projection, so synthetic actor/CRE objects suffice;
// CRE parsing fidelity is covered by packages/core/test/cre.test.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { aprDisplay, creatureSnapshot } from "./creature-info.js";

/** Minimal Cre-shaped object with the fields the inspector reads. */
function fakeCre(over = {}) {
	return {
		longStrRef: 42,
		gold: 120,
		xp: 500,
		xpValue: 150,
		reputation: -1,
		hp: 7,
		maxHp: 16,
		effectiveAc: 2,
		naturalAc: 10,
		thac0: 10,
		numAttacks: 1,
		saves: [10, 12, 13, 14, 15],
		class: 4,
		kit: 0,
		race: 24,
		sex: 0,
		alignment: 1,
		ea: 1,
		level: 1,
		level2: 0,
		level3: 0,
		state: 0x1000,
		strength: 16,
		strengthExtra: 90,
		intelligence: 8,
		wisdom: 10,
		dexterity: 15,
		constitution: 14,
		charisma: 11,
		morale: 12,
		moraleBreak: 4,
		moraleRecovery: 8,
		racialEnemy: 0,
		animId: 0x6300,
		colors: [0, 1, 2, 3, 4, 5, 6],
		items: [{ resRef: "SW1H01" }, { resRef: "BRT01" }],
		itemSlots: (() => {
			const s = new Array(40).fill(0xffff);
			s[9] = 0; // weaponA ← item 0
			s[3] = 1; // shield ← item 1
			s[38] = 0; // equipped item index
			return s;
		})(),
		knownSpells: [],
		memorizedSpells: [],
		scripts: ["", "STOE", "", "GENERAL", "DEFAULT"],
		...over,
	};
}

function fakeActor(cre, over = {}) {
	return {
		scriptName: "MOONHT01",
		creResRef: "MOONHT01",
		longNameStrRef: 42,
		animId: cre.animId,
		globalId: 7,
		hp: cre.hp,
		hpMax: cre.maxHp,
		weapon: { resRef: "SW1H01" },
		pos: { x: 100, y: 200 },
		facing: 12,
		actionQueue: [{}, {}, {}],
		fxqueue: { effects: [1] },
		cre,
		...over,
	};
}

const IDS = new Map([
	["class", { symbolOf: (v) => (v === 4 ? "CLASS_THIEF" : undefined) }],
	["race", { symbolOf: (v) => (v === 24 ? "RACE_HALFLING" : undefined) }],
	["sex", { symbolOf: (v) => (v === 0 ? "SEX_MALE" : undefined) }],
	["alignment", { symbolOf: () => undefined }],
	["ea", { symbolOf: (v) => (v === 1 ? "EA_GOOD" : undefined) }],
]);

const rowsOf = (snap, heading) =>
	Object.fromEntries(snap.sections.find((s) => s.heading === heading).rows);

test("aprDisplay follows the CREImporter ×2/fold law (CREImporter.cpp:1303–1305)", () => {
	assert.equal(aprDisplay(0), "0/2");
	assert.equal(aprDisplay(1), "2/2");
	assert.equal(aprDisplay(3), "6/2");
	assert.equal(aprDisplay(5), "10/2"); // 5×2 = 10, not folded
	assert.equal(aprDisplay(6), "1/2"); // 6×2 = 12 → 12−11
	assert.equal(aprDisplay(10), "9/2"); // 20 → 9 (2.5/2, the IESDP "1" edge)
});

test("creatureSnapshot projects CRE fields with IDS names where available", () => {
	const actor = fakeActor(fakeCre());
	const snap = creatureSnapshot(actor, {
		tlk: (id) => (id === 42 ? "Moonheigh" : null),
		ids: IDS,
	});
	assert.equal(snap.title, "Moonheigh");
	assert.match(snap.subtitle, /MOONHT01 · cre:MOONHT01 · anim 0x6300/);

	const vit = rowsOf(snap, "vitals");
	assert.equal(vit.HP, "7/16");
	assert.equal(vit.gold, "120");

	const combat = rowsOf(snap, "combat");
	assert.equal(combat.AC, "2 effective / 10 natural");
	assert.equal(combat.APR, "2/2 (stored 1)");
	assert.equal(combat.weapon, "SW1H01");
	assert.equal(combat.saves, "death 10 / wand 12 / poly 13 / breath 14 / spell 15");

	const char = rowsOf(snap, "character");
	assert.equal(char.class, "4 CLASS_THIEF");
	assert.equal(char.race, "24 RACE_HALFLING");
	assert.equal(char.sex, "0 SEX_MALE");
	assert.equal(char.alignment, "1"); // no symbol → raw number
	assert.equal(char.ea, "1 EA_GOOD");
	assert.equal(char.levels, "1/0/0");
	assert.equal(char.state, "0x1000 (STATE.IDS bitmask)");

	const abil = rowsOf(snap, "abilities");
	assert.equal(abil["STR/INT/WIS"], "16/90 / 8 / 10");
	assert.equal(abil["DEX/CON/CHA"], "15 / 14 / 11");

	const inv = rowsOf(snap, "inventory (2)");
	assert.equal(inv["#0"], "SW1H01 @weaponA ★"); // equipped index 38 → item 0
	assert.equal(inv["#1"], "BRT01 @shield");
});

test("creatureSnapshot falls back gracefully without CRE, tlk or IDS", () => {
	const noCre = creatureSnapshot({ globalId: 3, pos: { x: 5, y: 6 }, facing: 4, hp: 2, hpMax: 2 });
	assert.match(noCre.sections[0].heading, /no CRE parsed/);
	assert.equal(noCre.title, "(nameless)");

	const actor = fakeActor(fakeCre());
	const bare = creatureSnapshot(actor);
	assert.equal(bare.title, "MOONHT01"); // ARE instance name without tlk
	assert.equal(rowsOf(bare, "character").class, "4"); // raw number without ids
	assert.equal(rowsOf(bare, "live").effects, "1");
	assert.equal(rowsOf(bare, "live")["action queue"], "3");
});

test("live section reports GONE when the actor left the map", () => {
	const snap = creatureSnapshot(fakeActor(fakeCre()), { alive: false });
	assert.equal(rowsOf(snap, "live").alive, "GONE (left the map)");
});
