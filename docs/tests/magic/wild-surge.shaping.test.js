// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/wild-surge.md §"WildSurgeSpellMods (Actor.h:228–236) + WSTC":
// where the surge mods are actually consumed. The page used to call this "the SpellCast
// spell-shaping"; the oracle applies them in `Scriptable::ModifyProjectile` (Scriptable.cpp:696–795),
// which `CreateProjectile` calls when it has fetched the projectile (`:848`) — `SpellCast`
// (`:1346–1414`) never sees `wildSurgeMods`. Port: `modifyProjectile`
// (`core/Scriptable/Scriptable.js:1353`), called from `createProjectile` at `:1502`.
// The spans this file reads, in the oracle:
//  - `:765–768`  saving_throw_mod is added to every feature of the header;
//  - `:789–794`  projectile_speed_mod scales `pro->Speed`, with the `speed ? speed : 1` floor
//                (the C++ guards the scale with `if (caster->wildSurgeMods.projectile_speed_mod)`
//                and floors a zero result to 1; the port multiplies first, truncates, then floors).
// The refetch arms (target_change_type 1/2/3 and projectile_id) are not driven here: they go
// through `Spell::GetProjectile` and a projectile factory, which is a scene of its own. The arms
// pinned below need nothing but the spell copy, so a regression in them is what this file catches.
import assert from "node:assert/strict";
import test from "node:test";
import { Scriptable } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";

/** A caster carrying surge mods, with the header the shaping reads. */
function shaping({ savingThrow = 0, speed = 0 } = {}) {
	const caster = new Scriptable({});
	caster.SpellHeader = 0;
	caster.wildSurgeMods = {
		num_castings: 0,
		num_wildrolls: 0,
		projectile_id: 0,
		target_change_type: 0,
		target_type: 0,
		projectile_speed_mod: speed,
		saving_throw_mod: savingThrow,
	};
	const spl = {
		ext_headers: [
			{
				ProjectileAnimation: 7,
				features: [{ SavingThrowBonus: 0 }, { SavingThrowBonus: -2 }],
			},
		],
	};
	return { caster, spl, pro: { Speed: 50 } };
}

test("saving_throw_mod is added to every feature, in ModifyProjectile (Scriptable.cpp:765–768)", () => {
	const { caster, spl, pro } = shaping({ savingThrow: 3 });
	const out = caster.modifyProjectile(pro, spl, 0, 1);
	assert.equal(out, pro, "no refetch arm ran, so the same projectile comes back");
	assert.deepEqual(
		spl.ext_headers[0].features.map((fx) => fx.SavingThrowBonus),
		[3, 1],
		"0 + 3 and -2 + 3 — the bonus is a delta, not a set",
	);
	assert.equal(spl.ext_headers[0].ProjectileAnimation, 7, "and the projectile id is untouched");
});

test("projectile_speed_mod is a percentage of the fetched speed, floored at one (Scriptable.cpp:789–794)", () => {
	const half = shaping({ speed: 50 });
	assert.equal(half.caster.modifyProjectile(half.pro, half.spl, 0, 1).Speed, 25, "50 % of 50");
	const slow = shaping({ speed: 1 });
	slow.pro.Speed = 1;
	// 1 × 1 / 100 truncates to 0, and the oracle's `if (!pro->Speed) pro->Speed = 1` lifts it.
	assert.equal(slow.caster.modifyProjectile(slow.pro, slow.spl, 0, 1).Speed, 1, "the floor");
	const none = shaping({ speed: 0 });
	assert.equal(
		none.caster.modifyProjectile(none.pro, none.spl, 0, 1).Speed,
		50,
		"a zero modifier is 'no change', not 'stop the projectile'",
	);
});
