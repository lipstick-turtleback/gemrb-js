// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Game.cpp
// Purpose: Selection and targeting of spells cast during party rest.
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SpecialSpell } from "./GameData.js";
import { HS_DEPLETE } from "./Spellbook.js";

/** MissingHP (upstream f58734dea). */
export function missingHP(actor) {
	return (actor.getStat(IE.IE_MAXHITPOINTS) - actor.getStat(IE.IE_HITPOINTS)) | 0;
}

/** CastOnRestHealingAmount (Game.cpp:2043–2053). */
function estimateHealing(caster, spell) {
	const level = caster.getAnyActiveCasterLevel(); // Game.cpp:2048
	return spell.amount + (spell.bonus_limit > 0 ? Math.min(level, spell.bonus_limit) : 0);
}

/** How many copies of `ref` the book holds (the count `CountSpells` reports for its book
 * type, Game.cpp:2143–2149) — the HealAll arm's cast budget (wave-14 S3-01). */
function bookCopies(book, ref) {
	let copies = 0;
	for (let type = 0; type < book.getTypes(); type++) copies += book.countSpells(ref, type, 0);
	return copies;
}

/**
 * CastOnRest (Game.cpp:2075–2218) — verified, unit-tested (r1596-rest-castonrest.test.js).
 * `cast(caster, target, ref, …)` lets the spells arrive after the rest. With `applyNow(caster, target,
 * ref)` they heal at once and the hit points really missing decide, for a rest until healed (upstream
 * f58734dea; RESTDEAD-1).
 */
export function castOnRest(game, data, cast, applyNow = null) {
	const spells = data?.getSpecialSpells?.() ?? [];
	if (!spells.length) return false;

	const size = game.getPartySize(true);
	const targets = [];
	for (let slot = 0; slot < size; slot++) {
		// the dead can't be healed, so don't wait for them
		const actor = game.getPC(slot, true);
		if (actor) targets.push({ actor, needed: missingHP(actor) });
	}
	if (!targets.length) return false;
	const sortTargets = () => targets.sort((a, b) => a.needed - b.needed);
	const injured = () => targets.at(-1).needed > 0;
	/** ApplyRestSpell (Game.cpp:2061–2071): false if the spell didn't help. */
	const applyRestSpell = (caster, target, ref) => {
		applyNow(caster, target.actor, ref);
		const before = target.needed;
		target.needed = missingHP(target.actor);
		return target.needed < before;
	};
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
				// (Game.cpp:2103–2124). A heal estimate of 0 lowers nobody's `hpneeded`, and a
				// cast seam that does not deplete would spin forever on that row — the copies
				// are the count the else branch reads anyway, and stopping there is the same
				// law (wave-14 S3-01, rule 21).
				const copies = bookCopies(book, ref);
				let castCount = 0;
				while (injured() && book.haveSpell(ref, 0) && castCount < copies) {
					castCount++;
					if (applyNow) {
						book.haveSpell(ref, HS_DEPLETE);
						const helped = targets.filter((target) => applyRestSpell(caster, target, ref)).length;
						sortTargets();
						if (!helped) break;
						continue;
					}
					// DirectlyCastSpell is void upstream (Scriptable.cpp:1244) and CastOnRest
					// never checks a result — the estimate is applied unconditionally (:2057–2062)
					cast(caster, caster, ref, 0, true, true);
					for (const target of targets) target.needed -= amount;
				}
				if (!applyNow && injured() && book.haveSpell(ref, 0)) {
					// Only reachable when the cast seam did not spend the copy; the bound kept
					// the rest finite, so say why the row stopped healing (rule 12).
					Log(
						LogLevel.WARNING,
						"Rest",
						"CastOnRest: stopping the HealAll arm for {} after {} casts — the cast seam left the memorized copies unspent (Game.cpp:2103–2124)",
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
	// Every pass spends a copy or gives the most injured up, so this ends.
	while (applyNow && healing.length && injured()) {
		// if a spell doesn't help, try the weaker ones before giving others a turn
		const target = targets.at(-1);
		let helped = false;
		for (let index = healing.length - 1; index >= 0 && !helped; index--) {
			const spell = healing[index];
			// sorcerers could have used up the slots for another spell
			const book = spell.caster.spellbook ?? spell.caster.services.spellbook;
			const available = book.haveSpell(spell.ref, HS_DEPLETE);
			helped = available && applyRestSpell(spell.caster, target, spell.ref);
			if (!--spell.count || !available) healing.splice(index, 1);
		}
		if (!helped) target.needed = 0;
		// some spells heal their caster instead
		for (const other of targets) if (other.needed > 0) other.needed = missingHP(other.actor);
		sortTargets();
	}
	while (!applyNow && healing.length && injured()) {
		const spell = healing.at(-1);
		const target = targets.at(-1);
		// Game.cpp:2186–2188 — void cast, then amount-- and hpneeded -= amounthealed unconditionally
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
	if (applyNow) {
		for (const target of targets) target.needed = missingHP(target.actor);
		sortTargets();
	}
	return injured();
}
