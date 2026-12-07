// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Game.cpp
// Purpose: Selection and targeting of spells cast during party rest.
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { IE } from "../includes/ie_stats.js";
import { SpecialSpell } from "./GameData.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";

/** CastOnRestHealingAmount (Game.cpp:2014–2024). */
function estimateHealing(caster, spell) {
	const level = caster.getAnyActiveCasterLevel(); // Game.cpp:2019
	return spell.amount + (spell.bonus_limit > 0 ? Math.min(level, spell.bonus_limit) : 0);
}

/** How many copies of `ref` the book holds (the count `CountSpells` reports for its book
 * type, Game.cpp:2084–2090) — the HealAll arm's cast budget (wave-14 S3-01). */
function bookCopies(book, ref) {
	let copies = 0;
	for (let type = 0; type < book.getTypes(); type++) copies += book.countSpells(ref, type, 0);
	return copies;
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
				// The loop's progress bound: `DirectlyCastSpell` spends one memorized copy per
				// cast upstream, so `HaveSpell` goes false after at most this many casts
				// (Game.cpp:2055–2066). A heal estimate of 0 lowers nobody's `hpneeded`, and a
				// cast seam that does not deplete would spin forever on that row — the copies
				// are the count the else branch reads anyway, and stopping there is the same
				// law (wave-14 S3-01, rule 21).
				const copies = bookCopies(book, ref);
				let castCount = 0;
				while (injured() && book.haveSpell(ref, 0) && castCount < copies) {
					castCount++;
					// DirectlyCastSpell is void upstream (Scriptable.cpp:1241) and CastOnRest
					// never checks a result — the estimate is applied unconditionally (:2057–2062)
					cast(caster, caster, ref, 0, true, true);
					for (const target of targets) target.needed -= amount;
				}
				if (injured() && book.haveSpell(ref, 0)) {
					// Only reachable when the cast seam did not spend the copy; the bound kept
					// the rest finite, so say why the row stopped healing (rule 12).
					Log(
						LogLevel.WARNING,
						"Rest",
						"CastOnRest: stopping the HealAll arm for {} after {} casts — the cast seam left the memorized copies unspent (Game.cpp:2055–2066)",
						ref,
						castCount,
					);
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
