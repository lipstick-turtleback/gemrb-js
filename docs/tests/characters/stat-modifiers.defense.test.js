// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the GetDefense limbs the resist sibling leaves open (Actor.cpp:7219–7319):
// the weapon-style row (:7246–7263) driven through the shipped stylbonu.2da,
// the AC-total/bypass arms (:7265–7278) on a real ArmorClass, the full
// damage-type fold (:7223–7243) and the unsigned backstab gate (:7290–7291).
// Literal vectors only; the stylbonu cells below are copied verbatim from the
// table BG2:EE ships in its base KEY (1983 bytes, 13 rows). The table's own
// cells and the enum/column naming are pinned in stat-modifiers.bg2ee.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { GameData, WS, WSB } from "../../../packages/engine/src/core/GameData.js";
import { ITEM_AT } from "../../../packages/engine/src/core/Item.js";
import {
	Actor,
	MAXIMUM_VALUES,
	WEAPON,
} from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { ArmorClass } from "../../../packages/engine/src/core/Scriptable/CombatInfo.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { DAMAGE } from "../../../packages/engine/src/includes/damages.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const STYLBONU = `2DA V1.0
0
DAMAGE_RIGHT DAMAGE_LEFT THAC0_RIGHT THAC0_LEFT AC_BASE AC_MISSILE SPEED CRITICALROLL
TWOHANDED-0 0 0 0 0 0 0 0 0
SINGLEWEAPON-0 0 0 0 0 0 0 0 0
SWORDANDSHIELD-0 0 0 0 0 0 0 0 0
TWOWEAPON-0 0 0 4 8 0 0 0 0
TWOHANDED-1 1 0 0 0 0 0 -2 1
SINGLEWEAPON-1 0 0 0 0 -1 0 0 1
SWORDANDSHIELD-1 0 0 0 0 0 -2 0 0
TWOWEAPON-1 0 0 2 6 0 0 0 0
TWOHANDED-2 1 0 0 0 0 0 -4 1
SINGLEWEAPON-2 0 0 0 0 -2 0 0 1
SWORDANDSHIELD-2 0 0 0 0 0 -4 0 0
TWOWEAPON-2 0 0 0 4 0 0 0 0
TWOWEAPON-3 0 0 0 2 0 0 0 0
`;

/** GameData::GetWeaponStyleBonus over the table above (GameData.cpp:858–875). */
function styleBonus(style, stars, bonusType) {
	const fake = { _ignoreStyle: false, loadTable: () => new Table(STYLBONU, "stylbonu") };
	return GameData.prototype.getWeaponStyleBonus.call(fake, style, stars, bonusType);
}

/** A bare actor: stat tables plus the seams GetDefense/IsInvisibleTo read. */
function actorOf({ third = false, ac = null, svc = {} } = {}) {
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.maximumValues = MAXIMUM_VALUES;
	actor.pcfRegistry = new Map();
	actor.InternalFlags = 0;
	actor.PrevStats = null;
	actor.Name = "Tester";
	actor.AC = ac ?? new ArmorClass({});
	actor.info = new Map([
		[DAMAGE.DAMAGE_CRUSHING, { resistStat: IE.IE_RESISTCRUSHING, reduction: false }],
		[DAMAGE.DAMAGE_PIERCING, { resistStat: IE.IE_RESISTPIERCING, reduction: false }],
		[DAMAGE.DAMAGE_SLASHING, { resistStat: IE.IE_RESISTSLASHING, reduction: false }],
	]);
	actor.svc = () => ({
		damageInfo: () => actor.info,
		third,
		hasFeature: () => false, // RULES_3ED off; BG2's ReverseToHit is the live arm
		isReverseToHit: () => true,
		stateInvisible: IE.STATE_INVISIBLE,
		resolveEffect: () => -1,
		// the real seam shape (Actor.js:3155): the SUBJECT answers for itself
		isInvisibleTo: (subject, checker, flags) => !!subject?.isInvisibleTo?.(checker, flags),
		...svc,
	});
	return actor;
}

/** The four style seams, defaulting to "a single melee weapon in hand". */
function styleSeams({ dual = false, header = { AttackType: ITEM_AT.MELEE }, used = true, calls }) {
	return {
		isDualWielding: () => dual,
		getWeapon: () => header,
		usedWeaponPresent: () => used,
		getStars: (actor, proficiency) => actor.getStars(proficiency),
		getWeaponStyleBonus: (style, stars, column) => {
			calls.push([style, stars, column]);
			return styleBonus(style, stars, column);
		},
	};
}

test("the style row: single weapon on all AC, sword-and-shield on missiles only (:7246–7263)", () => {
	// `calls` records each GetWeaponStyleBonus query, so a branch that stops
	// asking is visible even when the returned defense would be 0 anyway.
	const run = (options, damageType = 0) => {
		const calls = [];
		const actor = actorOf({ svc: styleSeams({ calls, ...options }) });
		actor.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = options.singleStars ?? 0;
		actor.Modified[IE.IE_PROFICIENCYSWORDANDSHIELD] = options.shieldStars ?? 0;
		return { defense: actor.getDefense(damageType, 0, null), calls };
	};
	const CASES = [
		// empty shield hand → single-weapon style, every damage type: 1 star −1
		[{ used: false, singleStars: 1 }, 0, -1, [[WS.SingleWeapon, 1, WSB.ACBase]]],
		[{ used: false, singleStars: 2 }, 4, -2, [[WS.SingleWeapon, 2, WSB.ACBase]]],
		// shield in hand: nothing on a crushing swing, the missile column on header 4
		[{ used: true, shieldStars: 2 }, 0, 0, []],
		[{ used: true, shieldStars: 2 }, 4, -4, [[WS.SwordAndShield, 2, WSB.ACMissile]]],
		// the S&S test compares the CONVERTED type, so header 9 never reaches it
		[{ used: true, shieldStars: 2 }, 9, 0, []],
		// dual-wielding, a non-melee header and no header disable both styles
		[{ dual: true, used: false, singleStars: 2 }, 0, 0, []],
		[{ header: { AttackType: ITEM_AT.BOW }, used: false, singleStars: 2 }, 0, 0, []],
		[{ header: null, used: false, singleStars: 2 }, 0, 0, []],
	];
	for (const [options, damageType, defense, calls] of CASES) {
		assert.deepEqual(run(options, damageType), { defense, calls }, JSON.stringify(options));
	}
	// IWD2 (RULES_3ED) folds header 4 to PIERCINGMISSILE, which is not MISSILE:
	// the sword-and-shield missile AC never applies there.
	const thirdCalls = [];
	const third = actorOf({ third: true, svc: styleSeams({ calls: thirdCalls, shieldStars: 2 }) });
	third.Modified[IE.IE_PROFICIENCYSWORDANDSHIELD] = 2;
	assert.equal(third.getDefense(4, 0, null), 0);
	assert.deepEqual(thirdCalls, []);
	// GetStars masks 0x07 and caps at 3 (Actor.cpp:6852–6857, Actor.h:177,222), so
	// a "3-star" single-weapon fighter reads the absent -3 row and gains nothing.
	const stars = actorOf({ svc: styleSeams({ calls: [], used: false }) });
	for (const [raw, expected] of [
		[0x07, 3],
		[0x09, 1],
		[0x02, 2],
		[0xff, 3],
	]) {
		stars.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = raw;
		assert.equal(stars.getStars(IE.IE_PROFICIENCYSINGLEWEAPON), expected, `stars ${raw}`);
	}
	stars.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = 0x07;
	assert.equal(stars.getDefense(0, 0, null), 0);
	stars.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = 0x09;
	assert.equal(stars.getDefense(0, 0, null), -1);
});

test("the AC-mod fold reads ConvertDamageType's answer, not the header byte (:7223–7243)", () => {
	/** Four distinct AC stats, so each answer names the stat that was read. */
	const withResists = (crushing, piercing, slashing) => {
		const actor = actorOf();
		actor.Modified[IE.IE_ACCRUSHINGMOD] = 1;
		actor.Modified[IE.IE_ACPIERCINGMOD] = 2;
		actor.Modified[IE.IE_ACSLASHINGMOD] = 4;
		actor.Modified[IE.IE_ACMISSILEMOD] = 8;
		actor.Modified[IE.IE_RESISTCRUSHING] = crushing;
		actor.Modified[IE.IE_RESISTPIERCING] = piercing;
		actor.Modified[IE.IE_RESISTSLASHING] = slashing;
		return actor;
	};
	// crushing 50 > piercing 10, slashing 20 > piercing 10, crushing > slashing.
	const actor = withResists(50, 10, 20);
	const FOLDS = [
		[0, 1], // crushing
		[1, 2], // piercing
		[2, 1], // no case: crushing
		[3, 4], // slashing
		[4, 8], // missile
		[5, 0], // stunning has no AC stat
		[6, 2], // 6 → PIERCING (crushRes > pierceRes)
		[7, 2], // 7 → PIERCING (slashRes > pierceRes)
		[8, 4], // 8 → SLASHING (crushRes > slashRes)
		[9, 0], // crushing-missile reads nothing off-3ed
		[10, 1], // out of range: crushing
	];
	for (const [index, expected] of FOLDS)
		assert.equal(actor.getDefense(index, 0, null), expected, `header ${index}`);
	// The other arm of each comparison: 6 → crushing, 7 → slashing, 8 → slashing.
	const flipped = withResists(10, 60, 5);
	assert.deepEqual(
		[6, 7, 8].map((t) => flipped.getDefense(t, 0, null)),
		[1, 4, 4],
	);
	assert.equal(withResists(10, 60, 70).getDefense(8, 0, null), 1); // 10 > 70 false → CRUSHING
	// Under RULES_3ED both missile bits do take the missile AC mod (:7236–7239).
	const third = actorOf({ third: true });
	third.Modified[IE.IE_ACMISSILEMOD] = 8;
	assert.deepEqual(
		[4, 9, 5].map((t) => third.getDefense(t, 0, null)),
		[8, 8, 0],
	);
});

test("the AC total and bypass arms sum real ArmorClass buckets (:7265–7278)", () => {
	const ac = new ArmorClass({});
	ac.SetNatural(2);
	ac.SetDeflectionBonus(3);
	ac.SetArmorBonus(1);
	ac.SetShieldBonus(1);
	ac.SetDexterityBonus(-4);
	ac.SetWisdomBonus(0);
	ac.SetGenericBonus(2);
	// RefreshTotal: 2 + 3 + 1 + 1 + (-4) + 0 + 2 (CombatInfo.cpp:89).
	assert.equal(ac.GetTotal(), 5);
	// The flat mod (the default, mod 1) REPLACES the bucket (CombatInfo.cpp:51–53).
	ac.SetDeflectionBonus(1);
	assert.equal(ac.GetDeflectionBonus(), 1);
	assert.equal(ac.GetTotal(), 3); // 2 + 1 + 1 + 1 - 4 + 0 + 2
	// ... and the total is mirrored into the owner's stat.
	const owner = { Modified: [], BaseStats: [] };
	ac.setOwner(owner);
	assert.deepEqual([owner.Modified[IE.IE_ARMORCLASS], owner.BaseStats[IE.IE_ARMORCLASS]], [3, 2]);

	const actor = actorOf({ ac });
	actor.Modified[IE.IE_ACCRUSHINGMOD] = 2;
	assert.equal(actor.getDefense(0, 0, null), 5); // ReverseToHit: total + mod, 3 + 2
	assert.equal(actor.getDefense(0, WEAPON.BYPASS, null), 4); // drops DEFLECTION: 3 - 1 + 2
	// Without ReverseToHit the bypass drops armor and shield instead: 3 - 1 - 1 + 2.
	const forward = actorOf({ ac, svc: { isReverseToHit: () => false } });
	forward.Modified[IE.IE_ACCRUSHINGMOD] = 2;
	assert.equal(forward.getDefense(0, WEAPON.BYPASS, null), 3);
});

test("the backstab gate reads its multiplier unsigned, so a drained -2 passes (:7290–7291)", () => {
	const ac = new ArmorClass({});
	ac.SetNatural(3);
	ac.SetDexterityBonus(2);
	const victim = actorOf({ ac });
	assert.equal(victim.getDefense(0, 0, null), 5); // 3 + 2, no attacker
	const attacker = actorOf();
	attacker.Modified[IE.IE_STATE_ID] = IE.STATE_INVISIBLE;
	// Actor::SetStat stores stat_t (ieDword): -2 becomes 4294967294, which the
	// `> 1` comparison accepts — the page's unsigned quirk, driven for real.
	assert.equal(attacker.setStat(IE.IE_BACKSTABDAMAGEMULTIPLIER, -2), true);
	assert.equal(attacker.getStat(IE.IE_BACKSTABDAMAGEMULTIPLIER), 4294967294);
	assert.equal(victim.getDefense(0, WEAPON.MELEE, attacker), 3); // 5 - 2
	// The gate still needs WEAPON_MELEE: the same attacker on a ranged swing.
	assert.equal(victim.getDefense(0, WEAPON.RANGED, attacker), 5);
	// And a multiplier of 1 is not a backstab, whatever the invisibility.
	attacker.setStat(IE.IE_BACKSTABDAMAGEMULTIPLIER, 1);
	assert.equal(victim.getDefense(0, WEAPON.MELEE, attacker), 5);
	// The victim's own invisibility makes it 4 harder to hit (INVISAC-1): 5 - 4.
	victim.Modified[IE.IE_STATE_ID] = IE.STATE_INVISIBLE;
	assert.equal(victim.getDefense(0, WEAPON.MELEE, attacker), 1);
});
