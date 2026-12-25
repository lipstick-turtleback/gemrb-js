// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/combat/attack-resolution.md, the hand limb of "Before the roll" (arm 12). The
// law: which `WeaponInfo` a swing reads is decided by `usedLeftHand`, whose 2e form is
// main, off, main, and from there on the main hand (OFFHAND-1) — and whose 3ed form
// is "the off hand only on the last attack, and only if dual-wielding"
// (`Actor.cpp:7425–7443`); an empty off-hand forces the main hand (`:7442–7443`). The
// decrement that drives the alternation is `attackcount--` at `:7484`, *before* the roll, so
// a real sequence is a series of `performAttack` calls on successive ticks.
// Oracle: `Actor.cpp:7423–7443` (hand choice), `:7484–7486` (decrement, swing interval,
// stamp), `:6826–6840` (`InitRound` sizes `attacksperround`).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const pos = { x: 100, y: 100 };

/** Two weapon slots; `off` null means the off hand is empty. */
const slot = (name, off = false) => ({
	name,
	extHeader: { Speed: 0, DamageType: 0, DiceThrown: 1, DiceSides: 6, DamageBonus: 0 },
	// the 3ed arm reads the weapon's threat range (`wi.critrange`, Actor.cpp:7532-7542)
	critrange: 20,
	item: { Name: name },
	off,
});

/**
 * An attacker that walks a full melee miss. `hands` records the `usedLeftHand` argument of
 * every `getCombatDetails` call; the script never reaches damage on a miss.
 */
function scene({ third = false, apr = 2, offHand = true, count = null } = {}) {
	const hands = [];
	const styles = [];
	const area = {}; // one object: the range gate compares area identity
	const target = {
		Pos: pos,
		Modified: new Array(256).fill(0),
		BaseStats: new Array(256).fill(0),
		getStat: () => 0,
		getSafeStat: () => 0,
		getDefense: () => 30,
		getResistance: () => 0,
		getCurrentArea: () => area,
		getScriptName: () => "TARGET",
		getShortName: () => "TARGET",
		getGlobalID: () => 9,
		immobile: () => false,
		isInvisibleTo: () => false,
		isInExtendedParty: () => false,
		attackedBy: (_attacker, style) => styles.push(style),
	};
	const a = Object.create(Actor.prototype);
	a.Modified = new Array(256).fill(0);
	a.BaseStats = new Array(256).fill(0);
	a.InParty = 0;
	a.third = third;
	a.PCStats = null;
	a.attackcount = count ?? apr;
	a.attacksperround = apr;
	a.usedLeftHand = false;
	a.AttackStance = 4;
	a.Timers = { nextAttack: 0, lastAttack: 0, roundStart: 1 };
	a.Pos = pos;
	a.objects = { LastTarget: 9 };
	a.area = { getActorByGlobalID: (id) => (id === 9 ? target : null) };
	a.weaponInfo = offHand ? [slot("MAIN"), slot("OFF", true)] : [slot("MAIN"), { extHeader: null }];
	a.isDualWielding = () => offHand;
	a.getCombatDetails = (_tohit, usedLeftHand) => {
		hands.push(usedLeftHand);
		return { ok: true, toHit: 0, damageBonus: 0, speed: 0, criticalBonus: 0 };
	};
	a.getWeaponRange = () => 30;
	a.getCurrentArea = () => area;
	a.getScriptName = () => "SWINGER";
	a.getShortName = () => "SWINGER";
	a.getStat = () => 0;
	a.shouldStopAttack = () => false;
	a.setStance = () => {};
	a.playSwingSound = () => {};
	// the stub replaces LuckyRoll wholesale, so the initiative die (size 6) returns the
	// already-netted 0; the attack die (20) is a plain 5
	a.luckyRoll = (_dice, size) => (size === 6 ? 0 : 5);
	a.resetState = () => {};
	a.hasSpellState = () => false;
	a.hasFeat = () => false;
	a.verbalConstant = () => false;
	a.modifyWeaponDamage = () => {};
	a.fxqueue = {
		hasEffect: () => null,
		hasEffectWithParam: () => false,
		bonusForParam2: () => 0,
		removeAllEffects: () => {},
	};
	a.services = {
		attackRoundSize: 6,
		withinPersonalRange: () => true,
		hasFeature: () => false,
		hasFeedback: () => false,
		getTime: () => ({ round_size: 6 }),
		gameData: { getMiscRule: () => 20 },
		displaymsg: {
			displayStringName: () => {},
			displayConstantStringName: () => {},
			displayMsgAtLocation: () => {},
		},
	};
	return { a, hands, styles };
}

test("2e, APR 2: the first swing is the main hand, the second the off hand, and there is no third (:7430–7431)", () => {
	const { a, hands } = scene();
	for (const tick of [1, 4, 7]) a.performAttack(tick);
	assert.deepEqual(hands, [false, true], "main then off, one swing each");
	assert.equal(a.attackcount, 0, "two swings consumed the round");
	assert.equal(a.Timers.lastAttack, 7, "the third tick lands on the no-attacks gate");
});

test("2e, odd APR 3: main, off, main — the alternation is (apr - count) & 1 (:7430–7431)", () => {
	const { a, hands } = scene({ apr: 3 });
	for (const tick of [1, 3, 5, 7]) a.performAttack(tick);
	assert.deepEqual(hands, [false, true, false]);
});

test("OFFHAND-1: the off hand swings once a round however many attacks there are, twice under Improved Haste", () => {
	const round = (apr, stats = {}) => {
		const { a, hands } = scene({ apr });
		a.services.getTime = () => ({ round_size: 60 });
		a.services.attackRoundSize = 60;
		a.getStat = (stat) => stats[stat] ?? 0;
		for (let tick = 1; tick <= 60; tick++) a.performAttack(tick);
		return hands.map((off) => (off ? "off" : "main")).join(" ");
	};
	const hasted = { [IE.IE_STATE_ID]: IE.STATE_HASTED };
	assert.equal(round(4), "main off main main");
	assert.equal(round(10), `main off${" main".repeat(8)}`, "Whirlwind Attack");
	assert.equal(round(5, { ...hasted, [IE.IE_IMPROVEDHASTE]: 0 }), "main off main main main");
	assert.equal(round(5, { ...hasted, [IE.IE_IMPROVEDHASTE]: 1 }), "main off main off main");
	assert.equal(round(4, { [IE.IE_IMPROVEDHASTE]: 1 }), "main off main main", "the haste is over");
});

test("2e with an empty off hand: the off-hand turn falls back to the main hand (:7442–7443)", () => {
	const { a, hands } = scene({ offHand: false });
	for (const tick of [1, 4, 7]) a.performAttack(tick);
	assert.deepEqual(hands, [false, false], "the second swing is forced back to the main hand");
});

test("3e, APR 3: only the LAST attack is the off hand, and only when dual-wielding (:7426–7429)", () => {
	const dual = scene({ third: true, apr: 3 });
	for (const tick of [1, 3, 5]) dual.a.performAttack(tick);
	assert.deepEqual(dual.hands, [false, false, true], "main, main, then the final off-hand attack");
	const single = scene({ third: true, apr: 3, offHand: false });
	for (const tick of [1, 3, 5]) single.a.performAttack(tick);
	assert.deepEqual(
		single.hands,
		[false, false, false],
		"without a second weapon the last attack stays main",
	);
});

test("the swing interval is round_size / APR, so a 2e round paces its two swings (:7485)", () => {
	const { a, hands } = scene({ apr: 2 });
	a.performAttack(1);
	assert.equal(a.Timers.nextAttack, 4, "round_size 6 / apr 2 = 3, added to the launch tick");
	assert.equal(a.Timers.lastAttack, 1);
	// a tick before the interval stamps lastAttack and does not swing
	a.performAttack(2);
	assert.deepEqual(hands, [false], "no second swing at tick 2");
	assert.equal(a.Timers.lastAttack, 2);
	a.performAttack(4);
	assert.deepEqual(hands, [false, true], "and the off hand swings once the interval has passed");
});

test("ATTACKSTYLE-1: the attacked one learns whether it was melee (1) or a shot (2), as ASTYLES.IDS counts", () => {
	const { a, styles } = scene();
	a.weaponInfo[0].wflags = 1; // WEAPON_MELEE
	a.performAttack(1);
	a.weaponInfo[0].wflags = 2; // WEAPON_RANGED
	a.performAttack(4);
	assert.deepEqual(styles, [1, 2]);
});
