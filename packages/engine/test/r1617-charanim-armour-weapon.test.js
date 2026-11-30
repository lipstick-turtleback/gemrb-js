// SPDX-License-Identifier: GPL-2.0-or-later
// r1617 — CharAnimations armour/weapon laws pinned (CharAnimations.cpp:350–405,
// ported but untested):
//   - GetArmourLevel/SetArmourLevel (:350–369): Prefixes[ArmourLevel], forced to
//     Prefixes[0] for PST ghost anims (IE_ANI_PST_GHOST); SetArmourLevel is a
//     no-op at NO_ROW and drops anims.
//   - SetRangedType (:371–374): clamped to [0,2].
//   - SetWeaponType (:388–405): WEAPON_INVALID ignored; TWENTYTWO anims fall
//     back to weapon 0 when the suffixed BAM doesn't exist; no change → no drop.

import assert from "node:assert/strict";
import test from "node:test";
import { AnimCode, CharAnimations, PSTCode, WeaponType } from "../src/core/CharAnimations.js";

const mk = (animType = 0) => {
	const ca = new CharAnimations({});
	ca.AvatarTable = [
		{
			AnimID: 0x100,
			Prefixes: ["BODY", "LIGHT", "MED", "HEAVY"],
			AnimationType: animType,
		},
	];
	ca.AvatarsRowNum = 0;
	ca.ResRefBase = "";
	ca.drops = 0;
	ca.dropAnims = () => ca.drops++;
	return ca;
};

test("r1617 GetArmourLevel/SetArmourLevel index Prefixes[level]; PST ghost forces 0 (CharAnimations.cpp:350–369)", () => {
	const ca = mk();
	assert.equal(ca.getArmourLevel(2), "MED");
	ca.setArmourLevel(3);
	assert.equal(ca.ResRefBase, "HEAVY");
	assert.equal(ca.drops, 1, "SetArmourLevel drops anims");

	const ghost = mk(PSTCode.GHOST);
	assert.equal(ghost.getArmourLevel(3), "BODY", "PST ghost → Prefixes[0]");
	ghost.setArmourLevel(2);
	assert.equal(ghost.ResRefBase, "BODY");

	const noRow = mk();
	noRow.AvatarsRowNum = 0xffffffff; // NO_ROW
	noRow.setArmourLevel(2);
	assert.equal(noRow.ResRefBase, "", "NO_ROW → no-op");
	assert.equal(noRow.drops, 0);
});

test("r1617 SetRangedType clamps to [0,2] (CharAnimations.cpp:371–374)", () => {
	const ca = mk();
	ca.setRangedType(5);
	assert.equal(ca.RangedType, 2);
	ca.setRangedType(-1);
	assert.equal(ca.RangedType, 0);
	ca.setRangedType(1);
	assert.equal(ca.RangedType, 1);
});

test("r1617 SetWeaponType: INVALID ignored, TWENTYTWO missing-suffix fallback, no-change no-drop (CharAnimations.cpp:388–405)", () => {
	const ca = mk();
	ca.setWeaponType(WeaponType.WEAPON_INVALID);
	assert.equal(ca.WeaponType, 0, "INVALID → ignored (initial 0 kept)");
	assert.equal(ca.drops, 0);

	ca.setWeaponType(1);
	assert.equal(ca.WeaponType, 1);
	assert.equal(ca.drops, 1);
	ca.setWeaponType(1);
	assert.equal(ca.drops, 1, "same weapon → no drop");

	// TWENTYTWO: missing BAM for the suffix falls back to weapon 0
	const t22 = mk(AnimCode.TWENTYTWO);
	t22.ResRefBase = "MDGU";
	t22.services = { exists: (ref) => !ref.endsWith("a2") }; // SlashPrefix[1] BAM missing
	t22.WeaponType = 2; // current weapon 2 → fallback to 0 is a change
	t22.setWeaponType(1);
	assert.equal(t22.WeaponType, 0, "TWENTYTWO missing suffix → w=0");
	assert.equal(t22.drops, 1);
});
