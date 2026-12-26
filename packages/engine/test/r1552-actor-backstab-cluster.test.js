// r1552 — verify GetSneakAttackDamage/GetBackstabDamage in Actor.js against upstream
// Actor.cpp:9706–9768 and :9770–9818. NOTE: the fail gate at :9728 is literally
// `!DISABLEBACKSTAB && !weaponImmunity && !dodgy` — pinned as written, along with the
// uncanny-dodge level clear (:9726) and the ToBEx ALWAYSBACKSTAB bits (1 = ignore both,
// 2 = invis, 4 = position).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { FT } from "../src/core/DisplayMessage.js";
import { Feat } from "../src/includes/ie_feats.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { Actor, IE } from "../src/index.js";

const STATE_INVIS = 0x1000;

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	a.svc = () => ({ stateInvisible: STATE_INVIS, displaymsg: services.displaymsg });
	a.luckyRoll = (m, s) => m * s; // max roll for determinism
	a.isBehind = () => false;
	a.hasSpellState = () => false;
	a.hasFeat = () => false;
	return a;
}

function mkTarget(over = {}) {
	return {
		Modified: {},
		immobile: () => false,
		getStat: (id) => (id === IE.IE_UNCANNY_DODGE ? 0 : id === IE.IE_CLASSLEVELSUM ? 10 : 0),
		...over,
	};
}

const canBeSnuck = () => {
	const t = mkTarget();
	t.Modified[IE.IE_DISABLEBACKSTAB] = 1;
	return t;
};

test("r1552: GetSneakAttackDamage — gates then mult×6, feats, uncanny dodge (:9706–9768)", () => {
	const wi = { backstabbing: true };
	const services = { hasFeedback: () => false };

	// gate: not invisible, no always, target mobile, not behind → 0, multiplier untouched
	let a = mkActor(services, { [IE.IE_STATE_ID]: 0, [IE.IE_ALWAYSBACKSTAB]: 0 });
	let r = a.getSneakAttackDamage(mkTarget(), wi, 3, false);
	assert.deepEqual(r, { damage: 0, multiplier: 3 }, "gate fails → 0 (:9718–9721)");

	// invisible + target DISABLEBACKSTAB set → lands, mult*6
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(canBeSnuck(), wi, 3, false);
	assert.deepEqual(r, { damage: 18, multiplier: 3 }, "luckyRoll(mult,6) tail (:9763–9764)");

	// target immobile passes the gate even when visible (fail gate still needs DISABLEBACKSTAB)
	const imm = mkTarget({ immobile: () => true });
	imm.Modified[IE.IE_DISABLEBACKSTAB] = 1;
	a = mkActor(services, { [IE.IE_STATE_ID]: 0 });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(imm, wi, 2, false);
	assert.equal(r.damage, 12, "target->Immobile() passes the gate (:9720)");

	// flanking passes the gate
	a = mkActor(services, { [IE.IE_STATE_ID]: 0 });
	a.isBehind = () => true;
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(canBeSnuck(), wi, 2, false);
	assert.equal(r.damage, 12, "IsBehind passes the gate (:9720)");

	// fail gate literal law: no DISABLEBACKSTAB + no immunity + not dodgy → 0 + BackstabFail
	const msgs = [];
	const fbServices = {
		hasFeedback: (f) => f === FT.COMBAT,
		displaymsg: {
			displayConstantString: (...args) => msgs.push(["const", ...args]),
			displayConstantStringValue: (...args) => msgs.push(["value", ...args]),
		},
	};
	a = mkActor(fbServices, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(mkTarget(), wi, 3, false);
	assert.equal(r.damage, 0, "!DISABLEBACKSTAB && !immunity && !dodgy → 0 (:9728)");
	assert.equal(msgs.length, 1);
	assert.equal(msgs[0][0], "const", "BackstabFail constant string (:9729–9730)");

	// weaponImmunity=true skips the fail gate → lands
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(mkTarget(), wi, 3, true);
	assert.equal(r.damage, 18, "weaponImmunity → fail gate skipped (:9728)");

	// uncanny dodge literal law: dodgy(0x200) uncleared while attacker < target+4 → lands;
	// attacker >= target+4 clears dodgy → fail gate blocks
	const dodgeTarget = mkTarget();
	dodgeTarget.getStat = (id) =>
		id === IE.IE_UNCANNY_DODGE ? 0x200 : id === IE.IE_CLASSLEVELSUM ? 10 : 0;
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS, [IE.IE_CLASSLEVELSUM]: 12 });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(dodgeTarget, wi, 3, false);
	assert.equal(r.damage, 18, "dodgy uncleared (12 < 10+4) → gate skipped, lands (:9724–9728)");
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS, [IE.IE_CLASSLEVELSUM]: 14 });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(dodgeTarget, wi, 3, false);
	assert.equal(
		r.damage,
		0,
		"dodgy cleared at attacker >= target+4 (14 >= 14) → blocked (:9726–9728)",
	);

	// wi not backstabbing → 0
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.BackstabResRef = "";
	r = a.getSneakAttackDamage(canBeSnuck(), { backstabbing: false }, 3, false);
	assert.equal(r.damage, 0, "weapon unsuitable → 0 (:9733–9737)");

	// hamstring: mult -2, roll, BackstabResRef + cripstr applied with the reduced mult
	const applied = [];
	const f2 = { hasFeedback: () => false, applySpell: (...args) => applied.push(args) };
	a = mkActor(f2, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.BackstabResRef = "BSRES";
	a.hasSpellState = (s) => s === OpcodeParams.SS_HAMSTRING;
	a.hasFeat = (f) => f === Feat.CripplingStrike;
	r = a.getSneakAttackDamage(canBeSnuck(), wi, 5, false);
	assert.deepEqual(
		r,
		{ damage: 18, multiplier: 3 },
		"hamstring: mult 5-2=3, roll 3d6 (:9743–9747)",
	);
	assert.deepEqual(
		applied.map((x) => [x[0], x[2], x[3]]),
		[
			["BSRES", a, 3],
			["cripstr", a, 3],
		],
		"BackstabResRef then cripstr applied with reduced mult (:9751–9756)",
	);
	assert.equal(a.BackstabResRef, "", "BackstabResRef reset (:9752)");
});

test("BSD-2: Crippling Strike applies after a sneak-attack payload clears (Actor.cpp:9739–9756)", () => {
	const applied = [];
	const a = mkActor(
		{ applySpell: (resref, _target, _source, power) => applied.push([resref, power]) },
		{ [IE.IE_STATE_ID]: STATE_INVIS },
	);
	a.hasFeat = (f) => f === Feat.CripplingStrike;
	const target = canBeSnuck();
	const weapon = { backstabbing: true };

	a.getSneakAttackDamage(target, weapon, 5, false);
	assert.equal(applied.length, 0, "the initial star suppresses both spell applications");

	a.BackstabResRef = "BSRES";
	a.getSneakAttackDamage(target, weapon, 4, false);
	assert.equal(a.BackstabResRef, "");
	a.getSneakAttackDamage(target, weapon, 5, false);
	assert.deepEqual(applied, [
		["BSRES", 4],
		["cripstr", 4],
		["cripstr", 5],
	]);
});

test("r1552: GetBackstabDamage — always bits, behind gate, DISABLEBACKSTAB, multiplier (:9770–9818)", () => {
	const wi = { backstabbing: true };
	const services = { hasFeedback: () => false, hasFeature: (f) => f === GFFlags.PROPER_BACKSTAB };
	const target = mkTarget();

	// not invisible, always=0 → plain damage
	let a = mkActor(services, { [IE.IE_STATE_ID]: 0, [IE.IE_ALWAYSBACKSTAB]: 0 });
	assert.equal(
		a.getBackstabDamage(target, wi, 3, 10),
		10,
		"no invis, no always → unmodified (:9776–9777)",
	);

	// invisible but not behind with PROPER_BACKSTAB → unmodified
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS, [IE.IE_ALWAYSBACKSTAB]: 0 });
	assert.equal(
		a.getBackstabDamage(target, wi, 3, 10),
		10,
		"PROPER_BACKSTAB requires IsBehind (:9779–9783)",
	);

	// invisible + behind → multiplier × damage
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.isBehind = () => true;
	assert.equal(
		a.getBackstabDamage(target, wi, 3, 10),
		30,
		"wi.backstabbing → multiplier*damage (:9790)",
	);

	// ToBEx ALWAYSBACKSTAB bit 4 (position) + invisible, not behind → lands
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS, [IE.IE_ALWAYSBACKSTAB]: 4 });
	assert.equal(
		a.getBackstabDamage(target, wi, 2, 10),
		20,
		"always&4 bypasses the behind check (:9783)",
	);

	// bit 1 (ignore both), not invisible, not behind → lands
	a = mkActor(services, { [IE.IE_STATE_ID]: 0, [IE.IE_ALWAYSBACKSTAB]: 1 });
	assert.equal(
		a.getBackstabDamage(target, wi, 2, 10),
		20,
		"always&1 clears invis gate (:9777) and position gate (:9783)",
	);

	// bit 2 (invis only), not invisible, not behind → blocked at the position gate
	a = mkActor(services, { [IE.IE_STATE_ID]: 0, [IE.IE_ALWAYSBACKSTAB]: 2 });
	assert.equal(
		a.getBackstabDamage(target, wi, 2, 10),
		10,
		"always&2 clears only the invis gate (:9779–9783)",
	);

	// bits 2+4 (6), not invisible, not behind → gate1 passes on bit 2 (always&3), gate2 on bit 4 → lands
	a = mkActor(services, { [IE.IE_STATE_ID]: 0, [IE.IE_ALWAYSBACKSTAB]: 6 });
	assert.equal(
		a.getBackstabDamage(target, wi, 2, 10),
		20,
		"always&6: bit 2 clears the invis gate (:9777), bit 4 the position gate (:9783)",
	);

	// target DISABLEBACKSTAB → BackstabFail message, damage unmodified
	const msgs = [];
	const fb = {
		hasFeedback: (f) => f === FT.COMBAT,
		hasFeature: (f) => f === GFFlags.PROPER_BACKSTAB, // gate2 needs PROPER && behind to proceed
		displaymsg: { displayConstantString: (...x) => msgs.push(x) },
	};
	a = mkActor(fb, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.isBehind = () => true;
	const dis = mkTarget();
	dis.Modified[IE.IE_DISABLEBACKSTAB] = 1;
	assert.equal(
		a.getBackstabDamage(dis, wi, 3, 10),
		10,
		"DISABLEBACKSTAB → fail message, no multiplier (:9785–9788)",
	);
	assert.equal(msgs.length, 1);

	// weapon not backstabbing → unmodified
	a = mkActor(services, { [IE.IE_STATE_ID]: STATE_INVIS });
	a.isBehind = () => true;
	assert.equal(
		a.getBackstabDamage(target, { backstabbing: false }, 3, 10),
		10,
		"!wi.backstabbing → unmodified (:9789)",
	);
});
