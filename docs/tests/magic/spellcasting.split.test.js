// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spellcasting.md § "Script casting and impact" — the `Spell` /
// `Scriptable::SpellCast` split.
//   `SpellCast` fetches the cached record and immediately copies it:
//     `const Spell* splBase = gamedata->GetSpell(SpellResRef); Spell spl(*splBase);`
//   (Scriptable.cpp:1348–1349), releasing the cache reference only at the end (:1411).
//   It has to, because `Spell::GetEffectBlock` edits the record it is handed in place:
//     `Effect& fx = features->at(i)` then `fx.CasterLevel`, `fx.Duration`, `fx.Target`
//   (Spell.cpp:216–284; an unknown target is forced to PRESET at :265–270, and :318 does the
//   same for projectiles). Load once and cast twice without the copy and the second cast would
//   start from the record the first cast already rewrote.
// The observable law is therefore: a cast leaves the cached `Spell` byte-for-byte as it found it.
// Port: `#copySpell` (Scriptable.js:1098–1107) clones and frees; `spellCast` uses the clone.
// The duration arithmetic and the cap arm are pinned by `casting-time.test.js` and
// `spellcasting.cast.test.js`; this file pins only the split.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	Effect,
	EffectQueue,
	IE,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";

const FEATURE_TARGET_UNKNOWN = 0; // FX_TARGET_UNKNOWN (FXOpcodes.h)

/** One cached SPL with one casting-feature record, exactly as the cache hands it out. */
function cachedSpell() {
	const spl = new Spell();
	spl.SpellType = 1; // IE_SPL_WIZARD
	spl.ext_headers = [new SPLExtHeader()];
	spl.ext_headers[0].CastingTime = 4;
	spl.ext_headers[0].features = [];
	spl.CastingFeatureCount = 1;
	spl.casting_features = [
		Object.assign(new Effect(), {
			Opcode: 0, // AC — a handler exists, but the value does not matter here
			Target: FEATURE_TARGET_UNKNOWN,
			Duration: 0,
			Parameter1: 0,
			CasterLevel: 0,
		}),
	];
	return spl;
}

function caster(spl) {
	const actor = new Actor({
		game: { time: { round_size: 90 } },
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
		resolveEffect: () => -1,
		getCasterLevel: () => 6,
	});
	actor.Modified[IE.IE_AVATARREMOVAL] = 1; // skip the casting glow (Scriptable.cpp:1386)
	// the effect block is applied to the caster, so the actor needs a real queue to keep it
	actor.fxqueue = new EffectQueue({ roll: () => 0 });
	actor.SpellResRef = "TRACE";
	actor.spellbook = { haveSpell: () => true };
	return actor;
}

test("a cast leaves the cached record untouched, so a second cast starts from the same bytes", () => {
	const spl = cachedSpell();
	const actor = caster(spl);
	const first = actor.spellCast(false, null, 0);
	assert.equal(first, 36, "4 casting-time units at round_size 90 (Scriptable.cpp:1379)");
	assert.equal(
		spl.casting_features[0].Target,
		FEATURE_TARGET_UNKNOWN,
		"GetEffectBlock's UNKNOWN→PRESET rewrite (Spell.cpp:265–270) landed on the clone",
	);
	assert.equal(
		spl.casting_features[0].CasterLevel,
		0,
		"CasterLevel (:226) landed on the clone too",
	);
	const second = actor.spellCast(false, null, 0);
	assert.equal(second, first, "the second cast computes the same duration");
	assert.equal(
		spl.casting_features[0].Target,
		FEATURE_TARGET_UNKNOWN,
		"and the cache is still pristine after it",
	);
});

test("the copy is per cast: two casters sharing one cache entry do not see each other's rewrite", () => {
	const spl = cachedSpell();
	const one = caster(spl);
	const two = caster(spl);
	one.spellCast(false, null, 0);
	two.spellCast(false, null, 0);
	assert.equal(spl.casting_features[0].Target, FEATURE_TARGET_UNKNOWN);
	// a caller that deliberately edits the record still sees its own edit — the clone is the
	// engine's, not a view: mutating the cache before a cast changes what the cast applies.
	spl.casting_features[0].Target = 2; // FX_TARGET_SELF
	assert.equal(spl.casting_features[0].Target, 2, "the cache is live state, not frozen");
	one.spellCast(false, null, 0);
	assert.equal(spl.casting_features[0].Target, 2, "and the cast still keeps it as it found it");
});
