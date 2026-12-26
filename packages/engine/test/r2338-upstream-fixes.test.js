// SPDX-License-Identifier: GPL-2.0-or-later
// Fixes taken over from GemRB's master after 0.9.5 (audit-upstream-commits-2026-12-25.md), where no older
// test covers them: RESTDEAD-1, FADETIME-1, LIVING-1, MYSELF-1, GEARCOLOR-1, SHIELDRING-1.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { CharAnimations, PaletteType } from "../src/core/CharAnimations.js";
import { Game, RestChecks } from "../src/core/Game.js";
import { SpecialSpell } from "../src/core/GameData.js";
import { objectLinks } from "../src/core/GameScript/ScriptLinks.js";
import { GlobalTimer } from "../src/core/GlobalTimer.js";
import { CREItem, Inventory, SLOT_EFFECT } from "../src/core/Inventory.js";

/** A party member; `book` maps spells to the copies that are left. */
function member(name, { hp = 20, max = 20, dead = false, book = {} } = {}) {
	return {
		name,
		hp,
		nights: 0,
		Pos: { x: 1, y: 1 },
		spellbook: {
			haveSpell(ref, flags) {
				if (!book[ref]) return false;
				if (flags & 1) book[ref]--;
				return true;
			},
			countSpells: (ref, type) => (type === 0 ? (book[ref] ?? 0) : 0),
			getTypes: () => 1,
		},
		getStat(stat) {
			if (stat === IE.IE_STATE_ID) return dead ? IE.STATE_DEAD : 0;
			if (stat === IE.IE_MAXHITPOINTS) return max;
			return stat === IE.IE_HITPOINTS ? this.hp : 0;
		},
		getAnyActiveCasterLevel: () => 1,
		getCurrentArea: () => null,
		clearPath() {},
		setModal() {},
		partyRested() {},
		resetCommentTime() {},
		getConHealAmount: () => 0,
		Timers: {},
		heal(amount) {
			this.hp = Math.min(max, this.hp + amount);
		},
		rest() {
			this.nights++;
		},
	};
}

/** Rest with "Heal Party on Rest" on. `works(target, ref)` is what a spell gives back. */
function rest(party, spells, works, night = 1) {
	const casts = [];
	const game = new Game({
		guiScriptEngine: { runFunction: () => null },
		getDictionary: (name, value) => (name === "Heal Party on Rest" ? 1 : value),
		gameData: { getSpecialSpells: () => spells, loadTable: () => null, exists: () => false },
		castRestSpell: () => assert.fail("a delayed spell doesn't heal in time"),
		applyRestSpell: (caster, target, ref) => {
			casts.push(`${caster.name} ${ref} ${target.name}`);
			target.heal(works(target, ref));
		},
	});
	game.pcs.push(...party);
	const nights = () => Math.max(...party.map((pc) => pc.nights));
	const real = game.castOnRest;
	game.castOnRest = function (...args) {
		assert.ok(nights() < 60, "the rest never ends");
		return real.apply(this, args);
	};
	game.restParty(RestChecks.NoCheck, -1, night);
	return { casts, nights: nights() };
}

const heals = (resref, amount, flags = 0) => ({
	resref,
	flags: SpecialSpell.Rest | flags,
	amount,
	bonus_limit: 0,
});

test("RESTDEAD-1: a rest until healed doesn't wait for the dead, and all the living take part", () => {
	const party = [
		member("a", { hp: 17 }),
		member("b", { hp: 0, dead: true }),
		member("c", { hp: 16 }),
	];
	assert.equal(rest(party, [heals("NONE", 8)], () => 0).nights, 4, "c needs four nights");
	assert.deepEqual(
		party.map((pc) => [pc.hp, pc.nights]),
		[
			[20, 4],
			[0, 0],
			[20, 4],
		],
	);
});

test("RESTDEAD-1: spells heal at once, the strongest first, and the points really missing count", () => {
	const party = [member("hurt", { hp: 1 }), member("priest", { book: { BIG: 1, SMALL: 5 } })];
	const spells = [heals("BIG", 50), heals("SMALL", 8)];
	// BIG is said to heal 50 and gives 5, SMALL gives 7: 1 + 1 (sleep) + 5 + 7 + 7 = 20 and a bit
	const run = rest(party, spells, (_target, ref) => (ref === "BIG" ? 5 : 7));
	assert.deepEqual(run.casts, ["priest BIG hurt", "priest SMALL hurt", "priest SMALL hurt"]);
	assert.equal(run.nights, 1);
});

test("RESTDEAD-1: a spell that doesn't help is followed by weaker ones, and doesn't block the others", () => {
	const party = [
		member("undead", { hp: 10 }),
		member("other", { hp: 15 }),
		member("priest", { book: { BIG: 2, SMALL: 2 } }),
	];
	const run = rest(party, [heals("BIG", 50), heals("SMALL", 8)], (target) =>
		target.name === "undead" ? 0 : 9,
	);
	assert.deepEqual(run.casts, [
		"priest BIG undead",
		"priest SMALL undead",
		"priest BIG other",
		"priest SMALL undead", // the second night has one copy left
	]);
	assert.equal(party[1].hp, 20);
	assert.equal(party[0].hp, 20, "sleep alone heals the first one");
	assert.equal(run.nights, 11);
});

test("RESTDEAD-1: a spell for everybody is spent once and not repeated if nobody gains", () => {
	const spells = [heals("MASS", 10, SpecialSpell.HealAll)];
	const party = () => [member("a", { hp: 18 }), member("priest", { hp: 18, book: { MASS: 3 } })];
	assert.deepEqual(rest(party(), spells, () => 9).casts, ["priest MASS priest", "priest MASS a"]);
	const useless = rest(party(), spells, () => 0);
	assert.equal(useless.casts.length, 4, "one copy in each of the two nights that need it");
});

test("RESTDEAD-1: nights that heal nobody are not repeated for ever (port addition)", () => {
	const cursed = member("cursed", { hp: 5 });
	cursed.heal = () => {};
	assert.equal(rest([cursed], [heals("NONE", 8)], () => 0).nights, 2);
});

test("FADETIME-1: a fade lasts as long as its script says, at any frame rate", () => {
	for (const frame of [16, 34, 66, 100]) {
		let now = 1000;
		const map = { updateFog() {}, updateEffects() {}, updateProjectiles() {} };
		const timer = new GlobalTimer({
			getMilliseconds: () => now,
			game: {
				realTime: 0,
				getCurrentArea: () => map,
				advanceTime() {},
				checkPartyBanter() {},
				checkAreaComment() {},
				checkBored() {},
			},
			gameControl: {
				viewport: () => new Region(0, 0, 640, 480),
				inDialog: () => false,
				getDialogueFlags: () => 0,
			},
			time: { ticksPerSec: 15, fade_default: 20, fade_reset: 150 },
			windowManager: { fadeColor: { a: 0 } },
		});
		for (const start of ["setFadeToColor", "setFadeFromColor"]) {
			timer.update();
			timer[start](30, 1);
			const began = now;
			while (timer.isFading() && now < began + 9000) {
				now += frame;
				timer.update();
			}
			const lasted = now - began;
			// 30 ticks of 66 ms; it was about half a second
			assert.ok(lasted >= 1900 && lasted <= 2100, `${start}, ${frame} ms frames: ${lasted} ms`);
		}
	}
});

test("MYSELF-1: an invisible creature still finds itself", () => {
	const [, myself] = objectLinks.find(([name]) => name === "myself");
	const flags = [];
	const targets = { Clear() {}, AddTarget: (_target, _distance, ga) => flags.push(ga) };
	const sender = { getCurrentArea: () => null, getGlobalID: () => 7 };
	myself(sender, targets, GA.NO_HIDDEN | GA.NO_UNSCHEDULED | GA.NO_DEAD, {});
	assert.deepEqual(flags, [GA.NO_DEAD], "the other conditions stay");
});

test("GEARCOLOR-1: weapon, offhand and helmet read bytes 1 to 3 of the colours", () => {
	const seen = [];
	const anims = Object.create(CharAnimations.prototype);
	Object.assign(anims, {
		services: {
			getPalette16: (index) => {
				seen.push(index);
				return { colors: Array.from({ length: 16 }, () => ({ r: 0, g: 0, b: 0, a: 255 })) };
			},
		},
		Colors: new Array(7).fill(0x44332211),
		PartPalettes: Array.from({ length: PaletteType.MAX }, () => ({ copyColors() {} })),
		ModPartPalettes: [],
		GlobalColorMod: { type: 0 },
		ColorMods: Array.from({ length: PaletteType.MAX * 8 }, () => ({ type: 0 })),
		getAnimType: () => 0,
		getPaletteType: () => "",
	});
	const byte = (type) => {
		seen.length = 0;
		anims.setupColors(type);
		return new Set(seen);
	};
	assert.deepEqual(byte(PaletteType.MAIN), new Set([0x11]));
	assert.deepEqual(byte(PaletteType.MAIN_3), new Set([0x11]), "every part of the body");
	assert.deepEqual(byte(PaletteType.WEAPON), new Set([0x22]));
	assert.deepEqual(byte(PaletteType.OFFHAND), new Set([0x33]));
	assert.deepEqual(byte(PaletteType.HELMET), new Set([0x44]));
});

test("SHIELDRING-1: a worn item without a look leaves the shield in the hand", () => {
	for (const [look, updates] of [
		["  ", 0],
		["", 0],
		["C2", 1],
	]) {
		const inv = new Inventory({
			getItem: () => ({ AnimationType: look, extHeaders: [], getExtHeader: () => null }),
			querySlotEffects: () => SLOT_EFFECT.ITEM,
		});
		inv.setOwner({ setupQuickSlot() {}, reinitQuickSlots() {} });
		inv.setSlotCount(40);
		inv.Slots[5] = Object.assign(new CREItem(), { ItemResRef: "RING01" });
		inv.addSlotEffects = () => {};
		let calls = 0;
		inv.updateShieldAnimation = () => Boolean(++calls);
		assert.equal(inv.equipItem(5), true);
		assert.equal(calls, updates, JSON.stringify(look));
	}
});
