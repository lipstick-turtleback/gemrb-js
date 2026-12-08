// Wave 18 W18-S4-03 — AddSpellInfo releases the spell reference GetSpell took.
//
// Upstream's one `FreeSpell` in `Spellbook` sits at the end of `AddSpellInfo`:
// `gamedata->GetSpell(spellname, true)` (Spellbook.cpp:1040) … build the `SpellExtHeader` …
// `gamedata->FreeSpell(spl, spellname, false)` (:1079). The port had the `getSpell` and no
// release, so every `generateSpellInfo()` (once per memorised spell, on every cast/refresh
// that clears the spellinfo cache) left the cache entry's refcount higher than it started.
// `RCCache.getResource` bumps on hit (Cache.h:41–51) and `decRef` evicts only at exactly 0
// (Cache.h:66–86), so a pinned entry never leaves the cache for the rest of the session.
//
// The law this pins is the refcount, not the call shape: after `generateSpellInfo()` a
// cached spell's refcount is back to its pre-call value, and the entry is still resident
// (`free = false` only drops the count). Wave 17 closed the same class in
// `core/Inventory.js` (`#releaseItem`, r2196); `Spellbook.js` was never swept.
//
// Upstream frees on the creating path only — its three early returns (`!spl`,
// `ext_headers.size() < 1`, and the `seh->count++` hit) leak the reference they just took.
// The port keeps that shape deliberately, so the second test pins the match rather than a
// "better" behaviour.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { RCCache } from "../src/core/Cache.js";
import { IE_SPELL_TYPE_WIZARD, Spellbook } from "../src/core/Spellbook.js";

/** A cache + the two seams boot supplies, wired to a real RCCache (Cache.h:41–86). */
function harness() {
	const cache = new RCCache((key) => String(key).toUpperCase());
	const spell = {
		Name: "SPWI112",
		SpellName: 42,
		SpellType: 1,
		SpellLevel: 1,
		ext_headers: [
			{
				RequiredLevel: 0,
				SpellForm: 1,
				memorisedIcon: "SPWI112B",
				Target: 2,
				TargetNumber: 1,
				Range: 10,
				ProjectileAnimation: 1,
				CastingTime: 4,
			},
		],
	};
	cache.setAt("SPWI112", spell); // refCount 1, like the loader's first insert
	const services = {
		// what boot supplies: gameData.getSpell(ref, silent) / gameData.freeSpell(spl, name, free)
		getSpell: (ref) => cache.getResource(ref),
		freeSpell: (_spl, ref, free) => cache.decRef(ref, free),
	};
	return { cache, spell, services };
}

function memorize(book, resref) {
	const sm = book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.memorizedSpells.push({ SpellResRef: resref, Flags: 1 });
}

test("generateSpellInfo leaves the spell cache refcount where it found it (Spellbook.cpp:1079)", () => {
	const { cache, services } = harness();
	const before = cache.refCount("SPWI112");
	assert.equal(before, 1, "the loaded spell is resident with the loader's first reference");

	const book = new Spellbook(services);
	memorize(book, "SPWI112");
	book.generateSpellInfo();

	assert.equal(book.spellinfo.length, 1, "the header was built (the law under test ran)");
	assert.equal(book.spellinfo[0].spellName, "SPWI112");
	assert.equal(
		cache.refCount("SPWI112"),
		before,
		"GetSpell's reference is released — the count must not grow",
	);
	assert.notEqual(cache.refCount("SPWI112"), -1, "free = false keeps the entry resident");
});

test("a hundred refreshes do not grow the refcount (the leak was cumulative)", () => {
	const { cache, services } = harness();
	const before = cache.refCount("SPWI112");
	const book = new Spellbook(services);
	memorize(book, "SPWI112");
	// Every cast/refresh that clears the spellinfo cache re-runs the whole pass.
	for (let i = 0; i < 100; i++) {
		book.clearSpellInfo();
		book.generateSpellInfo();
	}
	assert.equal(cache.refCount("SPWI112"), before, "100 passes, still one reference");
});

test("the release is the bag's own freeSpell when supplied, else its gameData twin", () => {
	// Limb 1: a bag carrying freeSpell (the twin of its getSpell).
	const first = harness();
	const own = [];
	const bookA = new Spellbook({
		getSpell: first.services.getSpell,
		freeSpell: (spl, ref, free) => {
			own.push([spl.Name, ref, free]);
			first.cache.decRef(ref, free);
		},
	});
	memorize(bookA, "SPWI112");
	bookA.generateSpellInfo();
	assert.deepEqual(own, [["SPWI112", "SPWI112", false]], "free = false, named by resref");

	// Limb 2: the actor bag's spelling (gameData.freeSpell), which is all boot carries today.
	const second = harness();
	const gameData = { freeSpell: second.services.freeSpell };
	const before = second.cache.refCount("SPWI112");
	const bookB = new Spellbook({ getSpell: second.services.getSpell, gameData });
	memorize(bookB, "SPWI112");
	bookB.generateSpellInfo();
	assert.equal(second.cache.refCount("SPWI112"), before, "the gameData limb releases too");
});

test("the count++ hit and the two early returns still leak, exactly as upstream does", () => {
	// Upstream's `seh->count++; return;` (Spellbook.cpp:1046–1049) returns *after*
	// GetSpell and before the one FreeSpell at :1079, so a second memorised slot of the
	// same spell costs one reference that nobody drops. Matching upstream is the law;
	// this pin exists so a later "cleanup" cannot silently diverge from it.
	const { cache, services } = harness();
	const book = new Spellbook(services);
	memorize(book, "SPWI112");
	memorize(book, "SPWI112");
	const before = cache.refCount("SPWI112");
	book.generateSpellInfo();
	assert.equal(book.spellinfo.length, 1, "one header, count 2");
	assert.equal(book.spellinfo[0].count, 2);
	assert.equal(
		cache.refCount("SPWI112"),
		before + 1,
		"the count++ path keeps its reference — upstream leaks this one",
	);
});
