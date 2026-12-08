// Simplest-leaf Actor methods (round 649): HasPlayerClass / IsMultiClassed /
// IsDualClassed / GetAnyActiveCasterLevel / IsInCombat / HasVisibleHP.
// Port of core/Scriptable/Actor.cpp:11742,10649,10655,5303,679,11553.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, IE, OpcodeParams } from "../src/index.js";

// class-info table: class 2 = fighter (player, single), 7 = fighter/mage (multi),
// 100 = non-player (monster).
const classInfo = {
	2: { playerClass: true, multiclass: 0 },
	7: { playerClass: true, multiclass: 0b11 },
	100: { playerClass: false, multiclass: 0 },
};
const mk = (_cls, services = {}) =>
	new Actor({
		gameData: { getClassLevelInfo: (c) => classInfo[c] },
		getClericLevel: () => 0,
		getMageLevel: () => 0,
		...services,
	});

test("HasPlayerClass (Actor.cpp:11742) / IsMultiClassed (Actor.cpp:10649)", () => {
	const fighter = mk(2);
	fighter.BaseStats[IE.IE_CLASS] = 2;
	assert.equal(fighter.hasPlayerClass(), true);
	assert.equal(fighter.isMultiClassed(), false);
	const multi = mk(7);
	multi.BaseStats[IE.IE_CLASS] = 7;
	assert.equal(multi.hasPlayerClass(), true);
	assert.equal(multi.isMultiClassed(), true);
	const monster = mk(100);
	monster.BaseStats[IE.IE_CLASS] = 100;
	assert.equal(monster.hasPlayerClass(), false);
	assert.equal(monster.isMultiClassed(), false);
});

test("IsDualClassed exactly-one MC_WAS bit (Actor.cpp:10655)", () => {
	const a = mk(2);
	a.BaseStats[IE.IE_CLASS] = 2;
	a.Modified = [...a.BaseStats];
	// no MC_WAS bits → not dual
	a.Modified[IE.IE_MC_FLAGS] = 0;
	assert.equal(a.isDualClassed(), false);
	// one MC_WAS bit (MC_WAS_FIGHTER = 0x0100 within MC_WAS_ANY) → dual
	a.Modified[IE.IE_MC_FLAGS] = 0x0100;
	assert.equal(a.isDualClassed(), true);
	// two MC_WAS bits → not dual (multiclass garbage guard)
	a.Modified[IE.IE_MC_FLAGS] = 0x0100 | 0x0080;
	assert.equal(a.isDualClassed(), false);
	// non-player class → never dual
	const m = mk(100);
	m.BaseStats[IE.IE_CLASS] = 100;
	m.Modified = [...m.BaseStats];
	m.Modified[IE.IE_MC_FLAGS] = 0x0100;
	assert.equal(m.isDualClassed(), false);
});

test("GetAnyActiveCasterLevel priest+wizard strict (Actor.cpp:5303)", () => {
	const a = mk(2, { getClericLevel: () => 5, getMageLevel: () => 3 });
	a.BaseStats[IE.IE_CLASS] = 2;
	assert.equal(a.getAnyActiveCasterLevel(), 8);
	// non-player: strict=0 → falls back to average level when no class level
	const m = mk(100, { getClericLevel: () => 0, getMageLevel: () => 0 });
	m.BaseStats[IE.IE_CLASS] = 100;
	m.BaseStats[IE.IE_LEVEL] = 4;
	m.Modified = [...m.BaseStats];
	assert.equal(m.getAnyActiveCasterLevel(), 8, "0 strict → 2× average level 4");
});

test("IsInCombat (Actor.cpp:679)", () => {
	const a = mk(2);
	assert.equal(a.isInCombat(), false);
	a.objects.LastTarget = 5;
	assert.equal(a.isInCombat(), true, "attacking");
	a.objects.LastTarget = 0;
	a.objects.LastSpellTarget = 3;
	assert.equal(a.isInCombat(), true, "casting at someone");
	a.objects.LastSpellTarget = 0;
	a.setStat(IE.IE_STATE_ID, IE.STATE_PANIC);
	assert.equal(a.isInCombat(), true, "fleeing");
});

test("HasVisibleHP (Actor.cpp:11553)", () => {
	const a = mk(2);
	assert.equal(a.hasVisibleHP(), true);
	// MC_HIDE_HP hides (non-pst)
	a.setStat(IE.IE_MC_FLAGS, IE.MC_HIDE_HP);
	assert.equal(a.hasVisibleHP(), false);
	a.setStat(IE.IE_MC_FLAGS, 0);
	// SS_NOHPINFO spell state hides
	a.setSpellState(OpcodeParams.SS_NOHPINFO);
	assert.equal(a.hasVisibleHP(), false);
});

test("SetColor packs gradient bytes into IE_COLORS (Actor.cpp:8083–8118)", () => {
	const a = mk(2);
	a.Modified = new Array(256).fill(0);
	// shift 0..3 writes one byte of the indexed color, preserving the others
	a.setColor(0, 0x12); // index 0, byte 0
	assert.equal(a.Modified[IE.IE_COLORS] & 0xff, 0x12);
	a.setColor(16, 0x34); // index 0, byte 1 (shift 1)
	assert.equal((a.Modified[IE.IE_COLORS] >>> 8) & 0xff, 0x34);
	assert.equal(a.Modified[IE.IE_COLORS] & 0xff, 0x12, "byte 0 preserved");
	a.setColor(2 * 16 + 3, 0x56); // index 3, byte 2
	assert.equal((a.Modified[IE.IE_COLORS + 3] >>> 16) & 0xff, 0x56);
	// shift 15 (idx 240) floods all 7 color stats with the gradient in every byte
	a.setColor(240, 0xab);
	for (let i = 0; i < 7; i++) {
		assert.equal(a.Modified[IE.IE_COLORS + i] >>> 0, 0xabababab, `color ${i} flooded`);
	}
	// index > 6 is a no-op (would crash original IE)
	a.Modified[IE.IE_COLORS] = 0;
	a.setColor(7, 0xff);
	assert.equal(a.Modified[IE.IE_COLORS], 0);
	// shift > 3 (and not 15) is a no-op
	a.setColor(4 * 16, 0xff); // shift 4
	assert.equal(a.Modified[IE.IE_COLORS], 0);
	// locked palette blocks the write for this AI cycle
	a.anims = { paletteLocked: true }; // JS field rename (CharAnimations.h bool vs LockPalette method)
	a.setColor(0, 0x99);
	assert.equal(a.Modified[IE.IE_COLORS], 0);
});

test("ClearCurrentStanceAnims empties anim + shadow (Actor.cpp:10033–10037)", () => {
	const a = mk(2);
	a.currentStance = { anim: [{}], shadow: [{}] };
	a.clearCurrentStanceAnims();
	assert.deepEqual(a.currentStance.anim, []);
	assert.deepEqual(a.currentStance.shadow, []);
	// safe when currentStance is absent
	delete a.currentStance;
	a.clearCurrentStanceAnims();
	assert.deepEqual(a.currentStance.anim, []);
});
