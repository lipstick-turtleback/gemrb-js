# Round 20 — slice MAGIC: spell learning, casting, effects, opcodes

Reviewer slice: `magic`. Repo `truthfulness-sweep` @ `6fd42a80` (r2207), clean tree.
Oracle `_refs_/gemrb-master/gemrb/`. Real data `_blobs_/Baldur's Gate II Enhanced Edition`.
Review-only: no engine/test/source file was modified by this slice. Probes live in
`grb-tmp/review20/magic/` (gitignored).

> Note for the round's coordinator: `git status` shows
> `packages/engine/src/core/Resources/tilesets.js` and
> `packages/engine/src/plugins/TISImporter/TISImporter.js` as modified. Neither is mine — the
> tree was clean at session start and this slice touched no source file. Both belong to another
> concurrent workspace in the same checkout (tileset/TIS area), so findings in this file were
> measured against that working tree and not against `6fd42a80` alone.

## Verdict (5 lines)

1. The **casting window** now works end to end on real BG2:EE data: a 9-tick countdown for
   casting time 1, cast-start depletion, delivery at the countdown's end, and a real damage
   event aborting the cast with the memorised copy staying spent. Verified clean.
2. **Scroll learning is dead on BG2:EE**: `CannotLearnSlotSpell` reads `Actor::GetAbilityBonus`
   (the AD&D `stat/2-5` modifier, −5/−4) where the oracle reads `intmod.2da`; the "book is full"
   gate therefore fires for every scroll and no mage can ever scribe one. One P1.
3. The wave-19 **masked-constant fix holds**: every `SpecialSpell::AreaTarget` (32) site is
   masked with 32, the service is on the GameControl's bag, and real `splspec.2da` supplies 32
   for `SPWI207` (Knock) and 1 for `SPWI110` (Identify) — so the old `& 1` would have inverted
   both. Verified clean, with a green test pinning only the mock.
4. The **opcode census is structurally sound** — 354 opcodes bound on BG2:EE, 0 bound without a
   handler, 0 FX handler declared-but-unbound-though-in-`effects.ids`, and all 42 `ctx` seams the
   handlers dereference are supplied before the bag is snapshotted. The dead names that remain
   (Bane, EyeOf*, Death2 …) are upstream-dead too.
5. Three **docs in my slice are materially false** (mechanics/magic/spellcasting.md, mechanics/magic/casting-time.md,
   mechanics/magic/casting-window.md): they describe `packages/sim/src/spells.js`, `castSpellNow`,
   `continueCast` — none of which exist — and a 60-tick round that is really 90.

Counts: **P0 0 · P1 1 · P2 1 · P3 7** (9 rows).

---

## Rows

### R20-MAGIC-01

```
Id:      R20-MAGIC-01
UTC:     2026-12-08T18:40Z
Severity: P1
Kind:    MISMATCH
Subsystem: magic/spell-learning (scroll -> spellbook)
Port:    packages/engine/src/GUIScripts/Spellbook.js:239, :241
Oracle:  GUIScripts/Spellbook.py:722, :729 + plugins/GUIScript/GUIScript.cpp:10373–10415
         + core/Interface.cpp:3974–3980
Finding: `cannotLearnSlotSpell` asks the actor for its INT bonuses with
         `pc.getAbilityBonus(IE_INT, 1, intelligence)` / `(IE_INT, 2, intelligence)`.
         `Actor.getAbilityBonus(ability, value)` is `Actor::GetAbilityBonus`
         (Actor.cpp:10382–10390, the AD&D modifier `stat/2 - 5`): it ignores the third
         argument entirely, so column 1 answers -5 and column 2 answers -4 for *every*
         intelligence. Upstream's three-argument form is the *GUIScript* binding
         `GetAbilityBonus(stat, column, value)` → `core->GetIntelligenceBonus(column, value)`
         → `intmod[column * (MaximumAbility+1) + value]`, which the port already implements as
         `GameData.getIntelligenceBonus` (GameData.js:755–759, used correctly by
         Actor.learnSpell:3466 and by fxMaze). Consequence for the player: the
         `known >= bonus` test is `0 >= -4`, always true, so `readItemWindow` takes its
         failure arm and shows the "spellbook full" message for every scroll, at every
         difficulty, for every mage. Scribing a scroll — the only way a BG2 mage learns a new
         spell outside level-up — is impossible. (On Core+ the same bug also makes the
         `level > bonus` test `3 > -5` true, so the message would be "not intelligent enough".)
Evidence: probe `grb-tmp/review20/magic/p12b-int.mjs` on BG2:EE:
         `gd.getIntelligenceBonus(1,18)=9`, `gd.getIntelligenceBonus(2,18)=18` — the correct law.
         `pc.getAbilityBonus(38,1,18) = -5`, `pc.getAbilityBonus(38,2,18) = -4` for INT 9, 16 and
         24 alike. `cannotLearnSlotSpell(...)` on a level-9 mage with INT 18 and *zero* known
         level-2/3 spells returns `6` (LSR_FULL) for SPWI212 and SPWI304 at Difficulty Level 0.
         Reached from the shipped UI: `InventoryCommon.js:1018` binds dialog button 9 ("Read")
         to `readItemWindow` (`:1209–1212`), which returns early on any non-zero code.
Status:  open
```

### R20-MAGIC-02

```
Id:      R20-MAGIC-02
UTC:     2026-12-08T18:42Z
Severity: P2
Kind:    GAP
Subsystem: magic/casting (GemRB.SpellCast book lookup)
Port:    packages/engine/src/plugins/GUIScript/GUIScript.js:564–566
Oracle:  plugins/GUIScript/GUIScript.cpp:11226–11230
Finding: Upstream's `GemRB_SpellCast` has a second lookup for the UA (use-anywhere) all-mage
         mode: `ieDword ActionLevel = core->GetDictionary().Get("ActionLevel", 0); if
         (ActionLevel == 5) { actor->spellbook.SetCustomSpellInfo(data, ResRef(), type); }`
         before `GetSpellInfo(spelldata, type, spell)`. `SetCustomSpellInfo` with an empty
         data vector rebuilds the spell-info list from the *known* spells of that book type, so
         a spell the caster knows but has not memorised becomes castable. The port jumps
         straight to `getSpellInfo(type, spell)`, which only walks `memorizedSpells`
         (Spellbook.js:1095–1107). Consequence: with `ActionLevel=5` the spell list shows a
         known spell, the player clicks it, and nothing happens (a `false` return and no
         message). Not reachable at the default `ActionLevel=0`.
Evidence: line-by-line; the arm is absent from the port's `else` branch at :564–566.
         `spellCast(mage, 2, 0)` returned `false` in probe `p20-castwindow.mjs` until the
         wizard bitmask (`1 << IE_SPELL_TYPE_WIZARD`) was passed, confirming that the lookup is
         the sole gate and that a miss is silent to the player.
Status:  open
```

### R20-MAGIC-03

```
Id:      R20-MAGIC-03
UTC:     2026-12-08T18:44Z
Severity: P3
Kind:    TEST-GAP
Subsystem: magic/spell-learning (test pin)
Port:    packages/engine/test/gui-item-description.test.js:136, :149–169
Oracle:  GUIScripts/Spellbook.py:706–730
Finding: The only test of `cannotLearnSlotSpell` hands the production function a *mock* actor
         that implements `getAbilityBonus: (_stat, bonus, value) => (bonus === 1 ? (value >= 18
         ? 2 : 1) : 2)` — i.e. the three-argument `(stat, column, value)` signature the caller
         wishes for and the real `Actor` does not have. The test therefore asserts the intent of
         the call site, not the value the shipped `Actor` returns, and stays green while
         R20-MAGIC-01 makes every scroll unlearnable. Two further upstream arms are dropped and
         untested: the count limit is gated on `not GameCheck.IsIWD2()` upstream
         (Spellbook.py:729) and the book type is `IE_IWD2_SPELL_WIZARD` on IWD2 (:715–717).
Evidence: ran the file: 27 tests pass (`--label t-magic`, all green). Probe
         `p80-api.mjs`/`p12b-int.mjs` show the real `Actor.getAbilityBonus` answers -5/-4, which
         the mock never exercises.
Status:  open
```

### R20-MAGIC-04

```
Id:      R20-MAGIC-04
UTC:     2026-12-08T18:46Z
Severity: P3
Kind:    TEST-GAP
Subsystem: magic/spell-learning (IWD2 multi-book resolver, wave-19 fix)
Port:    packages/engine/src/core/Spellbook.js:173–175; packages/engine/test/wave19-s3-findspelltype.test.js:277, :293
Oracle:  core/Spellbook.cpp:469–478 + plugins/CREImporter/CREImporter.cpp:166–208
Finding: `setFindSpellTypeResolver(fn)` assigns and returns nothing, but the wave-19 test does
         `const saved = setFindSpellTypeResolver(null); … setFindSpellTypeResolver(saved);`.
         `saved` is `undefined`, so the restore writes `undefined` over the resolver the CRE
         importer registered at import time and the "restore" is a no-op. Any later test in the
         same file (or a later probe in the same process) that expects the *real*
         `CREImporter::FindSpellType` law gets "no resolver" instead. The fix itself is sound —
         the resolver is registered (Spellbook.js reads it at :688, CREImporter.js:384 installs
         it before boot) and BG2:EE's `learnSpell` never takes that branch.
Evidence: probe `grb-tmp/review20/magic/p80-api.mjs`: `registered resolver: function`;
         `setFindSpellTypeResolver(null) returned: undefined | resolver now: null`;
         `after restore with 'saved': undefined`. The test file still passes (27/27).
Status:  open
```

### R20-MAGIC-05

```
Id:      R20-MAGIC-05
UTC:     2026-12-08T18:48Z
Severity: P3
Kind:    STALE
Subsystem: magic/docs (mechanics page)
Port:    docs/engine/mechanics/magic/spellcasting.md:24–34, :36–48, :50–61, :96–102
Oracle:  core/Scriptable/Scriptable.cpp:1301–1344, :1346–1423; core/GameScript/GSUtils.cpp:2236–2404
Finding: The page describes the archived `packages/sim` behaviour and three of its "GemRB.js"
         sentences are false today. (a) "Its spellbook and target picker call `castSpellNow`,
         which applies the SPL payload directly … with no slot expenditure, cast countdown, or
         projectile flight" — `castSpellNow` and `packages/sim/src/spells.js` do not exist; the
         live path is `GameControl.setupCasting`/`tryToCast` → `Scriptable.castSpell` →
         `GSUtils.spellCore`, and probe p21/p23 measured a 9-tick countdown, cast-start
         depletion and a real projectile. (b) "The BCS `HaveSpell` binding currently accepts a
         matching known or memorized record regardless of its usable flag" — false:
         `Spellbook.haveSpell` skips `if (!ms.Flags) continue` (Spellbook.js:395) and
         `StatTriggerLinks.js:470–477` routes the trigger through it, matching
         Triggers.cpp:1274–1291. (c) "area detonation … [is an] important gap" — probe p70
         showed Skull Trap (proj 95) damaging two of three actors in the radius. The page also
         links two deleted test files (`packages/sim/test/have-spell.test.js`,
         `packages/sim/test/spell-casting.test.js`).
Evidence: `ls packages/` shows only `engine platform-node platform-web sdl`; probes p21, p23,
         p70, p91 (see probe list).
Status:  open
```

### R20-MAGIC-06

```
Id:      R20-MAGIC-06
UTC:     2026-12-08T18:49Z
Severity: P3
Kind:    STALE
Subsystem: magic/casting-time (spec)
Port:    docs/engine/mechanics/magic/casting-time.md:30–31, :3, :14
Oracle:  core/Interface.cpp:903–907; core/GlobalTimer.h `round_size`
Finding: The spec states "the clamp is `[0, 10]`; `round_size = 60` ticks (6 s × 10 Hz), so
         casting time N → `N × 6` ticks". The real value is 90: `round_size = round_sec *
         defaultTicksPerSec` = 6 × 15 (Interface.cpp:905), and `gametime.2da` ships
         ROUND_SECONDS 6. Casting time N therefore costs `N × 9` ticks. The 60 figure would
         under-state every casting time by a third for anyone reading the spec instead of the
         code. The spec also cites `packages/sim/test/casting-time.test.js`, a deleted package
         — the live pin is `packages/engine/test/boot-combat.test.js:134`
         (`assert.equal(eng.time.round_size, 90, …)`), which is correct.
Evidence: probe `p60-queue.mjs`: `time base: 15 ticks/s; round 90 ; round_sec 6`. Probe
         p21: SPWI212 CastingTime 1 → countdown 9 → payload at tick ~10.
Status:  open
```

### R20-MAGIC-07

```
Id:      R20-MAGIC-07
UTC:     2026-12-08T18:50Z
Severity: P3
Kind:    STALE
Subsystem: magic/casting-window (spec)
Port:    docs/engine/mechanics/magic/casting-window.md:36–46, :50–56, :60–112
Oracle:  core/GameScript/GSUtils.cpp:2236–2404; core/Scriptable/Scriptable.cpp:1301–1423
Finding: The whole "Current state" / "Port infrastructure" / "Implementation subtleties"
         section is written against `spells.js`: `castSpellNow(game, caster, resRef, target)`
         (cited as `spells.js:2455`), `spellCoreAction(flags)`, `spellCastingTicks`,
         `owner.currentSpell`, `continueCast`, `makeCast`, `releaseCast`, and five "release
         points" with `spells.js:NNNN` cites. None of those identifiers exists anywhere in
         `packages/engine/src` (grep for all seven returns zero hits). The live machinery is
         `GSUtils.spellCore` (GSUtils.js:1761–1917) plus `Scriptable.spellCast`
         (Scriptable.js:1219) and no completion promise exists. A reader following the spec
         would look for a contract that is not there; the "open questions" it lists (deplete at
         cast start, payload at delivery) are already satisfied.
Evidence: grep `spellCoreAction|spellCorePass|continueCast|makeCast|castSpellNow|releaseCast`
         over `packages/engine/src` → 0 matches. Probe p21/p23 exercise the real path.
Status:  open
```

### R20-MAGIC-08

```
Id:      R20-MAGIC-08
UTC:     2026-12-08T18:52Z
Severity: P3
Kind:    MISMATCH
Subsystem: magic/spell-learning (IWD2 arms of LearnFromScroll)
Port:    packages/engine/src/GUIScripts/Spellbook.js:248–249
Oracle:  GUIScripts/Spellbook.py:880–896
Finding: `learnFromScroll` hard-codes the book mask to `-1`:
         `pc.learnSpell(spellRef, LS_STATS | LS_ADDXP, -1)`. Upstream computes
         `bookType = -1; if GameCheck.IsIWD2() and GemRB.GetPlayerStat(pc, IE_LEVELMAGE):
         bookType = IE_IWD2_SPELL_WIZARD` and passes it, so an IWD2 mage's scroll is filed on the
         wizard page rather than resolved through `GetBookMask`. The port's own signature also
         drops upstream's slot lookup (`GetSlotItem`/`GetItem(…).Spell`) and takes the item ref
         and spell ref as parameters from the caller, which the caller does supply correctly
         (InventoryCommon.js:1018). No BG2 effect; IWD2 scroll learning would be misfiled.
Evidence: line-by-line (Spellbook.py:884–886 vs Spellbook.js:249).
Status:  open
```

### R20-MAGIC-09

```
Id:      R20-MAGIC-09
UTC:     2026-12-08T18:53Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: magic/spell-learning (chance-to-learn gate source)
Port:    packages/engine/src/core/Scriptable/Actor.js:3458
Oracle:  core/Scriptable/Actor.cpp:6432 (`CFGCache.gameDifficulty > Difficulty::Normal`)
Finding: The chance-to-learn roll is gated on `(game?.difficulty ?? 0) > 1`, reading the
         Game's copy of the "Difficulty Level" interface variable, where upstream reads the
         process-wide `CFGCache.gameDifficulty` (the clamped, Nightmare/Story-Mode-adjusted
         cache). The comparison happens to be numerically equivalent while the two stores are
         in sync — the cache is `slider + 1` (Actor.js:293) and `Difficulty::Normal` is 2
         (Actor.h:101–109), so `cache > 2` ⟺ `slider > 1` — which is why no test notices. It
         diverges only when the two stores are written apart: `setGameplayOption(name, value,
         { startup: true })` (boot.js:6037–6039) writes both but skips `refreshActorConfig`, so
         the cache keeps the old value while `game.difficulty` takes the new one. In that window
         the roll fires on a difficulty where upstream would not. Both readings agree on the
         default and on Nightmare. Recorded because it is the "wrong store" idiom, not because a
         player-visible divergence was demonstrated.
Evidence: probes p11/p44 for the roll inputs; `updateActorConfig` (Actor.js:288–296) shows
         `CFGCache.gameDifficulty = diff + 1`; boot.js:6038 writes only `game.difficulty` on the
         startup path.
Status:  open
```

---

## Verified clean (do not re-audit blindly)

- **verified clean: SpecialSpell masking at every click-to-cast gate** — all eight oracle sites
  are ported with the correct constant and no mask/constant swap survives. `GameControl.js:2415`
  (GameControl.cpp:2368) and `GameControl.js:2884` (GameControl.cpp:1470) both mask
  `SpecialSpell.AreaTarget` (32, GameData.js:98); `Spellbook.js:1009` (Spellbook.cpp:80) masks
  `NoClone` (128); `Scriptable.js:1122` (Scriptable.cpp:1131) masks `Silence` (2);
  `GameData.js:1200–1217` (GameData.cpp:750–770) reproduces `CheckSpecialSpell`;
  `Rest.js:51,58` (Game.cpp:2060,2073) masks `Rest|HealAll`; `SPLImporter.js:36–38`
  (SPLImporter.cpp:185–187) masks `DeadTarget`/`AreaTarget`. `getSpecialSpell` is supplied on
  the GameControl's own bag (`boot.js:4548`), so the `?.()` cannot hide a missing service.
  Probe `p91-splspec.mjs` on real BG2:EE data: `splspec.2da` yields 50 entries — AreaTarget(32)
  on exactly `SPWI207` (Knock), Identify(1) on exactly `SPWI110`, Silence(2) on 4, Rest(8) on 12,
  NoClone(128) on 32; `getSpecialSpell("SPWI207") = 32`, and lookups are case-insensitive. With
  the old `& 1` literal Knock would have taken the ground-cast limb and Identify the reverse.
- **verified clean: casting window / casting time / cast-start depletion / disruption** — probe
  `p21-castwindow.mjs`: on AR0601 a level-9 mage casting SPWI212 (header CastingTime 1) queues
  action 75 and `CurrentActionState` steps 9→8→…→0 (9 = 1 × round_size 90 / 10), payload lands
  the next tick, and the memorised record's `Flags` goes 1→0 at cast start and stays 0.
  Probe `p23-disrupt2.mjs`: `mage.damage(10, …)` three ticks into a live cast sets
  `InterruptCasting` (BG2:EE `concentr.2da` CHECK_MODE 0 ⇒ `CheckSpellDisruption` always true,
  Actor.cpp:4162–4163 ≡ Actor.js:5655), the action is dropped, and the copy stays spent.
  `Scriptable.spellCast` (Scriptable.js:1219–1348) matches Scriptable.cpp:1346–1423 term for
  term including the `max < 10 && casting_time > max` cap branch and the signed mental-speed
  subtraction; `castSpell`/`castSpellPoint` match Scriptable.cpp:1281–1352 including
  `if (!noInterrupt && !CanCast(...))`, the aura cooldown, `CheckWildSurge` order and the
  `target != this` invisibility guard; `canCast` matches Scriptable.cpp:1100–1181 including the
  `chance = 1000` default; `handleCastingStance` matches Actor.cpp:4201–4213.
- **verified clean: memorisation slot law and the usable flag** — probe `p11-learn2.mjs`: a
  level-3 page with `SlotCountWithBonus = 3` accepts exactly 3 `memorizeSpell` calls then
  returns false (Spellbook.cpp:746–763 ≡ Spellbook.js:433–443); `haveSpell(ref, HS_DEPLETE)`
  depletes one charged copy and `countSpells` drops from 3 to 2; `chargeAllSpells` restores it;
  `removeSpell` clears both book and memorisation records.
- **verified clean: LearnSpell's non-IWD2 arm and ORDERED_KNOWN_SPELLS** — probe `p10-learn.mjs`:
  learning SPWI304 (SpellType 1) files it at book type 1 (`IE_SPELL_TYPE_WIZARD`) and level 2
  (0-based), matching Spellbook.cpp:497–504; `dump()` shows the record shape. The IWD2
  multi-book resolver is registered (`CREImporter.js:384`) and the injected-resolver fallback
  logs instead of defaulting to the bard page.
- **verified clean: EffectQueue timing-mode transitions, permanent-vs-limited and dispel** —
  `applyEffect` (EffectQueue.js:1117–1284) matches EffectQueue.cpp:1127–1320 line for line
  (first-apply preparation, the `INSTANT_LIMITED → ABSOLUTE` promotion, the Delayed/Duration/
  Permanent switch, the `SF_LIMIT_EFFECT_STACKING` skip and the result switch).
  Probe `p60-queue.mjs`: `removeAllNonPermanentEffects` expires the `INSTANT_LIMITED` record and
  leaves the `INSTANT_PERMANENT` one; `dispelEffects(null, 10)` expires the record with
  `Resistance & 1` set and leaves the one with `Resistance = 0` alone, exactly as
  EffectQueue.cpp:1697–1711; `rollDispelChance` (EffectQueue.js:621–631) reproduces the
  `diff>0 ? ×5 : ×10` law and the 1/100 special cases.
- **verified clean: `spellCore`/`spellPointCore` state machine** — GSUtils.js:1761–1917 and
  :1922–2040 match GSUtils.cpp:2236–2404 and :2407–2517 statement for statement (the
  `SETLEVEL` operand selection, `NO_DEAD` seeflag, the invisible/unreachable gate with
  `SF_TARGETS_INVISIBLE`, the `RANGE_CHECK`/LOS/move approach, `AURA_CHECK`, the
  `CurrentActionState--` countdown arm, the `duration == -1` and `duration > 0` arms and
  `interruptSpellcasting`).
- **verified clean: opcode census** — probe `p01-census.mjs`/`p02-seams.mjs` on BG2:EE:
  513 effect names registered, **354** opcodes bound (brief said 324; the measured bound count
  is 354, max opcode 367 = 0x16F), 0 bound opcodes without a `fn`, 0 FX names that
  `bg2ee/effects.ids` carries yet the registry fails to bind. The vendored
  `data/unhardcoded/bg2ee.js` `effects.ids` parses to the oracle's 355 entries with 0
  key-or-name differences.
  375 FX handler names declared, 353 bound, and all 22 unbound ones are names bg2ee's
  `effects.ids` does not carry (authoritative check in `p02-seams.mjs`: "DEAD: []").
- **verified clean: opcode handler ctx seams** — probe `p02b-seams.mjs`: the FX handlers
  dereference 42 distinct `ctx.<name>` seams; 16 have silent stub defaults and the rest are
  supplied; every one is either defaulted or filled on `fxctx` before
  `buildFxOpcodes(fxctx)` snapshots it (`boot.js:5122–5255`, the wave-19 W19-S1-01 ordering).
  A boot log capture (`p03-bootlog.mjs`) shows no `effect ctx seam … has no fxServices
implementation` line, i.e. the top-up loop never fell through.
- **verified clean: runtime effect-name lookups** — probe `p50-opnames.mjs` found 171
  `resolveEffect`/`hasEffect*`/`createEffect*` name lookups across 15 magic files; 17 names are
  not bound on BG2:EE and every one is either an IWD/PST-only name or an upstream-dead ref
  (`Bane`, `CastingGlow2`, `Death2`, `JumbleCurse`, the six `EyeOf*`, `IronSkins`, `Overlay`,
  `TortoiseShell`, `Protection:Opcode2`, `ProtectionFromEvil`, `ControlUndead`, `UmberHulkGaze`,
  and the two IWD `*Dec` bounces) — `GetSpecialSpell`/`RemoveAllEffects(-2)` behave the same way
  in GemRB because those names are absent from the oracle's own `bg2ee/effects.ids`.
- **verified clean: status-effect opcodes** — probe `p44-status.mjs` applying each opcode
  directly: `State:Helpless` sets `STATE_SLEEP|STATE_HELPLESS`, `State:Panic` `STATE_PANIC`,
  `State:Silenced` `STATE_SILENCED`, `State:Invisible` `STATE_INVISIBLE`, `State:Hasted`
  `STATE_HASTED`, `MirrorImage` sets `STATE_MIRROR` and `IE_MIRRORIMAGES` (recomputed from
  caster level: 2 for level 0), `StoneskinModifier` sets `IE_STONESKINS = 6`, and every one is
  cleared again when the 40-tick duration expires. `State:Hold` sets `IE_HELD` and the portrait
  icon rather than a `STATE_*` bit — which is what Actor.cpp:5346–5368 does, with `Immobile()`
  (Actor.cpp:6662–6666) reading `IE_HELD`; the probe confirms the port sets `IE_HELD` and not
  `STATE_HOLD`, and that this is the oracle's behaviour rather than a gap.
- **verified clean: status spells on real BG2:EE SPL data** — probe `p44-status.mjs`:
  `SPPR211` Silence sets `STATE_SILENCED` on caster and target (area projectile),
  `SPWI206` Invisibility sets `STATE_INVISIBLE` on the target, `SPWI212` Mirror Image gives
  `STATE_MIRROR` + 6 images on the caster, `SPWI408` Stoneskin gives 6 skins, `SPWI305` Haste
  sets `STATE_HASTED` on the caster through an area projectile. (`SPWI116` Sleep, `SPWI306`
  Hold Person and `SPWI205` Horror dropped their payload on the probe target because they are
  save-vs-spell gated and `CSTHIEF1` saved — see "not verified".)
- **verified clean: projectiles** — probe `p70-projectile.mjs` on AR0601: a travelling
  single-target projectile (`SPWI303` Flame Arrow, proj 3) lands and is consumed; an area
  projectile (`SPWI313` Skull Trap, proj 95) damages two of the three actors in the radius (5→1 each)
  and leaves the third alone because it was already dead at -57; the map's projectile list
  drains back to 0 as the casts resolve. The wave-19 `wave19-s4-projectile-once.test.js` pin exists for the
  single-application rule.
- **verified clean: `Spellbook` page/slot/charging surface** — `getSpellLevelCount`,
  `addSpellMemorization` gap fill (`Spellbook.cpp:631–658`), `getSpellMemorization` create-on-
  demand, `setMemorizableSpellsCount` 16-bit narrowing (`Spellbook.cpp:726,731–732`),
  `depleteLevel`, `findUnchargedSpell`, `copyFrom` with `NoClone`, `findSpellInfoByName`'s
  1-based per-type index, `addSpellInfo`'s `RequiredLevel` header pick and `generateSpellInfo`
  all match their oracle functions on inspection and on the probes above.

---

## Probes written (all under `grb-tmp/review20/magic/`, run through `npm run mem:guard`)

| probe                                                            | what it establishes                                                     |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `boot-ee.mjs`                                                    | shared BG2:EE boot (quiet logger, optional driven clock)                |
| `p00-smoke.mjs`                                                  | 354 opcodes bound, 513 names registered, 0 without `fn`                 |
| `p01-census.mjs`                                                 | FX names declared vs bound; unbound list                                |
| `p02-seams.mjs`, `p02b-seams.mjs`                                | `effects.ids` parity; handler `ctx` seam lifetime                       |
| `p03-bootlog.mjs`                                                | no `effect ctx seam … has no fxServices` line at boot                   |
| `p10-learn.mjs`, `p11-learn2.mjs`, `p12-int.mjs`, `p12b-int.mjs` | real-SPL learning, slot ceiling, `intmod` vs the wrong law              |
| `p20/p21-castwindow.mjs`                                         | casting countdown, delivery, cast-start depletion                       |
| `p22-disrupt.mjs`, `p23-disrupt2.mjs`                            | disruption by flag and by real damage                                   |
| `p30-catalog.mjs`                                                | real BG2:EE spell catalogue (names, targets, projectiles, opcode lists) |
| `p41/p43/p44-status.mjs`                                         | status spells end to end + every status opcode directly                 |
| `p50-opnames.mjs`                                                | 171 effect-name lookups vs the bound opcode set                         |
| `p60-queue.mjs`                                                  | timing modes, permanent-vs-limited, dispel order, tick base             |
| `p70-projectile.mjs`                                             | travelling and area projectile delivery, damage landing                 |
| `p80-api.mjs`                                                    | `setFindSpellTypeResolver` returns void                                 |
| `p90/p91-splspec.mjs`                                            | real `splspec.2da`: 50 entries, flag census, case-insensitive lookup    |

Tests run this session (via the memory guard): `wave19-s3-findspelltype.test.js`,
`gui-item-description.test.js`, `batch69-scriptable-casting.test.js`,
`spellbook-dump.test.js` → **27 pass, 0 fail**.

---

## Not verified / needs data

- **IWD2 `LearnSpell` multi-book path on real data** — BG2:EE is not `IWD2Style`, so
  `Spellbook.learnSpell`'s resolver arm cannot be reached; coverage is the unit suite only
  (which passes). No IWD2 install is present locally.
- **Chain / cone / bouncing projectiles** — the sampled BG2:EE spells used only single,
  area-extension and cluster defs; no chain definition was exercised. A PRO-table census over
  all `SPWI*`/`SPPR*` projectile ids is the right next probe.
- **Save-gated status spells** — Sleep, Hold Person and Horror delivered nothing to
  `CSTHIEF1`, consistent with a successful saving throw but not proof of one; a target with
  known-failing saves (or `CheckSaves` forced) is needed to separate "save negated it" from
  "the payload never arrived".
- **`concentr.2da` CHECK_MODE variants 1–4** — BG2:EE ships CHECK_MODE 0 only, so the four
  branch bodies in `checkSpellDisruption` are ported but unexercised on real data.
- **Wild surge / sequencer / contingency / spell-protection (PfMW, globe, spell trap) and
  dispel-on-cast against a protected creature** — read but not driven; out of the probe budget
  for this round.
- **The 159 registered-but-unbound effect names** — spot-checked as other-game names; a full
  one-by-one adjudication against the oracle's per-game `effects.ids` was not done.
- **Boot warnings noticed but not chased** (other slices): `ResourceManager: Couldn't find PRO
'SPCONEFI'`, and `VFS: ResolveCase failed …/Documents/Baldur's Gate II - Enhanced Edition`.
