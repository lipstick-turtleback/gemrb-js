// CharAnimations::SetHelmetRef / SetWeaponRef / SetOffhandRef (CharAnimations.cpp:407–437) and a
// full-laws pass over AddLR2Suffix (:1966–2013). The three setters had no test naming them at all
// (r1859, §7.2 item 4); AddLR2Suffix had a single ready-orient arm, so its five cycle blocks and its
// g1e gate were unproven.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CharAnimations, PaletteType, Stance } from "../src/core/CharAnimations.js";

// ── the three ref setters ───────────────────────────────────────────────────

/**
 * A host with a full palette pair, so a setter's single-slot reset is visible against its neighbours.
 * `dropAnims` counts its calls: upstream drops EVERY animation on each ref change.
 */
const refCtx = () => {
	const ctx = {
		drops: 0,
		dropAnims() {
			this.drops++;
		},
		PartPalettes: new Array(PaletteType.MAX).fill("pal"),
		ModPartPalettes: new Array(PaletteType.MAX).fill("mod"),
	};
	ctx.PartPalettes[PaletteType.WEAPON] = "weapon";
	ctx.PartPalettes[PaletteType.OFFHAND] = "offhand";
	ctx.PartPalettes[PaletteType.HELMET] = "helmet";
	return ctx;
};

test("SetHelmetRef: stores the ref, drops the anims, clears ONLY the helmet palettes (:407–417)", () => {
	const ctx = refCtx();
	CharAnimations.prototype.setHelmetRef.call(ctx, "H1");
	assert.equal(ctx.HelmetRef, "H1");
	assert.equal(ctx.drops, 1, "DropAnims on every ref change");
	assert.equal(ctx.PartPalettes[PaletteType.HELMET], null);
	assert.equal(ctx.ModPartPalettes[PaletteType.HELMET], null);
	assert.equal(ctx.PartPalettes[PaletteType.WEAPON], "weapon", "weapon palette untouched");
	assert.equal(ctx.ModPartPalettes[PaletteType.OFFHAND], "mod", "mod palette untouched");
});

test("SetWeaponRef: clears only the weapon slots (:419–427)", () => {
	const ctx = refCtx();
	CharAnimations.prototype.setWeaponRef.call(ctx, "W1");
	assert.equal(ctx.WeaponRef, "W1");
	assert.equal(ctx.drops, 1);
	assert.equal(ctx.PartPalettes[PaletteType.WEAPON], null);
	assert.equal(ctx.ModPartPalettes[PaletteType.WEAPON], null);
	assert.equal(ctx.PartPalettes[PaletteType.OFFHAND], "offhand");
});

test("SetOffhandRef: clears only the offhand slots (:429–437)", () => {
	const ctx = refCtx();
	CharAnimations.prototype.setOffhandRef.call(ctx, "O1");
	assert.equal(ctx.OffhandRef, "O1");
	assert.equal(ctx.drops, 1);
	assert.equal(ctx.PartPalettes[PaletteType.OFFHAND], null);
	assert.equal(ctx.ModPartPalettes[PaletteType.OFFHAND], null);
	assert.equal(ctx.PartPalettes[PaletteType.HELMET], "helmet");
});

test("the ref setters build the palette arrays when the instance has none yet", () => {
	// Upstream's PartPalettes is a fixed array member; the port's may still be unset on a bare
	// object, and `??=` is the port-side guard (a JS necessity, not a behavior change).
	for (const [name, slot] of [
		["setHelmetRef", PaletteType.HELMET],
		["setWeaponRef", PaletteType.WEAPON],
		["setOffhandRef", PaletteType.OFFHAND],
	]) {
		const ctx = { dropAnims() {} };
		CharAnimations.prototype[name].call(ctx, "R");
		assert.equal(ctx.PartPalettes.length, PaletteType.MAX, name);
		assert.equal(ctx.ModPartPalettes.length, PaletteType.MAX, name);
		assert.equal(ctx.PartPalettes[slot], null, name);
		assert.equal(ctx.PartPalettes[PaletteType.MAIN], null, `${name}: the rest start empty`);
	}
});

// ── AddLR2Suffix, every block (:1966–2013) ───────────────────────────────────

const lr2 = (stance, orient, cycle = 0) =>
	CharAnimations.prototype.addLR2Suffix.call({}, "CLAB1", stance, cycle, orient);

test("AddLR2Suffix: the ready/cast/hide/walk/awake block is 0 + orient/2", () => {
	for (const stance of [
		Stance.READY,
		Stance.CAST,
		Stance.CONJURE,
		Stance.HIDE,
		Stance.WALK,
		Stance.AWAKE,
	]) {
		assert.equal(lr2(stance, 6).cycle, 3, `stance ${stance} (:1977)`);
	}
});

test("AddLR2Suffix: attack/shoot/head-turn are 8 + orient/2", () => {
	for (const stance of [
		Stance.SHOOT,
		Stance.ATTACK,
		Stance.ATTACK_SLASH,
		Stance.ATTACK_BACKSLASH,
		Stance.ATTACK_JAB,
		Stance.HEAD_TURN,
	]) {
		assert.equal(lr2(stance, 6).cycle, 11, `stance ${stance} (:1987)`);
	}
});

test("AddLR2Suffix: die/get_up/emerge/pst_start 24+, damage 16+, sleep/twitch 32+", () => {
	for (const stance of [Stance.DIE, Stance.GET_UP, Stance.EMERGE, Stance.PST_START]) {
		assert.equal(lr2(stance, 4).cycle, 26, `stance ${stance} (:1995)`);
	}
	assert.equal(lr2(Stance.DAMAGE, 4).cycle, 18, "damage has its own block (:2001)");
	for (const stance of [Stance.SLEEP, Stance.TWITCH]) {
		assert.equal(lr2(stance, 4).cycle, 34, `stance ${stance} (:2005)`);
	}
});

test("AddLR2Suffix: the g1e gate reads the HALVED orient (orient >= 8, not 4)", () => {
	assert.equal(lr2(Stance.WALK, 6).dest, "CLAB1g1", "6/2 = 3 → g1");
	assert.equal(lr2(Stance.WALK, 8).dest, "CLAB1g1e", "8/2 = 4 → the east sprite");
	assert.equal(lr2(Stance.WALK, 12).dest, "CLAB1g1e");
	assert.equal(lr2(Stance.WALK, 0).cycle, 0, "the incoming cycle is replaced by orient/2");
});

test("AddLR2Suffix: an unhandled stance hits upstream's error() (:2008)", () => {
	assert.throws(() => lr2(99, 0), /CharAnimations: LR2 Animation: unhandled stance: CLAB1 99/);
});
