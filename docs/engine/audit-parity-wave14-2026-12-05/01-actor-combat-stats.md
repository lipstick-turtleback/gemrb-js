# S1 — Actor, combat and the stat core (wave 14, the dedicated second pass)

Date: 2026-12-05 · Branch `truthfulness-sweep` @ `12a4416d` (r1747) · Auditor: slice S1
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only)
Method: `grb-tmp/audit/wave14/BRIEF.md` §1–§5, `docs/engine/parity-recheck-plan.md` §2–§4.

**Depth statement up front.** This wave gave `Actor.js` the method-by-method pass wave 13
deferred. Mechanical coverage is now **complete in three dimensions** (see §4): 294/294
`Actor::` definitions have a same-named JS counterpart, 51/51 `post_change_functions` slots
match index-for-index, and the 256-entry `maximum_values` table matches value-for-value.
Function-level reading covers roughly a third of the 11 227 lines — every item the task named
(stats, clamping, signedness, NewStat/NewBase, RefreshEffects, the damage chain, saves, to-hit,
APR, XP, dual/multi class, death/chunking, animation state, PCF table) — but **not** the whole
file: `PerformAttack`'s 345-line body, `Draw`/`drawActorSprite`, the sound bank
(`PlayHitSound`/`PlaySwingSound`/`PlayExistenceSounds`/`getSoundFrom*`), `useItem`/`useItemPoint`,
`tryToHide`/`tryToHideIWD2`/`requiresUMD`, the memorisation accessors and `applyClab*` were
covered by the census and trap scans only and are marked `mechanical only` in §4.

---

## 1. Scope

| JS file (`packages/engine/src`)   | LOC    | Oracle counterpart                                                                                 | Oracle LOC     | Wave-13 row(s)             |
| --------------------------------- | ------ | -------------------------------------------------------------------------------------------------- | -------------- | -------------------------- |
| `core/Scriptable/Actor.js`        | 11 227 | `core/Scriptable/Actor.cpp` + `Actor.h`                                                            | 11 904 / 1 115 | S3-02, S3-03, S3-04, S3-09 |
| `core/Scriptable/Scriptable.js`   | 1 897  | `core/Scriptable/Scriptable.cpp` + `.h`                                                            | 1 687 / 420    | S3-07                      |
| `core/Scriptable/CombatInfo.js`   | 379    | `core/Scriptable/CombatInfo.cpp` + `CombatInfo.h`                                                  | 325 / 120      | S3-11                      |
| `core/Scriptable/PCStatStruct.js` | 391    | `core/Scriptable/PCStatStruct.cpp` + `.h`                                                          | 274 / —        | S3-12, S3-13               |
| `core/Scriptable/Selectable.js`   | 125    | `core/Scriptable/Selectable.cpp` + `.h`                                                            | 118 / —        | —                          |
| `core/Scriptable/OverHeadText.js` | 269    | `core/Scriptable/OverHeadText.cpp` + `.h`                                                          | 199 / —        | S3-06                      |
| `core/CombatDetails.js`           | 107    | **no core counterpart** — `plugins/GUIScript/GUIScript.cpp:12089–12179` (`GemRB.GetCombatDetails`) | 90             | —                          |

`CombatDetails.js` lives in `core/` but ports a _plugin_ function; its header states that and
the port is line-faithful (§5). No oracle file in this scope lacks a JS home and no JS file in
this scope lacks an oracle limb.

---

## 2. Verdict

**The combat/stat core is in far better shape than wave 13 could prove, and the defects that
remain are not in the arithmetic — they are in the seams and the cite layer.** Every
high-risk law named in the task was re-derived from `Actor.cpp` and matches branch for branch:
`GetStat`/`GetSafeStat`/`ClampStat`/`SetStat`/`SetBase`/`SetBaseNoPCF`/`SetBaseBit` (including
`stat_t`'s unsigned wrap and the `IE_SANCTUARY` no-clamp quirk), `NewStat`/`NewBase`'s ten
modifier arms (`Math.imul` + `>>> 0` reproduce the C `int`/`ieDword` wraps exactly),
`Damage` (all 30-odd limbs: Eye of the Mage, Mirror Image, the hitter-keyed difficulty mod,
Tortoise Shell, chunky-death marking, the stunning sleep, the cap/drain flags, innocent
reputation, morale thresholds, the HP write, the animation dispatch, autopause),
`ModifyDamage`/`HandleDamageTypeMods` (`damage*bonus/100.0` with the trunc cast — not an
integer divide), `GetDefense`, `GetToHit`, `GetProficiencyBonus`, `GetSavingThrow` (both the
2ed and the 3ed arm), `LuckyRoll`, `InitRound`, `GetNumberOfAttacks`, `BAB2APR`,
`AddExperience`, `GetActiveClass`, `Die`, `GetHit`, `UpdateActorState`, `pcf_hitpoint`,
`pcf_morale`/`pcf_morale_break`'s sign massage and the whole `post_change_functions`
indices. What breaks is narrower and of one shape: **a law that upstream keeps in a file-static
is read in the port as an instance field that nothing ever assigns**, so the method silently
becomes a no-op or a constant (S1-01, S1-02; a third instance — `dumpMaxValues` — is provably
dead upstream and is recorded under §5 instead). Three more rows are seams that are not the
actor's own law (S1-03, S1-04, S1-05), one is a dropped PST soak (S1-08), and 11 cites are still
wrong after r1719 (S1-06, S1-07). No P0 and no P1: nothing found here changes the BG2:EE boot
or a common combat result. **Fix verification: 9 of 9 wave-13 rows in scope have a correct fix;
8 of 9 pinning tests are adequate — S3-03's cite test pins a closed list of 26, which is exactly
why S1-06's five citations survived it.**

---

## 3. Findings

### S1-01 · P2 · BUG — `updateAnimationID` reads three upstream file-statics as instance fields, so it is a permanent no-op and the "sex change bumps the avatar" law never fires

- **Port location:** `packages/engine/src/core/Scriptable/Actor.js:10128–10150`
  (`updateAnimationID`): `:10130` `let newAnimID = this.avBase ?? 0;`, `:10131`
  `const curAnimID = derived ? this.getSafeStat(IE.IE_ANIMATION_ID) : (this.avBase ?? 0);`,
  `:10135` `for (const av of this.avPrefix ?? [])`, `:10146` `if (this.avStance !== -1 …)`.
- **Oracle:** `core/Scriptable/Actor.cpp:252–259` — `static int avBase, avStance;` /
  `static std::vector<avType> avPrefix;` — filled once by `InitActorTables`,
  `Actor.cpp:2251–2270` (`avBase = tm->QueryFieldSigned<int>(0, 0)`, the `avprefix.2da` rows
  into `avPrefix[i]` with `avtable`/`stat`), consumed at `Actor.cpp:11515–11545`
  (`stat_t newAnimID = avBase; … if (newAnimID == 0 || curAnimID < newAnimID || curAnimID >
newAnimID + 0x1000) return 1;`).
- **Evidence:** `grep -rn "avBase\|avPrefix\|avStance" --include=*.js packages/engine/src`
  returns exactly four hits — the four read sites above — with no constructor assignment, no
  boot pass and no service. The five `avprefix` hits elsewhere are the vendored data row
  (`data/unhardcoded/shared.js:98`), a doc comment and three error strings in
  `plugins/GUIScript/GUIScript.js:1752–1769`, i.e. nothing initialises the chain. With
  `avBase === undefined`, `newAnimID = 0`, and the first guard (`newAnimID === 0`) returns 1
  unconditionally: `IE_ANIMATION_ID` is never recomputed and `setStance(avStance)` never runs.
- **Why this is a _new_ row and not a wave-13 duplicate:** the _seam_ was fixed in r1636
  (`w9-SCRIPTABLE-3`: the `svc()` default now calls the actor's own method,
  `Actor.js:2974`), and r1636's own decision entry claims "the avatar bump … now happens". It
  cannot: the method it dispatches to is dead. The pinning test proves the gap —
  `packages/engine/test/r1636-scriptable-laws.test.js:64` **replaces** `a.updateAnimationID`
  with a stub before asserting it was called, so the real body is never exercised
  (**TEST-GAP**, same row).
- **Impact:** two live paths. (a) BG2:EE opcode 48 / _Girdle of Masculinity-Femininity_ changes
  `IE_SEX`; the RefreshEffects step at `:3756` calls `s.updateAnimationID(this, true)` and the
  avatar keeps the old sex's animation. (b) `GemRB.FillPlayerInfo`
  (`plugins/GUIScript/GUIScript.js:1763`) calls `actor.updateAnimationID(false)` for the
  chargen/portrait flow and switches on its `-1/-2/-3` error codes, which are now unreachable
  because the method always returns 1 — so the "rebuild the animation id (avprefix chain)" half
  of that binding is dead and its error reporting can never fire. Visible, narrow → P2.
- **Suggested fix:** make `avBase`/`avPrefix`/`avStance` module-level state in `Actor.js` with
  an exported `applyAvatarTables(tm)` (mirroring `applyDamageTable`/`applyMaximumValues`,
  `Actor.js:633–661`), call it from the `avatars.2da` pass in `boot.js`, and pin
  `updateAnimationID` itself (a real actor, `avBase = 0x6000`, one `avPrefix` row) rather than
  a stub.
- **Confidence:** high.

### S1-02 · P3 · BUG — `getSkillStat` reads `this.skillstats`, which nothing ever assigns, so it always returns −1

- **Port location:** `Actor.js:1782–1785`:
  `getSkillStat(skill) { if (!this.skillstats || skill >= this.skillstats.length) return -1; return this.skillstats[skill][0]; }`
- **Oracle:** `core/Scriptable/Actor.cpp:10391–10395` — `if (skill >= skillstats.size()) return -1;
return skillstats[skill][0];` against the file-static `skillstats` (`Actor.cpp:72–73`), loaded
  by `InitActorTables` from `skillsta.2da` (`Actor.cpp:2168–2190`).
- **Evidence:** the live table exists in the port as the module export `skillStatsTable`
  (`Actor.js:669`, filled by `boot.js:3544–3563`); `getSkill` (`Actor.js:6875–6894`) reads it
  correctly. `grep -rn "this\.skillstats" packages/engine/src` → only these two read lines; no
  assignment anywhere. So `getSkillStat(i) === -1` for every actor.
- **Consequence:** `plugins/IWDOpcodes/IWDOpcodes.js:2213–2216` walks
  `for (let i = 0; i < 32; i++) { const stat = target.getSkillStat(i); if (stat < 0) break; … }`
  and breaks on the first iteration — the IWD2 day-blindness/duergar skill penalty is never
  applied (IWD2-only, hence P3; it would be P1-shaped on the BG2 path).
- **Suggested fix:** `const skillstats = skillStatsTable;` exactly as `getSkill` does, then pin
  `getSkillStat` against a populated `skillStatsTable`.
- **Confidence:** high.

### S1-03 · P3 · BUG (latent) — `pcf_stat` asks a service key that does not exist, so an actor protected by `MinimumBaseStats` still dies when `DEATH_ON_ZERO_STAT` fires

- **Port location:** `Actor.js:10814–10826` (`pcf_stat`), the call at `:10820`:
  `!hasEffectWithParam?.(actor, "MinimumBaseStats", 1)`.
- **Oracle:** `Actor.cpp:1196–1207` — `if (core->HasFeature(GFFlags::DEATH_ON_ZERO_STAT) &&
!actor->fxqueue.HasEffectWithParam(fx_minimum_base_stats_ref, 1)) { actor->Die(nullptr); }`.
- **Evidence:** no `hasEffectWithParam` key exists in `Scriptable.svc()` (`Scriptable.js:340–371`),
  in `Actor.svc()` (`Actor.js:2898–3010`) or in `boot.js`'s `actorServices` — the
  `HasEffectWithParam` port lives on `EffectQueue` (`EffectQueue.js:487`). The `?.` therefore
  yields `undefined`, `!undefined` is `true`, and the immunity is ignored. `DEATH_ON_ZERO_STAT`
  is false on BG2 (`gemrb.ini`), so this is IWD2/PST-only.
- **Suggested fix:** `!actor.fxqueue?.hasEffectWithParam({ name: "MinimumBaseStats", opcode: -1 }, 1)`.
- **Confidence:** high (the missing key is mechanically proven; the reachability is IWD2-only).

### S1-04 · P3 · DEVIATION-UNDOCUMENTED — `Actor.svc()`'s `hasPlayerClass: () => false` is the one gate default that is not the actor's own law

- **Port location:** `Actor.js:2953` inside the `svc()` literal; the only consumer is the
  `RefreshEffects` step-8 gate at `Actor.js:3751`
  (`if (s.hasPlayerClass(this) && s.refreshPCStats) s.refreshPCStats(this);`).
- **Oracle:** `Actor.cpp:2808–2810` — `if (HasPlayerClass()) { RefreshPCStats(); }`, and
  `Actor::HasPlayerClass()` is `Actor.cpp:11742–11749` (the port's own method,
  `Actor.js:1823`).
- **Finding:** every neighbouring gate in the same literal delegates to the actor and says so in
  a comment — `getPaladinLevel: (actor) => actor.getPaladinLevel()`,
  `getBarbarianLevel: …`, `hasFeat: (actor, feat) => actor.hasFeat(feat)`,
  `isDualWielding: (actor) => actor.isDualWielding()`,
  `refreshPCStats: (actor) => actor.refreshPCStats?.()` (`:2951–2974`) — `hasPlayerClass` is the
  odd one out and takes no argument. **The live path is correct** (`boot.js:3027` injects
  `hasPlayerClass: (actor) => actor.hasPlayerClass()` and `...this.services` wins), but an Actor
  built with `{}` services — the shape used by nearly every unit test — silently skips
  `RefreshPCStats()` and therefore `RefreshHP()`: APR from weapons/proficiency, the difficulty
  luck bonus, CON regeneration, the thieving-skill bonuses and morale recovery
  (`Actor.js:8726–8837`, `8649`) are not exercised in the harness. That is how a real break in
  those laws could pass the gate.
- **Suggested fix:** `hasPlayerClass: (actor) => actor.hasPlayerClass()` (one line), plus a test
  that a fighter built from `{}` services runs `refreshPCStats` through `refreshEffects`.
- **Confidence:** high.

### S1-05 · P3 · BUG — `GetNumberOfAttacks`' IWD2 base rides a service that has no provider, so `third` APR is always the bonus alone

- **Port location:** `Actor.js:2166` — `base = s.setBaseAPRandAB?.(this, true) ?? 0;`
- **Oracle:** `Actor.cpp:6694–6698` — `base = SetBaseAPRandAB(true); int modified =
GetStat(IE_NUMBEROFATTACKS); if (modified > base) base = modified;`.
- **Evidence:** `setBaseAPRandAB` appears in neither `Actor.svc()` nor `boot.js`'s
  `actorServices` (`grep -rn setBaseAPRandAB packages/engine/src` → the method definition
  `:9133`, the direct call `:6404`, and this one optional service call). On IWD2 the `?? 0`
  makes `base` 0, so `GetNumberOfAttacks` returns only the off-hand/disease/haste bonus and
  `InitRound`'s `attackcount` collapses.
- **Suggested fix:** default it like its siblings — `setBaseAPRandAB: (actor, check) =>
actor.setBaseAPRandAB(check)`.
- **Confidence:** high.

### S1-06 · P3 · STALE — five wrong `Actor.cpp` cites survive r1719, one of them a duplicate doc comment (the S3-04 family)

- **Port locations and the real oracle ranges:**

  | line                 | cite as written                                                                                           | truth                 | defect                                                                                                                                 |
  | -------------------- | --------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
  | `Actor.js:2210`      | `GetWisdomAC (Actor.cpp:2390–2401)`                                                                       | `Actor.cpp:2394–2406` | starts inside the preceding comment, **truncates 5 lines**                                                                             |
  | `Actor.js:2186`      | `GetDexterityAC (Actor.cpp:2364–2388)`                                                                    | `2365–2391`           | truncates 3 lines (`return dexbonus; }`)                                                                                               |
  | `Actor.js:6874`      | `GetSkill (Actor.cpp:10391–10420)`                                                                        | `10397–10419`         | starts **inside `GetSkillStat`** (`10391–10395`)                                                                                       |
  | `Actor.js:8725`      | `RefreshPCStats (Actor.cpp:3031–3174)`                                                                    | `3031–3156`           | overruns 18 lines into `GetConHealAmount` (`3159–3164`) and `UpdateFatigue` (`3167`)                                                   |
  | `Actor.js:6251–6252` | two consecutive doc comments for `getArmorCode`: `(Actor.cpp:11751–11763)` then `(Actor.cpp:11745–11762)` | `11751–11763`         | the **second is stale** (11745 is inside `HasPlayerClass`) and duplicates the first — exactly the S3-04 shape, on the method next door |

- **Evidence:** `node --max-old-space-size=1024 grb-tmp/audit/wave14/S1/cite-name-check.mjs`
  (overload-aware: 425 cites parsed, 142 name-free prose cites skipped, 11 flagged; the 6
  benign ones are "A / B (File:N–M)" spans over two adjacent definitions — `Heal`,
  `ImmuneToProjectile / AddProjectileImmunity`, `CannotPassEntrance / UseExit`, `DropItem` ×2,
  `SetName`, `InvalidSpellTarget`, `isOver` — and were checked by hand).
- **Impact:** `scripts/check-oracle-cites.mjs` cannot catch these (all ranges are in-bounds), so
  the project's own gate stays green while a rule-1 cite sends the next reader into the wrong
  function; `getArmorCode`'s duplicate also means two "verified" stamps disagree.
- **Suggested fix:** correct the five ranges, delete the stale duplicate comment, and extend
  `packages/engine/test/r1719-actor-cites.test.js` to walk **every** `Name (Actor.cpp:N–M)`
  cite in the file (its `REPAIRED` list is a closed set of 26, which is why these five survived).
- **Confidence:** high.

### S1-07 · P3 · STALE — six `PCStatStruct.cpp` cites in `PCStatStruct.js` are shifted 4–8 lines early

- **Port locations:** `PCStatStruct.js:165, 253, 288, 302, 317, 326, 340`.
- **Oracle (real ranges, `core/Scriptable/PCStatStruct.cpp`):** `SetQuickItemSlot` 33–39,
  `GetSlotAndIndex` 131–168, `GetHeaderForSlot` 172–182, `RegisterFavourite` 225–236,
  `GetStateString` 238–248, `EnableState` 250–262, `DisableState` 264–272. The port cites
  33–40, 127–163, 167–178, 218–229, 231–241, 243–254, 256–263 — a uniform −4…−7 offset, i.e.
  the whole block was derived from a stale listing.
- **Evidence:** same script; `SetQuickItemSlot` is only the one-line-end variant, the other six
  are real. `pc-stat-struct.test.js` pins behaviour, not cites, so nothing catches this.
- **Impact:** doc/cite drift only (P3). Wave 13 touched this file only for S3-12's log call, so
  the drift is untouched from an earlier round.
- **Suggested fix:** re-derive the seven ranges; add the file to the cite-name test.
- **Confidence:** high.

### S1-08 · P3 · MISSING-FEATURE / STALE — `ModifyDamage` drops the PST `spwi102` soak, and its scope note wrongly says the IWD2 ironskin branch is unmodelled too

- **Port location:** `Actor.js:3941–3948` (the doc comment) and `modifyDamage`
  `Actor.js:3945–4027`; the missing limb belongs between the guardian-mantle block (`:3952`)
  and the `weaponEnchantment` read (`:3960`).
- **Oracle:** `Actor.cpp:7748–7758` — the `fx_armor_ref = { "ACVsDamageTypeModifier", -1 }`
  block: for `pstflags && fxqueue.HasEffectWithSource(fx_armor_ref, "spwi102")`, a
  `DecreaseParam3OfEffect` that consumes the pool and, when the damage exceeds it,
  `RemoveAllEffects("spwi102")` and returns.
- **Evidence:** no `ACVsDamageTypeModifier`/`spwi102` occurrence anywhere in `Actor.js`
  (`grep` → 0). The same comment claims "the iwd2 ironskin branch [is] … not modeled yet", which
  is false — it is ported at `:3979–3986` (`SS_STONESKIN`, `weaponEnchantment < 5`, the four
  `IE_RESIST*` writes). PST is a later target, so the missing block is P3; the self-describing
  comment is wrong _now_ (rule 1).
- **Suggested fix:** port the block behind `s.pstflags`, and reduce the scope note to the one
  limb that really is absent.
- **Confidence:** high.

### S1-09 · P3 · BUG (latent) — eight boolean feat gates call `getFeat()` where upstream calls `HasFeat()`

- **Port locations:** `Actor.js:1942` (`ArmoredArcana`), `:2086` (`SubvocalCasting`),
  `:2111` (`CombatCasting`), `:2203` (`BlindFight`), `:2235` (`WeaponFinesse`), `:2318`
  (`PreciseShot`), `:2390` (`ArmourProficiency`), `:2429` (`StrongBack`).
- **Oracle:** `Actor.cpp:10442–10452` (`HasFeat` → `bool`) versus `Actor.cpp:10423–10439`
  (`GetFeat` → the feat's mapped stat, `1`, or `0`, and `-1` when `idx >= Feat::count`).
- **Finding:** the port's `getFeat` (`:6542–6554`) is a faithful `GetFeat`, so in boolean
  position it differs twice: `-1` (bad index) is **truthy** where `HasFeat` is false, and a feat
  whose `featStats[idx]` stat is `0` is **falsy** where `HasFeat` is true. Compare `:1941`
  (`(this.getFeat?.(…) ?? 0) >= weightClass`) which correctly needs the numeric form.
- **Impact:** every one of the eight is an IWD2 feat, so nothing fires differently on BG2:EE
  today; the shared helper is the trap for the next target.
- **Suggested fix:** use `this.hasFeat(Feat.X)` at the eight boolean sites.
- **Confidence:** medium (the semantic difference is proven; no reachable BG2 behaviour change).

---

## 4. Coverage

| File                     | Deepest check performed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Verdict                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Actor.js` (11 227)      | **Census 100 %**: 294/294 `Actor::` definitions ↔ same-named JS method (`grb-tmp/audit/wave14/S1/joined-census.mjs`; only ctor/dtor and the 49 orphan helpers have no `Actor::` twin, each classified below); 51/51 `post_change_functions` indices identical to the JS `PCF_NAMES`; 256/256 `maximum_values` values identical; 46/46 `pcf_*` names. **Cite check 100 %** (425 cites, overload-aware). **Deep read** (~3 900 lines by function): ctor/statics/CFGCache, `getStat`/`getSafeStat`/`clampStat`/`setStat`/`getBase`/`setBase`/`setBaseNoPCF`/`setBaseBit`/`newStat`/`newBase`/`rollSaves`/`luckyRoll`/`getSavingThrow`/`adjustSaveVsSchool`, `refreshEffects`+`applyHasteApr`+`dispatchPCFs`, `resetStats`, `getToHit`/`getTHAbilityBonus`/`getDexterityAC`/`getWisdomAC`/`getProficiencyBonus`/`getCombatDetails`/`getDefense`/`getArmorSkillPenalty*`/`getMaxEncumbrance`/`getEncumbranceFactor`/`getSkill`/`getSkillStat`/`getStars`, `damage`/`modifyDamage`/`handleDamageTypeMods`/`canGetChunked`/`chunkActor`/`getHit`/`die`/`checkCleave`, `initRound`/`getNumberOfAttacks`/`bAB2APR`, `addExperience`, `getActiveClass`/`wasClass`, `updateActorState`/`updateAnimationID`/`drawingRegion`, `refreshPCStats`/`refreshHP` tail, the PCF block `function pcf_*` (10692–11227), `svc()`, `setMap`. **Not** read line-by-line: `performAttack`, `draw`/`drawActorSprite`, the sound bank, `useItem*`, `tryToHide*`/`requiresUMD`, `applyClab*`, `setAnimationID`, `applyKit`, the memorisation accessors, `checkOnDeath`/`reactToDeath`. | **deep partial** (≈35 % of lines); wave-13 rows S3-02 + S3-03 + S3-04 + S3-09 verified; new rows S1-01…S1-06, S1-08, S1-09 |
| `Scriptable.js` (1 897)  | Census 64/64 `Scriptable::` ↔ JS (JS 78 methods incl. header inlines); cite check 43 cites (8 only include the closing-brace line); `svc()` defaults read and compared with `Actor.svc()`; `processActions` bound + `MAX_ACTIONS_PER_TICK`; the two `catch` arms and the WSTC loops inspected; `LeftDialog` cite. Wave 13 deep-read this file end-to-end.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **medium** (wave-13 deep + my census/trap pass)                                                                            |
| `CombatInfo.js` (379)    | Read fully against `CombatInfo.{h,cpp}`: `setBonusInternal` (both 3ed sign branches, the `%` multiply), `ArmorClass`/`ToHitStats` totals, `HandleFxBonus` (⊥ ×2), `GetTotalForAttackNum`, `dump`, `mod = 1` defaults vs `CombatInfo.h:31–45`. Verified `setOwner` (camelCase) is what `Actor.js:1395–1396` calls, so no dead call. Naming: 27 accessors keep `PascalCase` while `setOwner`/`dump` are camelCase — cosmetic, no defect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **deep**, parity                                                                                                           |
| `PCStatStruct.js` (391)  | Name census 10/10; `initQuickSlot`/`getSlotAndIndex`/`getHeaderForSlot`/`RegisterFavourite`/`EnableState`/`DisableState`/`GetStateString` read around the S3-12/S3-13 rows; cite check (6 wrong, S1-07). The `Favourite`/quickslot table sizing not re-derived.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **medium**                                                                                                                 |
| `Selectable.js` (125)    | Read fully against `Selectable.cpp` (118): `setBBox`, `CircleSize2Radius` (×4, and the `<4 → 3` fallback), `IsOverCircle`'s half-open `<= -W/2 / > W/2` box, `Select`'s `0x80` guard, `SetCircle`'s `overColor = color>>1`, `DrawCircle`'s `Size` truncation. Two overloads merged (`isOver`), `circleSize2Radius` also exported as a static — port plumbing, no behaviour change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | **deep**, parity                                                                                                           |
| `OverHeadText.js` (269)  | Read against `OverHeadText.cpp` (199): `SetText` (append branch, `idx = messages.length`, `minGap = (150+30·lines)·ticksPerSec/defaultTicksPerSec`), `Display` (erase/`size()==1` arm), `FixPos`, `GetHeightOffset` (`circleSize*50`), `Draw` (keep reserved slot 0). Raster half rides the documented video/font seam.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | **deep**, parity                                                                                                           |
| `CombatDetails.js` (107) | Read fully against `GUIScript.cpp:12089–12179`: `leftorright & 1`, `weaponInfo[left && dual]`, the dead-actor early return, both dicts, the `?`-absent `DamageOpcodes` key, the missing-item WARNING. `damageRange` is a port-only helper and says so (`:91–99`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **deep**, parity                                                                                                           |

**Inventory notes.** No MISSING-FILE, no MISSING-METHOD: 294/294 `Actor::` definitions have a
counterpart. The 49 JS methods with no `Actor::` twin classify as (a) `Actor.h` inlines —
`getFighterLevel`…`getShamanLevel`, `isWarrior`, `isRunning`, `getShortName`/`getLongName`/
`getDefaultName`, `resetAttackProjectile`, the `state*`/`extstate*`/`baseState*` accessors;
(b) camelCase renames of upstream **free functions**, which a `Class::` census cannot see —
`AddBonusSpells`→`applyBonusSpells` (the only rename that changes a word), `ForceOverrideAction`,
`SetBaseHP`, `UpdateOrCreateVariable`, `IncrementOrCreateVariable`, `GetDeathVarFormat`,
`CanGetChunked`, `GetVVCCells`; (c) port-only helpers with a stated reason — `svc`,
`registerPCF`/`registerDefaultPCFs` (the PCF DI that replaces `post_change_functions`),
`refreshEffectsNow` (the no-arg overload), `dispatchPCFs` and `applyHasteApr` (loops extracted
from `RefreshEffects` so both are individually testable), `getArmorSkillPenaltyParts` (the
two-out-param split of `GetArmorSkillPenalty`), `checkCharmOverride`/`checkConfusionOverride`/
`applyCriticalEffect`/`setDisarmingTrap`/`getDisarmingTrap`/`getSpeed`/`setSpeed`/`updateVvcCells`
(one-branch helpers extracted from an upstream method body). No invented API was found without a
comment. Registered names: no registration table lives in this scope except the PCF table, which
is exact.

---

## 5. Verified clean (evidence, not absence of grep)

- **`maximum_values` (256 entries)** — `Actor.js:908–952` vs `Actor.cpp:1504–1540`, parsed and
  compared value-for-value with `MAX_LEVEL`→128 and `MAX_FEATV`→4294967295 substituted:
  **0 differences** (`node --max-old-space-size=1024 grb-tmp/audit/wave14/S1/table-diff.mjs`
  prints `maximum_values: cpp 256, js 256, mismatches 0` /
  `post_change_functions: cpp 51 live, js 51, mismatches 0`).
  `applyMaximumValues` (`:633–640`) mirrors `Actor.cpp:1772–1781` (`ReverseToHit ? 20 : 199`).
- **`post_change_functions` (256 slots, 51 live)** — identical index→name map; the twelve
  explicit `registerPCF(IE.*, …)` calls resolve to the same indices (`IE_STR` 36, `IE_INT` 38,
  `IE_WIS` 39, `IE_DEX` 40, `IE_CON` 41, `IE_CHR` 42, `IE_MINHITPOINTS` 83, `IE_CLASS` 232,
  `IE_MORALE` 252 — checked against `includes/ie_stats.h:217–558`). The 46 `pcf_*` names match
  one-for-one.
- **`Actor::Damage`** — the full 4296–4581 body re-read against `:4033–4378`; every limb,
  including `(unsigned)abs(resistance) > maximum_values[…]`, `Math.imul` for `damage*bonus/100`
  and the C++ `int& damage` out-param replaced by a returned `{damage, resisted}`.
- **`HandleDamageTypeMods`** — `Actor.cpp:7816–7873` vs `:3832–3934`: the `100.0` double divide
  - trunc cast (not an integer divide), the zeroing-before-the-log quirk, `DR_IMMUNE`, and the
    3ed flat-resistance arm with the two missile stat additions.
- **`GetSavingThrow`** both arms, `LuckyRoll`, `RollSaves` (`static` dice-sides cache),
  `GetDefense` (incl. the `weaponInfo[usedLeftHand]` "attacker's hand" quirk), `GetToHit`,
  `GetProficiencyBonus`, `InitRound`, `GetNumberOfAttacks`, `BAB2APR`, `AddExperience`,
  `GetActiveClass`, `Die`, `GetHit`, `UpdateActorState`, `pcf_hitpoint`, `pcf_morale`,
  `pcf_morale_break` sign massage, `canGetChunked`, `chunkActor`, `adjustSaveVsSchool`.
- **`dumpMaxValues` (not a finding)** — `Actor.js:10663–10671` reads `this.maximum_values?.[i]`,
  which is never set (the instance field is `maximumValues`). It is **dead upstream**:
  `Actor.cpp:4990` wraps the whole function in `#if 0` … `#endif`. 💀 DEAD; the broken field is
  recorded here rather than as a row so it is not re-dug.
- **S3-11's `dump`s** — `ArmorClass.dump`/`ToHitStats.dump` present and pinned
  (`combat-info.test.js:346`).
- **`CombatInfo` `mod = 1` defaults** — the JS `SetDeflectionBonus(bonus, mod = 1)` family
  matches `CombatInfo.h:33–45`'s defaulted `int mod = 1`; the port is _not_ inventing a default.

---

## 6. Wave-13 fix verification (rows in this scope)

| Row                                    | Fix present in code?            | Matches the cited oracle limb?                                                                                                                                                        | Pinning test fails if the law breaks?                                                                                                                      |
| -------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3-02 `SetMap` first-area feats        | yes (`Actor.js:3242–3256`)      | yes (`Actor.cpp:5101–5108`: `IF_GOTAREA` guard, `ApplyFeats`, `ApplyExtraSettings`, no `third` gate); the misleading comment is corrected                                             | yes — `r1714-actor-setmap-first-area.test.js` asserts the `LUCommon.ApplyFeats` call **and** the mdfeats spell, and that a second `setMap` repeats neither |
| S3-03 27 Actor cites                   | yes (26 repaired)               | yes for all 26 (`r1719-actor-cites.test.js` re-derives each from the checkout)                                                                                                        | yes for those 26; **inadequate in coverage** — the test pins a closed list, and S1-06 shows 5 more wrong cites plus a duplicate comment                    |
| S3-04 duplicate `forceScriptCheck` doc | yes (`Actor.js:1436`)           | yes (`Actor.cpp:8390–8400`)                                                                                                                                                           | n/a (comment only)                                                                                                                                         |
| S3-06 OverHeadText cites               | yes                             | yes, modulo the project's include-the-closing-brace convention (`GetText` really ends at `:18`, the cite says 15–19)                                                                  | n/a                                                                                                                                                        |
| S3-07 `LeftDialog` cite                | yes (`Scriptable.js:642`)       | yes (`Scriptable.cpp:577–580`)                                                                                                                                                        | n/a                                                                                                                                                        |
| S3-09 manifest contradiction           | yes                             | yes — the two remaining rows are **different sources** (`Actor.cpp` partial 95 % r1719 / `Actor.h` partial 68 % r569), not one target with two statuses; the `done` 100 % row is gone | `port-metadata.test.js` (generated header/pipeline)                                                                                                        |
| S3-11 `ArmorClass`/`ToHitStats` `dump` | yes                             | yes (`CombatInfo.cpp:172–182`, `:312–322`)                                                                                                                                            | yes (`combat-info.test.js:346–367` asserts the header line and the fields)                                                                                 |
| S3-12 `initQuickSlot` log              | yes (`PCStatStruct.js:249`)     | yes (`PCStatStruct.cpp:118–119`, same format string)                                                                                                                                  | yes (`pc-stat-struct.test.js:165–192` captures the log writer and matches the exact line)                                                                  |
| S3-13 `getSlotAndIndex` invalid slot   | already `[[noreturn]]`-faithful | yes — `error()` is FATAL-log + throw (`PCStatStruct.js:236–243`), so the `return` below is unreachable                                                                                | yes (the archive's `disproven` note is correct)                                                                                                            |

**Tally: 9 rows checked · 9 fixes correct · 0 wrong or missing · 1 test with inadequate
coverage (S3-03's closed list) — and the sibling sweep it enabled found S1-06's five cites and
the `getArmorCode` duplicate.**

---

## 7. Could not verify

- `Actor.documents`… `performAttack` (`Actor.js:7840–8185`, 345 lines vs
  `Actor.cpp:7340–7560`): the hit chain, the dual-wield off-hand arm, the projectile reset and
  the critical/stance exchanges were censused and trap-scanned, not read line-by-line. This is
  the largest remaining blind spot in this slice.
- `setAnimationID` (`:9034–9132`) and `advanceAnimations`/`drawActorSprite`: the `STATE_*`
  masks are cited to `ie_stats.h` and the census matches, but the animation-table interactions
  (`CharAnimations`) were not re-derived — that is S5's file.
- `applyKit`/`applyClab`/`applyClab2MC` and the `pcf_level` chain (`:10692–10724`): the level-
  callback registration and the `casterLevelStats` gate match `Actor.cpp:974–1044`, but the
  kit/clab table walking itself was not compared.
- The sound bank (`PlayHitSound`, `PlaySwingSound`, `PlayExistenceSounds`, `PlayWalkSound`,
  `getSoundFrom2DA`/`File`/`INI`, `getSoundFolder`): audio is a declared no-op seam, so only the
  call shape was checked, not the 2DA column semantics.
- `useItem`/`useItemPoint`/`chargeItem`/`reinitQuickSlots`/`setupQuickSlot` internals: I verified
  the _quick-slot header_ law in `PCStatStruct` and the `getQuickSlot`/`getEquipped` hand-off,
  not the item-use pipeline (S4's file).
- `Actor.h` field-block completeness (the "saved-CRE field block" wave 13 also left open): not
  enumerated. The three _file-static_ blocks that do bite were found (S1-01, S1-02, and the dead
  `dumpMaxValues`), which suggests the remaining risk is in instance fields, and of those the
  read-but-never-written scan (`this.X` read vs assigned, comments stripped) returned only
  `skillstats` and `maximum_values` as genuine hits — every other name is a method reference or
  a field a base class assigns.
- No engine boot, no `npm test`, no real-data confirmation (BRIEF hard constraints); every row
  above is a source-level, oracle-backed statement.

---

## 8. Counts

| Severity  | Count | Rows        |
| --------- | ----- | ----------- |
| P0        | 0     | —           |
| P1        | 0     | —           |
| P2        | 1     | S1-01       |
| P3        | 8     | S1-02…S1-09 |
| **total** | **9** |             |

By kind: `BUG` 5 (S1-01, S1-02, S1-03, S1-05, S1-09), `STALE` 2 (S1-06, S1-07),
`DEVIATION-UNDOCUMENTED` 1 (S1-04), `MISSING-FEATURE` 1 (S1-08, with a stale half).
`TEST-GAP` is carried inside S1-01 and S1-06 rather than as its own rows. No `LOOP-OOM`, no
`HOST-LEAK`, no `MISSING-FILE`, no `MISSING-METHOD`.

Scratch artifacts (all `node --max-old-space-size=1024`, all read-only):
`grb-tmp/audit/wave14/S1/method-census.mjs` (per-class `Class::method` ↔ JS census),
`joined-census.mjs` (body-size ratios + orphans), `cite-name-check.mjs` (overload-aware cite
verification), `table-diff.mjs` (`maximum_values` + `post_change_functions` value/index diff),
`cmp.mjs` (side-by-side C++/JS printer). No engine, test, manifest, decision,
spec or script file was modified; the only file written outside `grb-tmp/` is this report.
