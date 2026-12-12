# Wave 20 review — slice 01: combat (attack chain, THAC0/AC/APR, damage, saves/resists, death)

Round 20, 2026-12-08. Repo `6fd42a80` (r2207), oracle `_blobs_/gemrb-master/gemrb/`,
real data `_blobs_/Baldur's Gate II Enhanced Edition` (BG2:EE).

## Verdict

1. **The combat engine itself is clean.** Every law in this slice that I could execute —
   THAC0 composition, AC composition (armour → deflection, shield → generic, style → AC_BASE),
   APR/InitRound swing counts, the strict `d20 + defense > thac0` hit check incl. the exact
   boundary and nat-1/nat-20, damage dice + STR + crit doubling, the five saves with Luck,
   resistances (100 % absorb, >100 % heal, negative = vulnerability, signed CRE bytes),
   death/REALLYDIED/chunking and resurrection — produced the upstream answer on real BG2:EE data.
2. **No P0/P1/P2 finding.** I found no game-breaking, mechanic-wrong or visibly-wrong behaviour
   in this slice. The defects are all in the _record_: the mechanics page that documents combat
   (`docs/engine/mechanics/combat/attack-resolution.md`) describes a superseded, much weaker implementation, and 90
   evidence links across `specs/`+`mechanics/` point at a `packages/sim/` tree that no longer exists.
3. **The "weapon-style AC is dead on BG2" claim is false**, on both halves: the block is ported
   (`Actor.js:4709–4725`) and live (probe p7: single-weapon 2 stars takes defense 8 → 6), and
   BG2:EE genuinely ships weapon-style proficiencies that a levelling PC spends points on.
4. **Two test gaps matter**: the hit-check identity/boundary has no value pin at all, and the
   style-AC limb is only ever exercised through stubbed seams — a regression in either would keep
   the whole suite green.
5. Real-data coverage _is_ genuine for the chain end-to-end (r1340 passes, I ran it: 2/2), but it
   pins "an attack happened and HP dropped", not the numbers.

## Rows

```
Id:      R20-CB-01
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: combat/APR (docs)
Port:    docs/engine/mechanics/combat/attack-resolution.md:24–26
Oracle:  core/Scriptable/Actor.cpp:6814–6850 (InitRound), core/Scriptable/Actor.cpp:7367 (round gate)
Finding: The page says "The sim batches the swings once per 60 GameTime ticks. It omits the
         individual initiative delays and dual-wield and monk APR bonuses." All three statements
         are wrong for the current engine: the round length is `ATTACK_ROUND` from gametime.2da,
         which is 100 in BG2/BG2:EE (packages/engine/src/data/unhardcoded/bg2ee.js:1068, the
         disc's own table), the initiative delay is implemented exactly as upstream
         (Actor.js:8087–8112 — weapon speed + `luckyRoll(1,6,-4,LR.NEGATIVE)` clamped to 0..10,
         `Timers.nextAttack` = `attack_round_size*spdfactor/(attacksperround*10)`), and the
         dual-wield / monk APR terms are in `getNumberOfAttacks` (Actor.js:2242–2266, upstream
         Actor.cpp:6689–6714). A reader tuning combat who trusts the page gets the round length,
         the swing cadence and the available APR levers wrong.
Evidence: probe grb-tmp/review20/combat/p20-apr.mjs — driving the real `Actor.performAttack` for
         1000 game-time units on an AR0400 actor gave 10 swings (1 per 100-tick round) at APR byte
         2, 15 at byte 3 (2,1,2,1…), 20 at byte 4, 25 at byte 5 (3,2,3,2…), 35 at byte 7 (4,3,…),
         0 at byte 0; p28 measured the delay itself (`nextAttack` = 31561 from a 31511 round start).
         1 swing per 60 ticks would have produced ~16 swings at byte 2.
Status:  open
```

```
Id:      R20-CB-02
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: combat/critical, proficiency, backstab (docs)
Port:    docs/engine/mechanics/combat/attack-resolution.md:50–54
Oracle:  plugins/FXOpcodes/FXOpcodes.cpp:980–1035 (style/AC), Actor.cpp:9620–9695 (ModifyWeaponDamage crit), GameData.cpp:858–875 (stylbonu)
Finding: "Natural-20 success in the sim does not model GemRB's full critical-hit handling …
         Weapon specialization, style bonuses, and full backstab damage are further port gaps."
         Every one of those is implemented and live: weapon specialization (wspecial.2da through
         `getWSpecialBonus`, Actor.js:6578–6588 + `getNonProficiencyPenalty`), style bonuses
         (stylbonu through `getWeaponStyleBonus`, Actor.js:6979–7030 and the AC limb at 4709),
         crit doubling with `critmulti`, helmet aversion and Dirty Fighting
         (Actor.js:9620–9650), and backstab (`getSneakAttackDamage`, Actor.js:7095–7170).
         The consequence is a false "not implemented" signal for three core combat mechanics.
Evidence: probe p7 (grb-tmp/review20/combat/p7-compose.mjs) on the real disc: 2 stars →
         `dmgBonus 2`, `toHit 12→10`; 5 stars → `dmgBonus 5`, `speed −3`, `toHit 8` — the disc's
         own wspecial rows (0,0,2,3,4,5 damage / 0,0,1,3,3,3 THAC0 / 0,0,0,0,−1,−3 speed).
         p23: `modifyWeaponDamage(10, crit=true)` → 24 with a real dagger (`critmulti` 2), and
         `defense` for single-weapon 2 stars 8 → 6. Style AC per probe p24/p25: plate sets
         deflection −9, small shield generic −1, chain −5.
Status:  open
```

```
Id:      R20-CB-03
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: combat/ranged (docs)
Port:    docs/engine/mechanics/combat/attack-resolution.md:73–76
Oracle:  core/Scriptable/Actor.cpp:9880–9920 (UseItem ranged payload), core/Inventory.cpp (find*Ranged*)
Finding: "The browser's ranged path uses a reach heuristic to launch a projectile … Launcher/
         ammunition selection, consumption, ranged attack modifiers, and full projectile-hit
         timing need their own port." That was the pre-engine `sim` design. The port now runs
         upstream's ranged path: `useItem(slot, -2, …)` builds the real Damage effect from the
         launcher's extended header, `addWeaponEffects(proj, fxRangedRef)` attaches the launcher's
         enchantment/prof effects (Actor.js:10700–10720), ammunition is found by
         `findRangedProjectile`/`findTypedRangedWeapon` in Inventory, and the projectile is fired
         on animation frame 8 by `updateActorState` (Actor.js:10255–10275).
Evidence: r1340-combat-ee.test.js (I ran it: 2/2 pass) asserts a projectile flies and the payload
         lands; probe p19/p13 show `[Missed]`-style ranged misses still `useItem(…, UI_MISS)`.
         The dead "ranged attack dispatch" link (combat.md:77) points at the removed file.
Status:  open
```

```
Id:      R20-CB-04
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: combat/death (docs)
Port:    docs/engine/mechanics/combat/attack-resolution.md:80–84
Oracle:  core/Scriptable/Actor.cpp:5613–5752 (Die)
Finding: "GemRB's `Actor::Die` also has kill credit, XP, morale, and reputation side effects; that
         full chain is outside the current combat port." It is inside: `die()` (Actor.js:4781–4949)
         implements the once-only REALLYDIED guard, the cure effects, Gore/chunkActor, the GEN_DEAD
         write, die/died triggers, `LastKilled` + killer `Killed()` trigger + morale +3, party
         `PartyMemberDied`, `processKillXP`, innocent/Flaming-Fist/evil reputation mods,
         `releaseCurrentAction`, PM_KILLED, EXTRACOUNT and the plot-critical DeathWindowPlot.
Evidence: line-by-line vs Actor.cpp:5613–5752 (both quoted in the rows above); probe p11 shows
         `verify: die()` sets REALLYDIED and `checkOnDeath` sets STATE_DEAD; p30 shows the corpse
         state a real death leaves (REALLYDIED|JUSTDIED|STATE_DEAD, GENERAL=3) is what
         `resurrect()` and op 17 clear.
Status:  open
```

```
Id:      R20-CB-05
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: docs/evidence links
Port:    docs/engine/mechanics/combat/attack-resolution.md:57, :77, :89; docs/engine/mechanics/magic/spellcasting.md:58, :98; docs/engine/mechanics/combat/saving-throws.md:15, :137, :146
Oracle:  n/a (port-side tree)
Finding: 90 references under `docs/engine/mechanics/` + `docs/engine/mechanics/` point into
         `packages/sim/…` (`src/spells.js`, `src/script-actions.js`, `test/defense.test.js`,
         `test/combat.test.js`, `test/saving-throws.test.js`, …). `packages/sim` does not exist
         (`ls packages/` → engine, platform-node, platform-web, sdl). The whole "evidence" half of
         the combat and magic mechanics pages therefore cites nothing, so a reader cannot check
         any claim in them — which is how the four stale claims above survived.
Evidence: `ls packages/sim` → "No such file or directory"; `grep -rn packages/sim
         docs/engine/mechanics/*.md docs/engine/mechanics/*.md | wc -l` → 90.
Status:  open
```

```
Id:      R20-CB-06
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: combat/AC (docs)
Port:    docs/engine/mechanics/characters/stat-modifiers.md:815–817 (item 20)
Oracle:  core/Scriptable/Actor.cpp:7243–7263 (GetDefense style block), core/GameData.cpp:858–875
Finding: "The weapon-style AC block (`Actor.cpp:7247–7263`) is documented dead (no
         proficiency-star writers on BG2) rather than ported." Both halves are false. It *is*
         ported (Actor.js:4709–4725, with the `isDualWielding`/`getWeapon`/`usedWeaponPresent`/
         `getStars`/`getWeaponStyleBonus` seams whose defaults ARE the actor's own law,
         Actor.js:3075–3080), and BG2:EE ships the proficiencies: weapprof.2da rows 28–31 are
         2HANDED=111, SWORDANDSHIELD=112, SINGLEWEAPON=113, 2WEAPON=114 with their own strrefs,
         and the level-up picker writes them (`LUProfsSelection.js` `ProfsSave` →
         `setPlayerStat(profID)`), which is the only writer a shipped CRE cannot provide because
         the CRE v1.0 proficiency block ends at stat 109. A PC who takes Single Weapon Style **
         therefore gets the AC bonus, and that is correct.
Evidence: probe p5 (weapprof dump: row 30 = SINGLEWEAPON, column 0 = 113) and p2 (`stylbonu`
         resolves on the disc: SINGLEWEAPON-1 AC_BASE −1, −2 AC_BASE −2, SWORDANDSHIELD-1/2
         AC_MISSILE −2/−4). p7 live: single-weapon stars 0 → defense 8, stars 2 → defense 6.
         p3 census: 0 of 4735 shipped CREs carry 111–114 (they cannot — the format has no slot),
         which is what the "no writers" claim mistook for "dead".
Status:  open
```

```
Id:      R20-CB-07
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    STALE
Subsystem: combat/damage, defence (docs)
Port:    docs/engine/mechanics/items/equipment-effects.md:186–191
Oracle:  core/Scriptable/Actor.cpp:4729–4782 (ConvertDamageType), :7243–7300 (GetDefense)
Finding: One paragraph carries four wrong "unported" claims plus a citation of a symbol that does
         not exist: "resistances are unported" (they are: `convertDamageType` reads `getResistance`
         for headers 6/7/8, Actor.js:4630–4675), "weapon-style bonuses … unported" (Actor.js:4709),
         "`WEAPON_BYPASS` … unported" (Actor.js:4728–4734), "the invisibility/DEX terms …
         unported" (Actor.js:4743–4755), and "implemented in `combat.js`
         `defenseModVsDamageType`" — no such module or symbol exists in the tree.
Evidence: `grep -rn defenseModVsDamageType packages` → no hits; `grep -rn "isDualWielding?:"
         Actor.js` etc.; probe p21 exercised the resistance limb end-to-end (fire 100 % → 0 damage,
         150 % → heal, −50 % → 30 from 20), probe p7 exercised the style/BYPASS limbs.
Status:  open
```

```
Id:      R20-CB-08
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    DEAD
Subsystem: progression/proficiencies (feeds combat AC)
Port:    packages/engine/src/GUIScripts/LUProfsSelection.js:412 (`setupProfsSelection`)
Oracle:  GUIScripts/LUProfsSelection.py:429–451 (ProfsSave), :60–313 (SetupProfsWindow)
Finding: `setupProfsSelection` is implemented, exported and never called (no caller anywhere in
         `packages/` or `apps/`); the live path is `setupProfsWindow` from
         GUIScripts/LevelUp.js:264 with `sel?.save(pc)` on Done (LevelUp.js:338). The dead twin is
         not merely redundant: its `save()` writes `actor.setBase(profID, old | current)` directly
         and therefore skips the BG2/EE half of ProfsSave — the `DispelEffect("Proficiency")`
         reapply on chargen and the `ApplyEffect("Proficiency", SaveProf, ProfID)` that the pip
         effect carries. Any future caller would silently produce a PC whose proficiency pips are
         invisible to the effect stack (and, for dual class, whose back-bits are not shifted).
Evidence: `grep -rn "setupProfsSelection(" packages/engine/src | grep -v "export function"` → empty;
         the doc comment at LUProfsSelection.js:410–411 still says "kept for the LevelUp window
         until it moves onto setupProfsWindow", but LevelUp.js:264 already moved.
Status:  open
```

```
Id:      R20-CB-09
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    TEST-GAP
Subsystem: combat/hit check
Port:    packages/engine/src/core/Scriptable/Actor.js:8242–8265 (the hit check)
Oracle:  core/Scriptable/Actor.cpp:7565–7574
Finding: No test asserts the hit law. r1340-combat-ee.test.js:138–146 and
         boot-combat.test.js:210–226 assert only that a projectile flew, that `LastDamage > 0`,
         that HP dropped and that an `attack-roll` diagnostic exists; `r1332-verify.test.js:325`
         pins only that a crit cleared by ModifyWeaponDamage degrades. Changing
         `roll + rollMod > threshold` to `>=` (one extra boundary hit in twenty) leaves every
         assertion in the suite true — while the mechanics page calls this same strictness the
         proof of the op-54 direction. The 1/20 boundary is exactly the case that must be pinned.
Evidence: probe p26 (grb-tmp/review20/combat/p26-hitlaw.mjs): 60 live rolls on AR0400 at five AC
         values, `hit === (roll + defense > toHit)` for every non-critical roll, 5 natural 1s all
         missing; probe p27 pins the boundary itself by forcing only the attack roll: roll 5 →
         miss (12 vs 13), roll 6 → miss (13 vs 13), roll 7 → hit (14 vs 13), roll 1 → miss,
         roll 20 → critical hit. `grep -rn "roll + .* >" packages/engine/test` → no hits.
Status:  open
```

```
Id:      R20-CB-10
UTC:     2026-12-08T21:20Z
Severity: P3
Kind:    TEST-GAP
Subsystem: combat/AC (style limb)
Port:    packages/engine/test/combat-info.test.js:299–312
Oracle:  core/Scriptable/Actor.cpp:7243–7263
Finding: The one test that claims to cover the single-weapon style AC limb stubs every seam it is
         supposed to verify — `getStars: () => 2`, `getWeaponStyleBonus: () => 3`,
         `usedWeaponPresent: () => false` — and then asserts `getDefense(0) === 13`. It proves the
         three seam reads are summed, not that the real `stylbonu` row, the real proficiency stat
         id (113) or the real shield-hand test ever answer. That is why R20-CB-06's "dead on BG2"
         claim could coexist with a green suite: a regression that pointed `getStars` at the wrong
         stat, or wired `getWeaponStyleBonus` to nothing, would keep this test green.
Evidence: combat-info.test.js:299–312 (seams above); the real path is exercised only by probe p7
         (single-weapon 2 stars → defense 8 → 6 on the BG2:EE disc) and p24/p25 (plate →
         deflection −9, shield → generic −1).
Status:  open
```

## Verified clean (do not re-audit blindly)

- **verified clean: THAC0 base per class/level** — `CharGen.js:793–810` reads thac0.2da; probe p7
  printed BaseStats.TOHIT == `thac0.2da[CLASS]` col 9 for MAGE 18, FIGHTER 12, CLERIC 16,
  THIEF 16, PALADIN 12, F/M 12, F/C 12, F/T 12, F/M/T 12, C/M 16 (the BG2:EE class-id mapping is
  the disc's own: clastext.2da PALADIN=6, RANGER=12, DRUID=11 — not the AD&D order).
- **verified clean: THAC0 composition** — weapon THAC0 (`extHeader.THAC0Bonus`), proficiency
  (wspecial col 0: +1 at 2 stars, +3 at 5), strength (strmod col 0: +1 at 18, +3 at 18/100, +7 at 25) and the non-proficiency penalty all enter negated, exactly as Actor.cpp:6985–6995/7089–7091
  and `ToHitStats::RefreshTotal` (probe p7: 13 → 10 → 8 → 4; probe p23 STR sweep).
- **verified clean: hit check, strictness and extremes** — probe p26/p27 (above). Natural 20 is a
  critical hit (`critical = criticalroll >= sides`), natural 1 never hits, immutable/sleeping
  targets auto-hit (Actor.js:8248–8253, upstream :7567–7573).
- **verified clean: AC composition** — `getDefense` (Actor.js:4684–4765) vs Actor.cpp:7219–7318:
  damage-type AC stat, style bonus, BYPASS / ReverseToHit arms, invisibility ±DEX, PST tail,
  `bonusAgainstCreature`. Live values (probe p24/p25): bare AC 6 = natural 10 + DEX −4 (dexterity
  18); chain mail AC 5 → deflection −5; full plate AC 1 → deflection −9 and DEX capped to 0; small
  shield → generic −1; `Modified[IE_ARMORCLASS]` always equals `AC.GetTotal()`.
- **verified clean: APR / InitRound** — probe p20 measured 1/1/1/2+1 alternating/2/3+2/4+3/0
  swings per 100-tick round for APR bytes 1/2/3/4/5/7/0, i.e. `(apr+bit)>>1` with the true-zero
  exemption; unit-pinned by r1557-actor-round-cluster.test.js:129–152. Haste doubles/+1s the
  doubled slot as upstream (`applyHasteApr`, Actor.js:3743–3762, called at :3906; probe p28: APR
  byte 2 → 4 with STATE_HASTED).
- **verified clean: BAB2APR is IWD2-only (dead on BG2 by upstream design)** — probe p28 shows
  `setBaseAPRandAB` called once and `bAB2APR` **0 times** across a BG2 `getCombatDetails`; the
  r1348 truncation boundary (BAB 0, decrement 5 → APR 1) is nonetheless correctly pinned by
  r1348-bab2apr.test.js:24–34 (I ran it: pass).
- **verified clean: damage rolls, STR and crits** — dice + header bonus + wspecial
  (`getCombatDetails`), then STR through `weaponDamageBonus` in `modifyWeaponDamage` (probe p23:
  10 injected dice + STR 18 → 12; crit → 24; real dagger `critmulti` 2), the ≤0 → 1 floor, the
  AltDice/`MC_LARGE_CREATURE` branch (Actor.js:8185–8205 vs Actor.cpp:7550–7560).
- **verified clean: saving throws** — the five categories in upstream order
  (`SAVING_THROWS`, Actor.js:434–440, pinned by actor-saves.test.js:351), dice cached per
  `IF_USEDSAVE` cycle from `SAVING_THROW_DICE_SIDES` (probe p21: misc rule = 20), 2ed law
  `roll + modifier + Luck >= stat` with the boundary exact (probe p21: DC 10 → success pattern
  `000011111111` for rolls 0..11 in **all five** categories), rate-limited feedback and
  prevType/prevRoll bookkeeping (Actor.js:3203–3242 vs Actor.cpp:3279–3312).
- **verified clean: resistances** — `handleDamageTypeMods` vs Actor.cpp:7816–7876: dmginfo row by
  damage bit (probe p22: 16 rows, DAMAGE_MAGIC's resist stat is MAGICDAMAGERESISTANCE 73, **not**
  RESISTMAGIC 18 — so "100 % magic resistance" correctly does not soak a magic _damage_ hit),
  `resisted = damage*resistance/100` truncating, 100 % → `DR_IMMUNE`, ≤0 → heal under
  HEAL_ON_100PLUS, the `abs(resistance) > maximum_values` buggy-data guard. Probe p21 live: fire
  100 % → damage 0 / resisted 999999 / HP unchanged; 150 % → −10 (heal, capped by max HP);
  −50 % → 30 damage (vulnerability); slashing 30 % → 14. The signed-byte import law is real and
  correct: 127 shipped CREs carry a negative resistance byte (ELEKUO01 fire −25 / magicfire −25,
  ARNTRA06 missile −48) and the port reads `readByteSigned` (CREImporter.js:1388).
- **verified clean: resistance opcode direction** — ops 27–31/84–89 are one `BASE_MOD`/`STAT_MOD`
  body (`makeBaseOrStatModifier`, handlers.js:398–404) with **no sign flip** (bonus-form
  percentages), op 31 → `IE_MAGICDAMAGERESISTANCE` (73) + `FX_APPLIED` (handlers.js:451–455 vs
  FXOpcodes.cpp:2098–2125); the family and its "own stat, no neighbour" property are pinned by
  r1794-fx-pins-resistance-family.test.js:63–90 (I ran it: pass). `fx.Resistance === 1` is the
  gate for the MR roll (EffectQueue.js:1374–1381 vs EffectQueue.cpp:1105).
- **verified clean: death / REALLYDIED / chunking / resurrect** — `die` (Actor.js:4781) and
  `checkOnDeath` (:5478) vs Actor.cpp:5613–5752 / :5826–5925 including the APP_* death counters
  (all APP_* values match Actor.h:199–212), chunk-below-threshold with `dmginfo` CHUNKING+1 and
  the PC-20 override (Actor.js:4400–4415 vs :4428–4443), the chunked-corpse 2×tps removal timer,
  and `Resurrect` (Actor.js:3606–3640 vs :5455–5508). Probes: p11 (lethal damage → die() →
  REALLYDIED; a second hit is swallowed by the REALLYDIED guard at Actor.js:4197), p30
  (`resurrect()` on a real corpse → hp 1, STATE_DEAD/REALLYDIED/JUSTDIED cleared, GENERAL
  HUMANOID; op 17 with the 0x10000 bit → same), p12 (the `Timers.checkHP == 2` gate that makes an
  un-ticked corpse take no death is upstream's own guard, Actor.cpp:1148).
- **verified clean: the hit chain end-to-end on real data** — `performAttack` (Actor.js:8020–8365)
  vs Actor.cpp:7353–7668 line for line (round gate, `attackcount`, `attacksperround`,
  puppet/concealment, `damage`→`useItem`), `useItem` (:10643–10737) vs :9819–9922 including the
  `ConvertDamageType(...)<<16` Damage effect and the frame-8 launch in `updateActorState`
  (:10255–10275 vs :7915–7935), `fxDamage` (handlers.js:5769–5808) vs FXOpcodes.cpp:1372–1413
  with the Parameter3 hitter extension wired in boot (`boot.js:3003`), and `damage` →
  `modifyDamage` → `handleDamageTypeMods` → `setBase(IE_HITPOINTS)` → `pcf_hitpoint`
  (Actor.js:4528-equivalent at :4446 vs Actor.cpp:4528). r1340-combat-ee.test.js **is a real pin
  of the chain** (I ran it: 2/2 pass) — projectile flew, `LastDamage` written, HP dropped, death
  with REALLYDIED, and no combat-path ERROR line.
- **verified clean: AC/THAC0 objects** — `CombatInfo.js` (ArmorClass/ToHitStats, `setBonusInternal`,
  `HandleFxBonus`, `GetTotalForAttackNum`) matches CombatInfo.cpp:1–323 including the 3ed
  cancel-out logic and the `Modified[IE_ARMORCLASS]`/`BaseStats` mirroring.
- **verified clean: the resistance/save tests themselves** — 53 tests across r1348, r1545, r1546,
  actor-saves, effectqueue-resist, r1794, r1796, r1552, r1553, r1602, r2075 all pass under the
  memory guard (I ran that set).

## Probes written (grb-tmp/review20/combat/, gitignored)

| probe                                                                                                                | what it establishes                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boot.mjs`                                                                                                           | shared BG2:EE boot (NodeFilesystem + logger capture)                                                                                                                                                                                        |
| `p1-inventory.mjs`, `p4-prof-dump.mjs`                                                                               | real CRE combat stats (tohit/AC/APR/saves/proficiencies)                                                                                                                                                                                    |
| `p2-tables.mjs`, `p5-weapprof.mjs`, `p8-clastext.mjs`, `p22-dmginfo.mjs`                                             | the real tables resolve (stylbonu, wspecial, clasthac, dmginfo, weapprof, clastext)                                                                                                                                                         |
| `p3-prof-census.mjs`                                                                                                 | 4735 CREs scanned: none can carry style proficiencies (format), 127 carry negative resistances                                                                                                                                              |
| `p6-thac0.mjs`, `p7-compose.mjs`                                                                                     | THAC0 composition per class + weapon/prof/STR deltas + style AC live                                                                                                                                                                        |
| `p23-ac-dmg.mjs`, `p24-ac2.mjs`, `p25-ac3.mjs`                                                                       | armour/shield/style AC composition through the real slots                                                                                                                                                                                   |
| `p20-apr.mjs`, `p28-luck-haste.mjs`                                                                                  | swings per 100-tick round per APR byte, haste APR, LuckyRoll luck caps, bAB2APR inert on BG2                                                                                                                                                |
| `p26-hitlaw.mjs`, `p27-boundary.mjs`                                                                                 | the strict hit law over 60 live rolls and the exact d20 boundary                                                                                                                                                                            |
| `p21-saves-resist.mjs`                                                                                               | five saves at the boundary, Luck, resistances 100/150/−50 %, negative-resistance census                                                                                                                                                     |
| `p10-death.mjs`, `p11-death2.mjs`, `p12-pcf.mjs`                                                                     | death/REALLYDIED/chunking and the `checkHP == 2` gate                                                                                                                                                                                       |
| `p29-resurrect.mjs`, `p30-res2.mjs`                                                                                  | resurrect law and the op-17 0x10000 bit on a real corpse                                                                                                                                                                                    |
| `p13-chain.mjs` … `p19-direct.mjs`, `p14-why.mjs`, `p15-timer.mjs`, `p16-order.mjs`, `p17-bisect.mjs`, `p18-adv.mjs` | driving the live chain on AR0400 (harness archaeology: `GlobalTimer.update` only advances the clock outside a dialog, and the WORLDMAP master script leaves `inDialog()` true in a headless probe — hence the direct `performAttack` drive) |

## Not verified / needs data

- **Ranged launcher + ammunition consumption on a real bow**: I verified the law and the code path
  (`useItem(slot,-2,…)`, `findRangedProjectile`, `addWeaponEffects(fxRangedRef)`) but did not fire
  an arrow on a real bow — my probes all used melee. `unverified`.
- **Backstab through the full attack** (multiplier applied because the thief is hidden): I verified
  `modifyWeaponDamage`'s crit doubling and `getSneakAttackDamage`'s gates by reading, and could not
  make the live multiplier fire without first driving `STATE_INVISIBLE`/`isBehind`. `unverified`.
- **`Interface::ApplySpell` for raise-dead (SPPR501)**: calling the `applySpell` service on a real
  corpse returned `undefined` and changed nothing; that seam is the spell-casting slice (it likely
  wants a projectile travel tick), so I did **not** treat it as a combat finding. The resurrect
  law and the op-17 bit were verified directly instead. `unverified at the spell-application seam`.
- **Traps/`Trigger` damage and `SyncDamage`-style script damage** are outside this slice.
- **`MC_IGNORE_RETURN` / EE chunking disable** is read but I did not find a shipped CRE using it.
