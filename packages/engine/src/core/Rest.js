// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Game.cpp
// Purpose: Selection and targeting of spells cast during party rest.
// Readiness: 81% (partial)
// Priority: wave 5
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { IE } from "../includes/ie_stats.js";
import { SpecialSpell } from "./GameData.js";

/** CastOnRestHealingAmount (Game.cpp:2014–2024). */
function estimateHealing(caster, spell) {
	const level = caster.getAnyActiveCasterLevel(); // Game.cpp:2019
	return spell.amount + (spell.bonus_limit > 0 ? Math.min(level, spell.bonus_limit) : 0);
}

/** CastOnRest (Game.cpp:2027–2134) — verified, unit-tested (r1596-rest-castonrest.test.js). Cast delivery is injected until the direct casting pipeline lands. */
export function castOnRest(game, data, cast) {
	const spells = data?.getSpecialSpells?.() ?? [];
	if (!spells.length) return false;

	const size = game.getPartySize(true);
	const targets = [];
	for (let slot = 1; slot <= size; slot++) {
		const actor = game.findPC(slot);
		if (!actor) continue;
		const needed = (actor.getStat(IE.IE_MAXHITPOINTS) - actor.getStat(IE.IE_HITPOINTS)) | 0;
		targets.push({ actor, needed });
	}
	if (!targets.length) return false;
	const sortTargets = () => targets.sort((a, b) => a.needed - b.needed);
	const injured = () => targets.at(-1).needed > 0;
	sortTargets();

	const healing = [];
	const other = [];
	for (let index = spells.length - 1; index >= 0; index--) {
		const spell = spells[index];
		if (!(spell.flags & SpecialSpell.Rest)) continue;
		for (let slot = size - 1; slot >= 0; slot--) {
			const caster = game.getPC(slot, true);
			const book = caster && (caster.spellbook ?? caster.services.spellbook);
			if (!book) continue;
			const amount = estimateHealing(caster, spell);
			const ref = spell.resref;
			if (spell.flags & SpecialSpell.HealAll) {
				while (injured() && book.haveSpell(ref, 0)) {
					// DirectlyCastSpell is void upstream (Scriptable.cpp:1241) and CastOnRest
					// never checks a result — the estimate is applied unconditionally (:2057–2062)
					cast(caster, caster, ref, 0, true, true);
					for (const target of targets) target.needed -= amount;
				}
				sortTargets();
			} else if (book.haveSpell(ref, 0)) {
				for (let type = 0; type < book.getTypes(); type++) {
					const count = book.countSpells(ref, type, 0);
					if (!count) continue;
					(amount > 0 ? healing : other).push({ caster, ref, amount, count });
					break;
				}
			}
		}
	}
	healing.sort((a, b) => a.amount - b.amount);
	while (healing.length && injured()) {
		const spell = healing.at(-1);
		const target = targets.at(-1);
		// Game.cpp:2107–2109 — void cast, then amount-- and hpneeded -= amounthealed unconditionally
		cast(spell.caster, target.actor, spell.ref, 0, true, true);
		target.needed -= spell.amount;
		if (!--spell.count) healing.pop();
		sortTargets();
	}
	let next = 0;
	while (other.length) {
		const spell = other.at(-1);
		cast(spell.caster, targets[next].actor, spell.ref, 0, true, true);
		if (!--spell.count) other.pop();
		next = (next + 1) % targets.length;
	}
	return injured();
}
