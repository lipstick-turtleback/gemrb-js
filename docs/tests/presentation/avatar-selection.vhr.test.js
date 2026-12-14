// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/presentation/avatar-selection.md §"The VHR family" beyond
// what avatar-selection.test.js covers: the equipment-dependent arms (ATTACK*/SHOOT),
// the two-handed READY branch, the HEAD_TURN coin, HIDE's empty arm, and the fixed
// stance→cycle offsets, all from CharAnimations.cpp:1779–1885.

import assert from "node:assert/strict";
import test from "node:test";

import { CharAnimations, Stance } from "../../../packages/engine/src/core/CharAnimations.js";

const P = CharAnimations.prototype;

// The oracle's SixteenToNine (CharAnimations.cpp:1781 / Orientation.h), copied as a
// literal so the expected cycles below are independent of the engine's own table.
const FOLD = [0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1];

/** A `this` for addVHRSuffix: the real prototype function, driven on a literal actor. */
function anims({ weaponType = 0, rangedType = 0, randomFlip } = {}) {
	const ctx = {
		WeaponType: weaponType,
		RangedType: rangedType,
		getAnimType: () => 0, // AnimCode.CODE_MIRROR — setWeaponType then needs no exists()
		dropAnims() {}, // SetWeaponType drops the cached cycles; nothing is cached here
	};
	if (randomFlip) ctx.services = { randomFlip };
	const call = (stance, orient) => P.addVHRSuffix.call(ctx, "CHMB1", stance, 0, orient, {});
	return { ctx, call };
}

test("READY takes the two-handed g13 branch only when WeaponType is IE_ANI_WEAPON_2H (CharAnimations.cpp:1853–1863)", () => {
	const w = anims();
	// 1H at two orientations that fold differently: 0 → 0, 9 → 7, 13 → 3.
	assert.deepEqual(w.call(Stance.READY, 0), {
		dest: "CHMB1g1",
		cycle: 0 + 9,
		equipData: { Suffix: "g1", Cycle: 9 },
	});
	assert.deepEqual(w.call(Stance.READY, 9).cycle, FOLD[9] + 9);
	assert.deepEqual(w.call(Stance.READY, 13), {
		dest: "CHMB1g1",
		cycle: FOLD[13] + 9,
		equipData: { Suffix: "g1", Cycle: FOLD[13] + 9 },
	});

	// SetWeaponType(1) is the port's IE_ANI_WEAPON_2H and must flip the arm, not dead-code it.
	P.setWeaponType.call(w.ctx, 1); // absent exists() → no MHR probe, the 1 stays
	assert.equal(w.ctx.WeaponType, 1);
	assert.deepEqual(w.call(Stance.READY, 9), {
		dest: "CHMB1g13",
		cycle: FOLD[9] + 27,
		equipData: { Suffix: "g1", Cycle: FOLD[9] + 27 },
	});
	assert.deepEqual(w.call(Stance.READY, 13).cycle, FOLD[13] + 27);
});

test("ATTACK* appends Slash/Back/JabPrefix[WeaponType] with no cycle offset (CharAnimations.cpp:1784–1798)", () => {
	// SlashPrefix / BackPrefix / JabPrefix, verbatim from the oracle's tables.
	const slash = ["a1", "a2", "a7"];
	const back = ["a3", "a4", "a8"];
	const jab = ["a5", "a6", "a9"];
	for (const wt of [0, 1, 2]) {
		const w = anims({ weaponType: wt });
		for (const [stance, table] of [
			[Stance.ATTACK, slash],
			[Stance.ATTACK_SLASH, slash],
			[Stance.ATTACK_BACKSLASH, back],
			[Stance.ATTACK_JAB, jab],
		]) {
			const out = w.call(stance, 4); // FOLD[4] = 4, so an offset would be visible
			assert.equal(out.dest, `CHMB1${table[wt]}`, `stance ${stance} wt ${wt}`);
			assert.equal(out.cycle, 4, "attack arms add nothing to the folded cycle");
			assert.equal(out.equipData.Suffix, table[wt]);
		}
	}
});

test("SHOOT appends RangedPrefix[RangedType], clamped by SetRangedType (CharAnimations.cpp:1864–1867)", () => {
	const ranged = ["sa", "sx", "ss"];
	for (const rt of [0, 1, 2]) {
		const w = anims({ rangedType: rt });
		const out = w.call(Stance.SHOOT, 13); // FOLD[13] = 3
		assert.equal(out.dest, `CHMB1${ranged[rt]}`);
		assert.equal(out.cycle, 3);
		assert.equal(out.equipData.Suffix, ranged[rt]);
	}
	// SetRangedType is Math.min(Math.max(rt, 0), 2) (CharAnimations.cpp:371–374):
	// a bogus projectile qualifier must not index past the table.
	const w = anims({ rangedType: 7 });
	P.setRangedType.call(w.ctx, 7);
	assert.equal(w.ctx.RangedType, 2);
	assert.equal(w.call(Stance.SHOOT, 13).dest, "CHMB1ss");
	P.setRangedType.call(w.ctx, -3);
	assert.equal(w.ctx.RangedType, 0);
	assert.equal(w.call(Stance.SHOOT, 13).dest, "CHMB1sa");
});

test("HEAD_TURN keeps upstream RandomFlip(): g12:18 or g18:72, never a fixed face (CharAnimations.cpp:1838–1848)", () => {
	const heads = anims({ randomFlip: () => true });
	assert.deepEqual(heads.call(Stance.HEAD_TURN, 9), {
		dest: "CHMB1g12",
		cycle: FOLD[9] + 18,
		equipData: { Suffix: "g1", Cycle: FOLD[9] + 18 },
	});
	const tails = anims({ randomFlip: () => false });
	assert.deepEqual(tails.call(Stance.HEAD_TURN, 9), {
		dest: "CHMB1g18",
		cycle: FOLD[9] + 72,
		equipData: { Suffix: "g1", Cycle: FOLD[9] + 72 },
	});
	// No service supplied: `services.randomFlip?.()` is undefined, which takes the
	// else arm — the coin is never silently replaced by the g12 branch.
	const bare = anims({ randomFlip: null });
	bare.ctx.services = {};
	assert.equal(bare.call(Stance.HEAD_TURN, 9).dest, "CHMB1g18");
	assert.equal(bare.call(Stance.HEAD_TURN, 9).cycle, FOLD[9] + 72);
});

test("HIDE appends nothing and leaves EquipData.Suffix unset (CharAnimations.cpp:1850–1852)", () => {
	const w = anims();
	const out = w.call(Stance.HIDE, 9);
	assert.equal(out.dest, "CHMB1", "no suffix: the base file is asked for unchanged");
	assert.equal(out.cycle, FOLD[9], "folded orientation only");
	assert.deepEqual(out.equipData, { Cycle: FOLD[9] }, "upstream never writes Suffix here");
});

test("the fixed stance→cycle offsets match the oracle's table (CharAnimations.cpp:1800–1878)", () => {
	// stance → [suffix, cycle offset], read off the switch statement.
	const table = [
		[Stance.WALK, "g11", 0],
		[Stance.SLEEP, "g16", 54],
		[Stance.TWITCH, "g16", 54],
		[Stance.AWAKE, "g17", 63],
		[Stance.DAMAGE, "g14", 36],
		[Stance.DIE, "g15", 45],
		[Stance.GET_UP, "g19", 81],
		[Stance.EMERGE, "g19", 81],
		[Stance.PST_START, "g19", 81],
		[Stance.CAST, "ca", 0],
		[Stance.CONJURE, "ca", 9],
	];
	for (const [stance, suffix, offset] of table) {
		const out = anims().call(stance, 13); // FOLD[13] = 3
		assert.equal(out.dest, `CHMB1${suffix}`, `stance ${stance}`);
		assert.equal(out.cycle, 3 + offset, `stance ${stance} offset`);
		// EquipData.Suffix is the *body* suffix the equipment overlay pairs with.
		assert.equal(out.equipData.Suffix, suffix === "ca" ? "ca" : "g1", `stance ${stance} equipData`);
	}
});
