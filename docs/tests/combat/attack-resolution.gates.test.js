// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/combat/attack-resolution.md, "Before the roll". The page lists the gates that
// run before anything is drawn; the machine runs more of them than the page used to
// number, and the interesting part is *which* of them stamp `Timers.lastAttack` and which
// return silently. Oracle: `Actor.cpp:7361` (avatar removal), `:7363–7368` (party flag),
// `:7373–7377` (no attacks left, the one that stamps), `:7388–7392` (same tick),
// `:7394–7398` (`ShouldStopAttack`, "Attack by dead actor"), `:7401–7409` (missing/unknown
// target), `:7411–7421` (the `PartyAttack` write, `AttackedBy`, the berserk stamp).
// The actor is `Object.create(Actor.prototype)` with the seams stubbed, so every
// assertion is a return or a write `performAttack` itself must make.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const pos = { x: 100, y: 100 };

/** An attacker whose only reachable exit is `getCombatDetails` → ok:false. */
function scene({ inParty = 0, lastTarget = 9, areaTarget = true, state = 0 } = {}) {
	const game = { partyAttack: false, lastPartyAttack: null };
	let attackedBy = 0;
	const target = {
		isInExtendedParty: () => true,
		attackedBy: () => attackedBy++,
		getShortName: () => "TARGET",
		getScriptName: () => "TARGET",
		getCurrentArea: () => ({}),
		Pos: pos,
		Modified: new Array(256).fill(0),
		BaseStats: new Array(256).fill(0),
		getStat: () => 0,
		getSafeStat: () => 0,
		getDefense: () => 30,
		getResistance: () => 0,
		isInvisibleTo: () => false,
		immobile: () => false,
		getGlobalID: () => 9,
	};
	const a = Object.create(Actor.prototype);
	a.Modified = new Array(256).fill(0);
	a.BaseStats = new Array(256).fill(0);
	a.InParty = inParty;
	a.third = false;
	a.usedLeftHand = false;
	a.attackcount = 1;
	a.attacksperround = 1;
	a.Timers = { nextAttack: 0, lastAttack: 0, roundStart: 1 };
	a.Pos = pos;
	a.objects = { LastTarget: lastTarget };
	a.area = { getActorByGlobalID: (id) => (id === 9 && areaTarget ? target : null) };
	a.weaponInfo = [{ extHeader: { Speed: 0 }, item: { Name: "SWORD" } }, { extHeader: null }];
	a.getCombatDetails = () => ({ ok: false });
	a.getWeaponRange = () => 30;
	a.getCurrentArea = () => ({});
	a.getScriptName = () => "ARCHER";
	a.getShortName = () => "ARCHER";
	a.getStat = (stat) => (stat === IE.IE_STATE_ID ? state : 0);
	a.shouldStopAttack = () => false;
	a.setStance = () => {};
	a.playSwingSound = () => {};
	a.luckyRoll = () => 0;
	a.services = {
		game,
		attackRoundSize: 6,
		withinPersonalRange: () => true,
		hasFeature: () => false,
		hasFeedback: () => false,
	};
	return { a, game, target, attackedBy: () => attackedBy };
}

test("an avatar-removed actor returns before any stamp and before the party flag (:7361)", () => {
	const { a, game } = scene({ inParty: 1 });
	a.Modified[IE.IE_AVATARREMOVAL] = 1;
	a.performAttack(7);
	assert.equal(a.Timers.lastAttack, 0, "no stamp: the gate is above the stamping ones");
	assert.equal(game.partyAttack, false, "and above the InParty write");
});

test("a party member raises the party flag even when the attack then bails on a missing target (:7363–7368, :7401)", () => {
	const { a, game } = scene({ inParty: 1, lastTarget: 0 });
	a.performAttack(7);
	assert.equal(game.partyAttack, true, "the flag is set before the target gates");
	assert.equal(a.Timers.lastAttack, 0, "and nothing is stamped");
});

test("an ineligible actor returns without a stamp; an out-of-attacks one stamps (:7394, :7373)", () => {
	const stopped = scene();
	stopped.a.shouldStopAttack = () => true;
	stopped.a.performAttack(7);
	assert.equal(stopped.a.Timers.lastAttack, 0, "ShouldStopAttack does not stamp");
	const empty = scene();
	empty.a.attackcount = 0;
	empty.a.performAttack(7);
	assert.equal(empty.a.Timers.lastAttack, 7, "attackcount 0 stamps lastAttack");
});

test("a missing target id and an id the area cannot resolve both return silently (:7401–7409)", () => {
	for (const [lastTarget, areaTarget, why] of [
		[0, true, "no LastTarget"],
		[9, false, "the area has no such actor"],
	]) {
		const { a, attackedBy } = scene({ lastTarget, areaTarget });
		a.performAttack(7);
		assert.equal(a.Timers.lastAttack, 0, why);
		assert.equal(attackedBy(), 0, `${why}: AttackedBy is never called`);
	}
});

test("a non-party attacker flags the party once the target is valid, and calls AttackedBy (:7411–7421)", () => {
	const { a, game, attackedBy } = scene({ inParty: 0 });
	a.performAttack(7);
	assert.equal(game.partyAttack, true, "an extended-party target sets PartyAttack");
	assert.equal(attackedBy(), 1, "AttackedBy runs before the details gate");
});

test("a berserk attacker stamps CHECKFORBERSERK = 3 before the details gate (:7419–7421)", () => {
	const { a } = scene({ state: IE.STATE_BERSERK });
	a.performAttack(7);
	assert.equal(a.BaseStats[IE.IE_CHECKFORBERSERK], 3);
	// and a calm attacker leaves it alone
	const calm = scene({ state: 0 });
	calm.a.performAttack(7);
	assert.equal(calm.a.BaseStats[IE.IE_CHECKFORBERSERK], 0);
});
