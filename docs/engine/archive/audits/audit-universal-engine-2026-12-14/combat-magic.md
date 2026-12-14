# Combat and magic — supporting report, universal-engine review 2026-12-14

## Scope and method

**Scope.** Attack resolution, saving throws, the effect pipeline, opcode coverage, spellbook
and learning, wild surge, casting time and disruption, projectiles, and the IWD2/PST
dispatch arms — i.e. `core/Effect.js`, `EffectQueue.js`, `EffectQueueFactory.js`,
`plugins/FXOpcodes/handlers.js`, `plugins/IWDOpcodes/IWDOpcodes.js`,
`plugins/PSTOpcodes/PSTOpcodes.js`, `core/Scriptable/CombatInfo.js`, `core/Spell.js`,
`Spellbook.js`, `core/Scriptable/Actor.js` (attack/damage/saves/level/XP paths),
`core/Item.js`, `Inventory.js`, `core/Projectile.js`, and the ledger/doc claims that cover
them.

**Method.** Docs first (`mechanics/combat/*.md`, `mechanics/magic/*.md`,
`mechanics/items/equipment-effects.md`), then the port, then the oracle
(`_blobs_/gemrb-master/gemrb/…`) read function by function. Where a doc asserts a number I
re-derived it from the file it names. Read-only; no suite was run (five sibling reviewers
share the machine). Cheap probes only: `grep`, `sed`, and four `node -e` set comparisons
over the C++ `EffectDesc` tables vs the three JS builders.

**Coverage sampled (not exhaustive).** `CombatInfo.cpp` in full; `Actor::GetCombatDetails`,
`GetToHit`, `GetTHAbilityBonus`, `GetProficiencyBonus`, `GetDefense`, `GetCriticalType`,
`GetStars`, `SetBaseAPRandAB`, `TouchAttack`, the attack roll, `Actor::Damage` head,
`Actor::Resurrect`, `ConcentrationCheck`, `LearnSpell`, `GetSavingThrow` / `RollSaves`
(both arms), `Spell::GetEffectBlock`, `Scriptable::CastSpell{,Point}`, `SpellCast`,
`CheckWildSurge`, `HandleHardcodedSurge`, `Item::GetEffectBlock`; `EffectQueue.cpp`'s
`ApplyEffect`, `CheckLevel`, `CheckResistances`, `CheckMagicResistance`, `CheckSaves`,
`check_type`, `WeaponImmunity`, `SumDamageReduction`, `AddAllEffects`,
`RemoveAllEffects(resref, timing)`, the six timing tables; all 375 `FXOpcodes.cpp`
`EffectDesc` rows by name+handler+flag class; `fx_damage`, `fx_set_hasted_state`,
`fx_cast_spell`, `fx_apply_effect`, `fx_remove_effects`, `fx_protection_opcode`,
`Community::RaiseDead`-family handlers.

**Headline.** No P0/P1/P2 defect was found in the sampled paths. The two files that carry
most of this scope (`handlers.js`, 256 KB; `EffectQueue.js`, 2 258 lines) survive
line-by-line comparison against `FXOpcodes.cpp` and `EffectQueue.cpp`, including their
upstream quirks (the `fx.Resource`-not-`SourceRef` decrementing bounce test, the
`HAS_KAPUTZ`/`locals` split in `Resurrect`, the `ieByte` truncation in opcode 321, the
`ieByte`-vs-`ieWord` masking asymmetry between `IsLive`/`TriggeredEffect` and
`NeedPrepare`/`IsEquipped`). What follows are four documenting/contract findings, one of
which is a count that the page's own pinning test now contradicts.

## Findings

| id      | severity | subsystem - port location                                                                         | oracle cite                                           | finding                                                                                                                                       | evidence                                                                                                                  |
| ------- | -------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| UE-CB-1 | P4       | magic docs - `docs/engine/mechanics/magic/effects.md:623–628`, `docs/engine/decisions.md:96`      | `docs/tests/magic/effects.coverage.test.js:145–173`   | Opcode-coverage counts on the page (and restated in `decisions.md`) no longer match the test that is supposed to pin them.                    | Page: 350 / 345 / 298, gap of **four** ids incl. `296`; test asserts 351 / 346 / 302, gap of **three** (`312, 317, 361`). |
| UE-CB-2 | P4       | ledger - `port-manifest.json:1247–1256` (FX/EffectQueue/Actor::Damage), `:1214–1216` (Projectile) | rule 7 (`AGENTS.md`), `effects.md:590–604`            | Two `in-progress` rows describe code that no longer exists and omit work that has landed; one row's note is contradicted by a grep.           | `grep -rn "opcode unported" packages/engine/src` → 0 hits; `RULES_3ED` saves live at `Actor.js:3299–3400`.                |
| UE-CB-3 | P4       | `plugins/FXOpcodes/handlers.js:5848–5867`                                                         | `FXOpcodes.cpp` (no counterpart — port-only contract) | The documented `ctx` contract lists four members that nothing supplies and nothing reads; a future handler copying it reads 0/false silently. | `grep -n "getActiveClass\|getClassMask\|idAllegiance" packages/engine/src/boot.js` → 0 hits; no handler reads them.       |
| UE-CB-4 | P4       | `core/Scriptable/Actor.js:3300–3304, 3389–3400`                                                   | `Actor.cpp:3314–3319` (`assert(fx)`)                  | The 3ed save path silently substitutes a DC-10 save for a missing effect where upstream's contract is `assert(fx)`; deviation unmarked.       | `getSavingThrow` 3ed arm guards every `fx` access with `fx ? … : 0`; no log, no `decisions.md` row.                       |

### UE-CB-1 - Opcode-coverage counts on `effects.md` contradict their own pinning test

**What upstream/current data says.** Not an oracle question: this is the port's own
measurement. `docs/tests/magic/effects.coverage.test.js` is the file the page names as the
measurement ("The measurement is `effects.coverage.test.js`…"), and it asserts:

```js
test("351 of the 354 ids are exercised by some fixture; three are not", () => {
  assert.equal(byName, 346, …);
  assert.equal(byId, 302, …);
  assert.equal(either.length, 351);
  assert.deepEqual(… , ["312:*Crash*", "317:State:Haste2", "361:CastSpellOnCriticalMiss"], …);
});
test("248 of the 354 ids are named on a mechanics page; 106 are not", () => {
  assert.equal(byName, 126, …);
  assert.equal(byId, 224, …);
  assert.equal(undocumented.length, 106);
});
```

**What the port's docs say.** `effects.md:623–626`:

> - **Tests**: **350** of the 354 ids have a fixture that names the handler (345) or the id
>   (298). The four that do not: `296 Protection:Animation`, `312 *Crash*`, `317 State:Haste2`,
>   `361 CastSpellOnCriticalMiss`.
> - **Docs**: **248** are named on a mechanics page — 124 through their descriptor name, 221
>   through their id.

and `decisions.md:96`:

> … **350** are named by a fixture, **4 are not** (296, 312, 317, 361), 224 are named by a
> mechanics page and **130** are implemented, dispatched and never described …

**Impact.** Three separate drifts, all in the same paragraph pair:

1. `350 / 345 / 298` → `351 / 346 / 302`; the honest gap list is three ids, not four. A
   fixture for **296** landed (`docs/tests/magic/effects.colour.test.js` and
   `effects.colour.bg2ee.test.js` both spell `Protection:Animation`), and the prose gaps
   were not moved with it — even though the same page ends by saying the counts are pinned
   "so adding a sentence about an opcode is a deliberate two-line change".
2. `124 / 221` → `126 / 224`.
3. `decisions.md:96`'s "**130** … never described" disagrees with both the page's own
   **106** and the test's `undocumented.length === 106`.

The practical cost is a reviewer trap: a later round re-deriving "which opcodes lack a
fixture" gets `296` as a false positive, and a reader trusting `decisions.md` believes 24
more ids are undocumented than are.

**Suggested fix.** Update the two bullets on `effects.md:623–628` to 351 / 346 / 302 and the
three-id gap (`312:*Crash*`, `317:State:Haste2`, `361:CastSpellOnCriticalMiss`), and the
`124`→`126`, `221`→`224` pair; fix `decisions.md:96` to `351`, `3 (312, 317, 361)`, `106`.
Do **not** edit the test — its numbers are the measurement.

**Pinning test idea.** The counts are already pinned in the test and the page is not checked
against them, which is why they drifted. Add a `docs/tests/magic/effects.coverage.test.js`
assertion that reads `docs/engine/mechanics/magic/effects.md` and
`docs/engine/decisions.md` and requires the literals `351`, `346`, `302`, `126`, `224`, `106`
plus the absence of `296 Protection:Animation` from the gap sentence — the same shape
`opcode-census.split.test.js` already uses to stop two pages drifting apart.

### UE-CB-2 - Two `in-progress` ledger rows describe code that no longer exists

**What upstream does.** Nothing to do with the oracle: rule 7 requires the split ledger to
ride the code.

**What the port says.** `port-manifest.json:1247–1256`, round 243, `status: in-progress`,
note:

> … damageActor port of `Actor::Damage` incl. HandleDamageTypeMods; **others log 'opcode
> unported'; `RULES_3ED`/saves/IWD2 omitted** …

and `:1214–1216` (Projectile), also `in-progress`, while its own note says "Remaining work
is display-side only".

**Evidence.** `grep -rn "opcode unported" packages/engine/src` returns **0** hits; the only
"no handler" path is `EffectQueue.js:1212–1225`, which reports an unbound _descriptor_ once
per opcode (`"Opcode {} has no handler in this port"`), and there are none for BG2:EE
because all 375 FX names are registered (verified below). The `RULES_3ED` save stack is
present and dispatch-gated: `Actor.js:3299–3400` (fortitude poison bonuses, `trapsave.2da`,
aura of courage, drow/halfling race, monk clear-mind, mage school kit bit, animal taming,
`ROLL22`/`ROLL23`) and `EffectQueue.js:1450–1555` (`iwd2fx` modifier split, evasion,
improved evasion). Both are pinned by `r2268-physical-damage-reduction`,
`r2254-effect-saving-throws` and `r2255-spell-defenses` in `port-manifest.done.json`.

Likewise `Projectile.js` is 2 399 lines with `DoStep`/`payload`/`CheckTrigger`/
`getNextExplosionState`/`BURNING_DOWN`, `PTF_TIMELESS` and `IsFreezed` gates, and it _runs_:
`GlobalTimer.js:233,241` → `Map.updateProjectiles` (`Map.js:3473`) and
`Scriptable.createProjectile` (`Scriptable.js:1443–1518`) spawn real projectiles.

**Impact.** A reader of `port-manifest.json` is told two of the most load-bearing combat/
magic subsystems are unfinished and that IWD2 saves are omitted. Both statements are false
today, and a stale `in-progress` row is exactly the artefact rule 7 forbids (status lives in
one place and must ride the code).

**Suggested fix.** Rewrite the FX row's note to the current state (all 375 names bound, the
`RULES_3ED`/`IWD2` save arm landed r2254–r2255) and either promote it to
`port-manifest.done.json` or re-aim it at the genuinely open half — the 106 undescribed ids
(UE-CB-1) and the 4-fixture gap. Move Projectile to `done` with a note that display-side
playback (BAM/trail/VVC/screen shake) is host seams under rule 5.

**Pinning test idea.** `scripts/check-ledger.mjs` (or the existing ledger gate) already
validates row shape; add a lint that rejects a manifest note containing a quoted diagnostic
string that appears nowhere in `packages/engine/src` (it would have caught `opcode
unported`).

### UE-CB-3 - `buildFxOpcodes` advertises four `ctx` members that nothing supplies or reads

**What upstream does.** `FXOpcodes.cpp` reaches `core->`, `gamedata->` and `GameScript::`
directly; there is no injected context, so there is no upstream counterpart to compare.

**What the port does.** `handlers.js:5848–5854` documents the contract:

```js
 * buildFxOpcodes(ctx) — the EffectDesc registration table for this batch.
 * ctx: { hasFeature, roll, getSpellAbilityDie, resolveEffect, getMonkLevel,
 *        inCutSceneMode, powerWordStunIwd2, idAllegiance,
 *        getActiveClass, getClassMask, useAsLibrary, resurrect,
 *        getSpecialHealAmount, getCasterObject }.
```

and `:5863–5866` seeds `powerWordStunIwd2: null`, `idAllegiance: () => false`,
`getActiveClass: () => 0`, `getClassMask: () => 0`.

**Evidence.** `grep -n "getActiveClass\|getClassMask\|idAllegiance" packages/engine/src/boot.js`
→ **0 hits**; `grep` over `handlers.js`/`IWDOpcodes.js`/`PSTOpcodes.js` for
`ctx.<name>` / `c.<name>` → **0** reads. `powerWordStunIwd2` is only named in a boot comment
(`boot.js:3325`) that refers to a "delegate drop"; the real IWD2 arm is the module-level
`powerWordStunIwd2` function called directly at `handlers.js:5564`.

**Impact.** Today: dead code, no behaviour. Tomorrow: a handler written against the
documented contract reads `0`/`false` and fails silently — the exact failure class waves 9,
10, 14 and 16 spent themselves on (`w9-SCRIPTABLE-*`, `W10-SCR-*`, `wave-14 S4-04`,
`W16-S3-01`). Two of these names are _also_ the ones the C++ code answers through
`Actor::GetActiveClass`/`GetClassMask`, so a future port of an opcode that needs them will
copy the name and get a stub.

**Suggested fix.** Delete `idAllegiance`, `getActiveClass`, `getClassMask`,
`powerWordStunIwd2` from the comment and the defaults, or fill them
(`(actor) => actor.getActiveClass()` / `(actor) => actor.getClassMask()`, the same
"the default IS the law" pattern the `Actor.svc()` literal already uses at
`Actor.js:3115–3128`).

**Pinning test idea.** A test that reads the `ctx:` doc-comment, extracts the member list and
asserts each name is either in the seeded default **and** read by at least one handler, or in
`boot.js`. That is a static scan in the style of `scripts/check-script-call-arity.mjs`.

### UE-CB-4 - The 3ed saving throw tolerates a missing effect where upstream asserts

**What upstream does** (`Actor.cpp:3314–3319`):

```cpp
int roll = ret;
int save = GetStat(savingThrows[type]);
ret = roll + save + modifier;
assert(fx);
int spellLevel = fx->SpellLevel;
int saveBonus = fx->SavingThrowBonus;
int saveDC = 10 + spellLevel + saveBonus;
```

`fx` is dereferenced unconditionally: on the 2nd-edition arm the `fx && sfx` / `pstflags && fx`
guards admit a null effect, but the 3ed arm's contract is non-null, enforced by `assert`.

**What the port does** (`Actor.js:3300–3304`, `:3389–3400`): every `fx` access is
optional-chained — `const spellLevel = fx ? fx.SpellLevel | 0 : 0;`,
`const saveBonus = fx ? fx.SavingThrowBonus | 0 : 0;`, `if (stat === … && fx && fx.Opcode === 25)`,
`fx.PrimaryType === 4` etc. A null `fx` therefore produces a **DC 10** save with none of the
race/feat/aura/paladin terms, silently, with no log and no `decisions.md` entry.

**Reachability.** One in-tree caller passes no effect: `Actor.js:4154`
(`if (!attacker.getSavingThrow(0, -4))`, upstream `Actor.cpp:7736`) inside `modifyDamage`'s
Guardian Mantle branch. That branch is gated on `IE_IMMUNITY & IMM_GUARDIAN`
(`0x80000000`), which only PST's Guardian Mantle sets, so on a 3ed game it is unreachable
with shipped data. I could not construct another null-`fx` 3ed call from the shipped
scripts.

**Impact.** P4 rather than anything higher because the reachable path is PST-content-gated,
but it is still (a) an unmarked deviation from the oracle (rule 1) and (b) a silent
substitution where upstream's contract is a hard failure (rule 12). A mod or a future
`IMM_GUARDIAN`-carrying effect on IWD2 would turn every such save into a DC-10 roll that
almost always passes.

**Suggested fix.** Either mark it (`// Port addition: upstream asserts fx; a script path can
reach here without one, so log and use the empty-effect default`) with a `decisions.md`
entry, or log at ERROR when `!fx` on the 3ed arm and keep the DC-10 behaviour.

**Pinning test idea.** `actor-saves.test.js` case: 3ed actor, `getSavingThrow(2, 0)` with no
`fx`, assert the returned result and that a log line at ERROR level was emitted (the harness
already spies the logger for `checkMagicResistance`'s ROLL16 case).

## Verified clean

Each item was checked against the oracle file/line named; "clean" means the port's mechanism,
argument order, integer-width truncations and early-return order match.

- **`core/Scriptable/CombatInfo.js` — 1:1 with `CombatInfo.cpp`/`.h`.** The `third` latch,
  `SetBonusInternal`'s three `mod` arms including the 3ed opposite-sign cancel-out
  (`tmp > current` / `abs` tie-break), `RefreshTotal` order, the `HandleFxBonus` permanent→
  natural/base vs temporary→generic/fx split with `ReverseToHit` negation, and the default
  parameter values (`mod = 1`, i.e. _flat_, not cumulative — `CombatInfo.h:34–40,85–92`).
  `SetGenericBonus`'s `cumulative = true` (the only stacking AC bonus) is the one asymmetric
  default and it is preserved.
- **Attack resolution end to end.** `getCombatDetails` vs `Actor.cpp:6985–7060` (weapon
  header, launcher bonuses, dual-wield left/right damage stats, `PROFS_MASK`, the Tenser/
  magic-slot proficiency override, `wspecial` columns 1 and 2, racial enemy, `clasthac`
  kit+class pair, `ModalFeat::POWERATTACK`, PST `STATE_CRIT_ENH`);
  `getToHit` vs `:7070–7159` including the `attacknum--` for the off hand, the
  `WEAPON_STYLEMASK` arms, `target->weaponInfo[usedLeftHand]` (attacker's hand index — the
  upstream quirk, reproduced), `MeleePenalty` difference, `BonusAgainstCreature`, the 3ed
  close-quarter −4/−4, the `ReverseToHit` early return that skips the rapid-shot cascade, and
  the rapid-shot `attacknum` fix-up; `GetTHAbilityBonus` vs `:7162–7212` including the
  finesse non-cumulativity and the `ModalFeat` EXPERTISE/POWERATTACK subtraction;
  `GetProficiencyBonus` vs `:6890–7000` including `dwmods.2da`'s BASE/AMBIDEXTERITY/
  2WFIGHTING/SIMPLEWEAPONS columns keyed by `WEAPON_LEFTHAND`, the ranger light-armour
  override, and `style = 1000 * stars + proficiency`. The roll comparison
  (`resolveNonCriticalAttack`, `Actor.js:1289–1300`) preserves upstream's order exactly:
  immobile first, then `roll == 1`, then the strict `>`.
- **`WEAPON_*` and `UI_*` and `WSTC` bit values** match `Actor.h:245–256,169–174,225–227`
  verbatim (`LEFTHAND 16`, `FINESSE 256`, `BYPASS 0x10000`, …).
- **`getDefense`** vs `Actor.cpp:7219–7318`: per-damage-type AC stats with signed narrowing,
  the `PIERCINGMISSILE`/`CRUSHINGMISSILE` 3ed-only arm, single-weapon vs sword-and-shield
  style AC, the `WEAPON_BYPASS` deflection-vs-armor/shield split under `ReverseToHit`,
  attacker-invisible dex stripping (uncanny-dodge `0x100` on 3ed, backstab multiplier on
  2ed), self-invisible `+4`, PST dead truce / NTOKEN, `ACVsCreatureType`.
- **Saving throws.** `SAVING_THROWS` order vector is `13,12,9,10,11` (`ie_stats.js:240–244`),
  matching `Actor.cpp:3277`; `RollSaves` draws only when `IF_USEDSAVE` is set and clears it;
  `getSavingThrow`'s 2ed arm ordering (die + modifier + luck → `AdjustSaveVsSchool` → PST
  `Morte_Taunt` for `spin101` except opcode 45 → `>=` compare → rate-limited feedback that
  updates `prevType`/`prevRoll` even on failure); `EffectQueue.checkSaves` matches
  `EffectQueue.cpp:994–1076` including `BonusForParam2(SpellResistance)`,
  `BonusAgainstCreature(ACVsCreatureType)`, the caster's `SpellFocus` subtraction, the
  specialist ±, the IWD `IWD_REST_SPAWNS` druid fire/electricity +2, the _ordered_ 5-bit
  loop that stops at the first success, and `iwd2fx`'s `bonus - saveBonus` re-split.
- **Effect pipeline.** `Effect.js`'s `equals`, `hasDuration`, `persistent` (incl. the
  `gameTime + 1` ABSOLUTE exemption and `Variable:StoreLocalVariable`) and
  `prepareDuration`'s `(Duration ? Duration*tps : 1) + gameTime` match `Effect.cpp:125–185`.
  All six timing tables and their _three different_ masking rules match
  `EffectQueue.cpp:251–305`: `fx_relative`/`fx_prepared`/`fx_removable`/`fx_equipped` take
  the full mode word, `fx_live`/`fx_triggered` truncate through `ieByte`, out-of-range
  returns are `false`/`Invalid`/**`true`** respectively. `applyEffect` matches `:1127–1320`
  gate for gate (JUST_EXPIRED short-circuit, `MAX_EFFECTS = 512` —
  `EffectQueue.h:194` — stat-based probability with the `ieWord` truncation, resistance
  before `SF_HOSTILE`/`AttackedBy`, `NeedPrepare` + PST tick durations, the delay-type
  switch, the `EFFECT_NO_ACTOR` targetless log, the `Protection:String` suppression, TobEx
  `SF_LIMIT_EFFECT_STACKING`, and the result switch's INSTANT_PERMANENT→JUST_EXPIRED rule).
  `CheckResistances`, `check_type` (all 18 gates in upstream order, including the
  `FX_NO_RESIST_BYPASS_BOUNCE` exemptions and the `fx.Resource`-not-`SourceRef` decrementing
  bounce quirk), `WeaponImmunity`, `SumDamageReduction`, `AddAllEffects` (one d100 per
  block, `RollSaves` before the loop, ABORT→`FX_NOT_APPLIED`) and
  `RemoveAllEffects(resref, timing)` with opcode 321's `ieByte` truncation are all faithful.
  Note: `EffectQueue.js:46` imports `error as logError`, so the two "FATAL" branches do
  throw as their comments claim — the comment is correct, not (as I first suspected) a
  contradiction.
- **Opcode reachability — independently re-derived, clean.** Set comparison of
  `EffectDesc("…")` names in `FXOpcodes.cpp` / `IWDOpcodes.cpp` / `PSTOpcodes.cpp` against
  `makeEffectDesc("…")` in the three builders: FX **375/375**, IWD **113/113**, PST
  **25/25**, zero extra, and the only "missing" rows are the two upstream itself comments
  out (`Cure:ImprovedInvisible`, `FXOpcodes.cpp:496`; `PreventAISlowDown`,
  `IWDOpcodes.cpp:260`) — matching `effects.md:590–604` and the archived OPS-1.
  **No stub behind a name:** for every row where the oracle binds a _specific_ function, the
  port binds a specific function too (0 rows bind the generic no-op against a real oracle
  handler); the only generic-bound rows are ones the oracle itself binds to
  `fx_generic_effect` (`ACVsCreatureType`, and `ChangeCritical`/`CastSpellOnCriticalHit`,
  `FXOpcodes.cpp:454,458`). A size heuristic (oracle body ≥ 30 lines while the port's is
  < ⅓ of it) flags **0** FX rows, **0** IWD rows and **1** PST row — `MultipleVVC`, where
  the oracle's 38 lines are 24 live lines plus a large `/* … */` block; the port's 7 lines
  are the live body. Verification target for a future round: the same heuristic at a looser
  threshold.
- **`EFFECT_*` flag word.** `DICED` = `{CurrentHPModifier, Damage, MaximumHPModifier}`,
  `NO_ACTOR`, `TAMING`, `SPECIAL_UNDO`, `NO_LEVEL_CHECK` sets all agree name-for-name with
  `EffectQueue.h:145–154`; `EFFECT_FLAGS`'s numeric values match that enum exactly.
- **`Spell::GetEffectBlock`** (`Spell.js:337–456`) vs `Spell.cpp:189–300`: simplified-
  duration header 0, the PST friendly flag, `SourceFlags = Flags | SF_HOSTILE` for the
  damage opcode, `CasterID` set early for `check_type`, the SONG duration-opcode quirk
  (`IE_SPELL_TYPE_SONG` = 3 = psion), `Duration = Duration * factor / 100` as an `ieDword`
  wrap, `FX_TARGET_UNKNOWN → PRESET`, `OverrideTarget` on the `EFFECT_PRESET_TARGET` bit,
  SELF → `selfqueue`+`applyEffectQueue`, else `fxqueue` with the carried projectile.
- **`Scriptable::CastSpell{,Point}`, `SpellCast`, `CheckWildSurge`,
  `HandleHardcodedSurge`** vs `Scriptable.cpp:1264–1598`: aura cooldown, `CanCast` refusal
  with stance reset, `LastSpellTarget` limited to ACTOR/CONTAINER/DOOR, the invisibility cure
  only for `target != this`, `casting_time = Clamp(casting_time - MENTALSPEED, 0, 10)` with
  the `CastingSpeedModifier` cap, `duration = casting_time * round_size / 10`, the casting
  glow (skipped for `AVATARREMOVAL`/instant), `WMLevelMod = 0`, `FORCESURGE == 1` removal,
  the surge d100/`SURGEMOD`/`FORCESURGE` gate, the `SF_HLA | SF_TRIGGER` and
  `ContainsTamingOpcode` exclusions, the `ChaosShield` avert with `DecreaseParam1OfEffect`,
  and all nine hardcoded surge formats (`+`, 0–8) including the case-3 reroll loop that
  saves/restores `ICE_FORCESURGE` and `WMLevelMod` and re-reads `SpellResRef` after each
  `CastSpellEnd`. The `count` loop is data-bounded in upstream and identical here (rule 21:
  port upstream's bound).
- **`Actor::Damage` head** (`Actor.js:4252–4400`) vs `Actor.cpp:4296–4420`: `REALLYDIED`,
  `AVATARREMOVAL`/`DNJ_BIRD` immunity, `pstflags`-only crits, `HAS_EE_EFFECTS`-gated special
  flags, the three `modtype` arms with their integer widths, Eye of the Mage, mirror image
  (poison bypass, `LuckyRoll(1, n+1) != 1`, `DecreaseParam1OfEffect`), the difficulty
  modifier keyed on the **hitter's** EA, and Tortoise Shell with `SHELL1`/`SHELL2`/`SHELLB`.
- **`Actor::Resurrect`** vs `Actor.cpp:5455–5508`: `IF_FROMGAME` retention, `GEN_HUMANOID`,
  `STATE_DEAD`/`AVATARREMOVAL` clears, morale 10, HP 1, `EMERGE`, and both death-variable
  arms (`HAS_KAPUTZ` kaputz decrement vs `locals` zeroing, with the `APP_DEATHVAR` gate and
  the truncation logs).
- **`ConcentrationCheck`** vs `Actor.cpp:11582–11619` (3ed gate, `SPECF_DRIVEN`,
  `GA_NO_*` mask without `GA_NO_LOS`, d20 + Concentration + Combat Casting +4 vs
  `15 + SpellLevel`, ROLL3/ROLL4/ROLL5 in-party split); **`LearnSpell`** vs
  `Actor.cpp:6405–6477` (innate auto-memo, `gameDifficulty > Normal` chance roll,
  specialist ±15 on the `1 << (school + 5)` kit bit, `GetIntelligenceBonus` threshold,
  `GetBookMask` default, GotAbility/GotSong/GotSpell, `XP_LEARNSPELL` + `SX_DIVIDE`);
  **`GetStars`** (`PROFS_MASK`, `STYLE_STAR_MAX`), **`SetBaseAPRandAB`** and its monk
  special case, **`TouchAttack`**, **`GetCriticalType`**, **`getArmorSkillPenalty`**,
  **`getArmorFailure`**, **`ApplyFeats`/`ApplyExtraSettings` at `SetMap`**.
- **Projectiles are real, not instant.** `core/Projectile.js` (2 399 lines) carries
  `ProjectileState` (`NEW…EXPIRED`), `DoStep`, `payload`, `lineTarget`, `nextTarget`,
  `checkTrigger`, `getNextExplosionState`, `BURNING_DOWN`, `PEF_LINE`/`PEF_BOUNCE`/
  `PEF_CURVE`, `FailedIDS`, `touchAttack`, `ApplyDefault`, `PTF_TIMELESS` and the
  `IsFreezed` gate. It is driven from the frame timer (`GlobalTimer.js:233,241` →
  `Map.updateProjectiles`, `Map.js:3473–3481`) and spawned from the real cast path
  (`Scriptable.js:1443–1518` `createProjectile`, `Interface.js:2922`,
  `Actor.js:10409,10885,10930`, `AREImporter.js:586`, `IWDOpcodes.js:906`,
  `handlers.js:4329`). Effects therefore travel; they do not land at the caster.
- **Engine purity (rules 4/6/14).** `grep` for `document`/`window`/`navigator`/
  `localStorage`/`require(`/`process.`/`node:` over the nine in-scope engine files → only a
  comment mentioning "per process" (`Actor.js:193`).
- **Generic engine (rule 15).** No BG2-only hard-coding found in `EffectQueue.js`,
  `Actor.js`, `Spellbook.js`, `Inventory.js`: every per-game difference is a
  `hasFeature(GFFlags.…)` dispatch (`RULES_3ED`, `HAS_EE_EFFECTS`, `FIXED_MORALE_OPCODE`,
  `IWD2_SCRIPTNAME`, `SELECTIVE_MAGIC_RES`, `SAVE_FOR_HALF`, `HAS_KAPUTZ`,
  `IWD_REST_SPAWNS`, `AREA_OVERRIDE`, `ENHANCED_EFFECTS`) or a table read. `third`,
  `iwd2fx` and `pstflags` reach the queue through `Actor.svc()`
  (`Actor.js:3034–3200`) rather than a global.
- **Boot wiring of the seams these paths need.** `Actor.svc()`'s defaults are the actor's
  own law (`isDualWielding`, `getWeapon`, `getStars`, `getWeaponStyleBonus`, `getSubRace`,
  `getMonkLevel`, `hasFeat`, `isInvisibleTo`, …), and `boot.js` supplies
  `classesiwd2` (`:4519`), `castingStat` (`:4489`), the six `Interface.cpp:2915–2922`
  item-type queries including `getArmorPenalty`/`getShieldPenalty`
  (`boot.js:5893–5905`), `getCasterObject` (`:3207`), `addHitterTrigger` (`:3209`),
  `inCutSceneMode`, `getSpellAbilityDie` (`:5342`), `getResRefFrom2DA` (`:5337`),
  `checkVariable`/`partyHasItem` (`:5645–5650`), and all three opcode builders registered
  after the context is filled (`:5468–5470`, with the ordering rationale in the comment).
- **`Item::GetEffectBlock`** (`Item.js:365–431`) vs `Item.cpp:42–110`: the `ITEM_CASTERLEVEL`
  misc rule (not a constant), `RechargeFlags` for ability blocks, `FX_TARGET_PRESET`
  override, SELF block only when self is an actor, the PST pulsating-weapon glow, and
  copies-not-aliases into the queue.

## Unverified / needs data

- **`effects.md`'s remaining two literals.** I verified 351/346/302/126/224/106 only by
  reading the test's assertions, not by re-running `coverage()`. If the test itself is
  currently red (e.g. because `296` acquired a fixture but the _id_ half moved), UE-CB-1's
  direction could be the reverse. Settling it needs
  `npm run mem:guard -- --limit 4G --label magic-cov -- node --test docs/tests/magic/effects.coverage.test.js`
  — deliberately not run here.
- **`opcode-census.md`'s census numbers** (4515 records, 293 used opcodes, the 32-id tail,
  257 `—` rows, 75-id / 882-record intersection). They are pinned by
  `opcode-census.test.js` / `opcode-census.split.test.js` on a real BG2:EE install; I did
  not re-derive them and there is no cheap way to without loading the KEY.
- **IWD2 and PST _play_ parity.** The dispatch arms are present, gated and named, and
  `IWDOpcodes`/`PSTOpcodes` bodies match their oracles in the sampled rows
  (`fx_multiple_vvc`, `fx_overlay`, `fx_power_word_stun`, `fx_damage_bonus_modifier`'s
  `IWD2_SCRIPTNAME` split, `fx_set_hasted_state`'s `IE_IMPROVEDHASTE` cramming). What I
  could **not** establish is whether the IWD2 _stats_ those handlers read are populated by
  the CRE importer for a 3E creature, nor whether `feats.2da`/`dwmods.2da`/`trapsave.2da`
  rows resolve on the installed IWD2:EE data. Settling it needs a boot of IWD2:EE with a
  probe that dumps one creature's `IE_FEATS`, `IE_CLASSLEVELSUM`, `IE_IMPROVEDHASTE` and a
  reflex save vs a trap — or the `GRB_TEST_DATA=1` iwd2 profile suites.
- **`Actor::Damage`'s tail** (`Actor.cpp:4420–4586`: the −19 HP / type-dependent chunk
  threshold, `CheckOnDeath` hand-off, `PlayDamageAnimation`, the delayed-HP hack) — I read
  the head and `checkOnDeath`'s head only. Not sampled deeply enough to call clean.
- **`Inventory.equipItem`/`unequipItem` ordering** (question 8). I confirmed the
  `addSlotEffects → Item.getEffectBlock` path exists and matches, but I did not walk the
  full equip/unequip sequence against `Inventory.cpp:1000–1200`, nor the kit/racial bonus
  ordering.
- **CIT-1's per-file cite drift.** `found-issues.md:308` measures 58 overlap-free cites in
  `FXOpcodes`, 54 in `Actor`, 24 in `EffectQueue`, 13 in `Inventory`. Every cite I
  spot-checked in those files resolved to the correct upstream line (`3565`, `7332`,
  `5372`, `8197`, `1548`, `4741`, `6985`, `7070`, `7219`, `991`), so the metric is picking
  up sub-rule and borrowed-law cites rather than wrong ones. To settle it properly:
  `node scripts/port-depth.mjs --all --cite-outside` and triage the FX list.

## Recommended fix order

1. **UE-CB-1** — cheapest and highest confusion cost: a reviewer re-deriving the fixture gap
   files `296 Protection:Animation` as a real gap, and `decisions.md` overstates
   undocumented ids by 24. Two paragraphs, then add the page-vs-test cross-check so it
   cannot drift again.
2. **UE-CB-2** — rewrite the two ledger rows. A false `in-progress` on the effect pipeline and
   on projectiles misdirects the next round's effort more than any code defect here would.
3. **UE-CB-3** — delete or fill the four dead `ctx` members; this is the one item that could
   become a P2 the moment someone ports an opcode against the documented contract.
4. **UE-CB-4** — mark or log the null-`fx` 3ed save; small, but it is the only unmarked
   behavioural deviation I found in the scope, and rule 1 wants it on the record.

Nothing in this scope justifies touching the oracle-ported logic itself: on the paths I
sampled it is the most faithful subsystem I have reviewed in this tree.
