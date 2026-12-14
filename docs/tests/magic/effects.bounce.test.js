// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §5 "Eight opcodes derived from the shipped data" (the
// bounce row, second batch): 0xc5 `Bounce:Projectile` is the only bounce opcode whose handler does
// nothing but set a stat bit, and the bit alone bounces nothing.
// Oracle spans:
//  - `fx_bounce_projectile` FXOpcodes.cpp:5800–5805 — `STAT_BIT_OR_PCF(IE_BOUNCE, BNC_PROJECTILE)`,
//    FX_APPLIED, and (unlike 0xc6/0xc7/0xc8/0xca at :5809/:5817/:5825/:5843) no portrait icon.
//  - the decision: `check_type`'s bounce limb EffectQueue.cpp:891–893 requires **both**
//    `(bounce & BNC_PROJECTILE)` and a live `Bounce:Projectile` whose Parameter2 is the incoming
//    projectile id; `return -1` (bounced) is distinct from `0` (resisted) — :2276–2312.
//  - the consequence: `Projectile::GetTarget` Projectile.cpp:340–380 re-points the projectile at
//    its **caster** on -1, and gives up when the caster is gone. There is no target list.
// Numbers are literals: BNC_PROJECTILE 1 / IE_BOUNCE 253 (EffectQueue.h:49, ie_stats.h:559),
// MOD_BITOR 9 (Actor.h:71), FX_NO_RESIST_BYPASS_BOUNCE 4 (Effect.h:54).
import assert from "node:assert/strict";
import test from "node:test";
import {
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESIST,
	FX_RESULT,
	IE,
	Projectile,
} from "../../../packages/engine/src/index.js";

const BNC_PROJECTILE = 1; // EffectQueue.h:49
const MOD_BITOR = 9; // Actor.h:71
const IDS = { "Bounce:Projectile": 0xc5, "Bounce:SpellLevel": 0xc7, Damage: 12 };

/** A target that records stat writes and icon calls. */
const actor = (bounce = 0) => {
	const calls = { newStat: [], icon: [] };
	const q = queue();
	return {
		calls,
		fxqueue: q,
		Modified: {},
		getStat: (stat) => (stat === IE.IE_BOUNCE ? bounce : 0),
		newStat: (stat, value, type) => calls.newStat.push([stat, value, type]),
		addPortraitIcon: (icon) => calls.icon.push(icon),
	};
};

/** A real queue whose effect names resolve through the BG2:EE ids above. */
function queue(effects = []) {
	const q = new EffectQueue({
		resolveEffect: (ref) => (ref?.opcode >= 0 ? ref.opcode : IDS[ref?.name]),
		getGameTime: () => 0,
	});
	for (const fx of effects) q.effects.push(fx);
	return q;
}

/** An incoming effect: projectile 33, level 3, from SPWI112. */
function incoming({ projectile = 33, resistance = 0 } = {}) {
	return Object.assign(new Effect(), {
		Opcode: IDS.Damage,
		Projectile: projectile,
		Power: 3,
		SourceRef: "SPWI112",
		Resistance: resistance,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
}

/** A live `Bounce:Projectile` record whose Parameter2 is `projectile`. */
function bounceRecord(projectile) {
	return Object.assign(new Effect(), {
		Opcode: IDS["Bounce:Projectile"],
		Parameter2: projectile,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
}

const table = () => new Map(buildFxOpcodes().map((d) => [d.name, d.fn]));

test("Bounce:Projectile sets the stat bit and no icon; its sibling sets both", () => {
	const h = table();
	const target = actor();
	assert.equal(h.get("Bounce:Projectile")(null, target, new Effect()), FX_RESULT.APPLIED);
	assert.deepEqual(target.calls.newStat, [[IE.IE_BOUNCE, BNC_PROJECTILE, MOD_BITOR]]);
	assert.deepEqual(target.calls.icon, [], "0xc5 draws no icon (FXOpcodes.cpp:5800–5805)");
	// Control: Bounce:SpellLevel is the same bit-or plus the icon (:5817–5822).
	const sibling = actor();
	h.get("Bounce:SpellLevel")(null, sibling, new Effect());
	assert.equal(sibling.calls.newStat[0][0], IE.IE_BOUNCE);
	assert.deepEqual(sibling.calls.icon, [67], "PI::BOUNCE2 is 67 (opcode_params.h:240)");
});

test("the bit alone bounces nothing: the matching record is the other half", () => {
	const caster = { id: "caster" };
	const withRecord = (projectile, bounce = BNC_PROJECTILE) => {
		const target = actor(bounce);
		if (projectile !== null) target.fxqueue.effects.push(bounceRecord(projectile));
		const attack = queue([incoming()]);
		attack.services.getCasterObject = () => caster;
		return attack.checkType(target, attack.effects[0]);
	};
	assert.equal(withRecord(33), -1, "bit + a Bounce:Projectile(33) record → bounced");
	assert.equal(withRecord(34), 1, "a record for another projectile id does not bounce");
	assert.equal(withRecord(null), 1, "the stat bit with no record never bounces");
	assert.equal(
		withRecord(33, 0),
		1,
		"a record without the bit never bounces (the handler is what sets it)",
	);
	// The bypass bit and self-casting both short-circuit the whole bounce arm.
	const bypass = (() => {
		const target = actor();
		target.fxqueue.effects.push(bounceRecord(33));
		const attack = queue([incoming({ resistance: FX_RESIST.NO_RESIST_BYPASS_BOUNCE })]);
		return attack.checkType(target, attack.effects[0]);
	})();
	assert.equal(bypass, 1, "FX_NO_RESIST_BYPASS_BOUNCE (4) skips every bounce check");
	const selfCast = (() => {
		const target = actor();
		target.fxqueue.effects.push(bounceRecord(33));
		const attack = queue([incoming()]);
		const me = { id: "self" };
		attack.services.getCasterObject = () => me;
		return attack.checkType({ ...target, fxqueue: target.fxqueue, self: me }, attack.effects[0]);
	})();
	assert.equal(selfCast, 1, "a caster never bounces its own spell");
});

test("a bounced projectile is re-pointed at its caster, not re-listed", () => {
	const target = actor(BNC_PROJECTILE);
	target.fxqueue.effects.push(bounceRecord(33));
	const casters = new Map([
		[9, { getGlobalID: () => 9, name: "caster" }],
		[
			7,
			{
				getGlobalID: () => 7,
				name: "target",
				fxqueue: target.fxqueue,
				getStat: target.getStat,
				Modified: {},
			},
		],
	]);
	const area = { getActorByGlobalID: (id) => casters.get(id) ?? null };
	const proj = new Projectile({ area, services: {} });
	proj.Target = 7;
	proj.Caster = 9;
	const attack = queue([incoming()]);
	attack.setOwner(casters.get(9));
	proj.effects = attack;
	const got = proj.getTarget();
	assert.equal(got, casters.get(9), "GetTarget returns the caster on -1 (Projectile.cpp:362–369)");
	assert.equal(proj.Target, 9, "and re-points Target at the caster's global id");
	// No caster in the area: the projectile has no target at all.
	const orphan = new Projectile({ area, services: {} });
	orphan.Target = 7;
	orphan.Caster = 12;
	orphan.effects = attack;
	assert.equal(orphan.getTarget(), null);
});
