# Audit — gameplay mechanics (2026-12-14)

Scope: the player-facing rules I own — combat resolution (to-hit, AC, damage, APR, initiative,
criticals, saving throws, weapon immunities), actor stats and their derived recomputation, effects
(`Effect.js`, `EffectQueue*`, `OpcodeRegistry.js`, FX/IWD/PST handlers), spell memorization/casting and
disruption, progression (XP, `LevelUp.js`, `DualClass.js`), movement/pathfinding/travel, and
dialog/journal flow. Method: (1) the permanent soak probes against real BG2:EE data, `INVARIANTS=1`, and
a GemRB-oracle explanation for every breach; (2) a code-vs-oracle pass over the numbers a soak cannot
see — the to-hit/AC pipeline (`GetCombatDetails`, `GetProficiencyBonus`, `GetDefense`, `CombatInfo`'s
bonus folding), `GetSavingThrow` + the save gate, the disruption trio, `GetXPLevel`/`AddExperience`/
`ProcessKillXP`, HP adjustment + the delayed clamp, APR/round arithmetic, the pathfinder retry budget,
resurrection and level drain, the FX/IWD/PST opcode descriptor tables, `fx_find_traps`, `Journal`;
(3) the mechanics pages that carry the current law for those rules, claim by claim against the pinned
checkout (`_refs_/gemrb-master`) and the port. Corpora: `_blobs_/Baldur's Gate II Enhanced Edition` —
all 423 areas x 200 ticks, all 1648 SPL, all 2867 ITM, every CRE and DLG in its key.

Every command was run through the rule-22 memory guard.

## Findings

| id     | severity | subsystem · port location                                                        | oracle cite                                                               | finding + evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | proposed fix                                                                                                                                                                                                                                                                                                                                                                        |
| ------ | -------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MECH-1 | P4       | docs · `docs/engine/mechanics/combat/resurrection.md`, § "Opcode", 3rd paragraph | `Actor.cpp:11482–11510`, `:3139`; `FXOpcodes.cpp:4857–4858`, `:4890–4912` | The page says `IE_DETECTILLUSIONS` is "refreshed from the skill columns (`Actor.cpp:3139`, `Actor.js:9149`) and **read by `IsInvisibleTo`** (`Actor.cpp:11500–11505`)". `IsInvisibleTo` does not read that stat: its span `11500–11505` is the `canSeeInvisibles` block, `canSeeInvisibles = checker2->GetSafeStat(IE_SEEINVISIBLE)` (`:11503`). `IE_DETECTILLUSIONS` occurs **once** in all of `Actor.cpp` — the skill refresh at `:3139` — and its only behavioural reader in the engine is `fx_find_traps`: `diSkill = target->GetStat(IE_DETECTILLUSIONS)` (`FXOpcodes.cpp:4857–4858`) feeding the illusion sweep `if (diSkill < check) continue; … CureInvisibility(); RemoveLevelEffects(level, RL_MATCHSCHOOL, 5, …)` (`:4890–4912`), i.e. op 150 `FindTraps` with Parameter2 = 1. The port is correct on both counts (`Actor.js:7952–7972` reads `IE_SEEINVISIBLE` at `:7968`; `handlers.js:5100–5171` is the real sweep, `diSkill` at `:5114–5115`, test at `:5153`), so this is documentation-only — but it tells a reader the wrong mechanism for "what reveals an illusion", and the page never mentions `FindTraps` at all. | Replace the last two clauses with the real reader: "…and read only by the `FindTraps` illusion sweep (`FXOpcodes.cpp:4857–4858` for the skill, `:4890–4912` for the sweep; port `handlers.js:5100–5171`), where `diSkill < neighbour->LuckyRoll(1,100,0,LR_NEGATIVE)` cures the illusion". Drop the `IsInvisibleTo` cite — the stat it reads there is `IE_SEEINVISIBLE` (`:11503`). |

No P0–P3 defect was provable in this scope this round. Everything else I checked is listed below so a
later round does not re-dig it.

## Needs owner decision

- **`scripts/soak-area.mjs`'s `INVARIANTS=1` fires on a paused area.** The run reported
  `189x (1 areas, e.g. AR2500) INVARIANT hp 146 > max 124 (c6elhan)`. Cause, reproduced with
  `grb-tmp/probe-hp-max.mjs AR2500`: AR2500's area script soft-pauses the game (`eng.isPaused() === true`
  every tick, `gameTime` frozen at 31500), and the delayed HP clamp it relies on
  (`Actor.cpp:2822–2836`; port `Actor.js:3966–3975`) is gated on `checkHPTime != game->GameTime`, so it
  cannot run while game time stands still. `c6elhan`'s CRE ships current HP 146 with max 106 and an
  effect raises the max to 124; with a moving clock the clamp lands the next tick (`grb-tmp/probe-clock.mjs
AR0604` shows `gameTime` advancing; the same probe on AR2500 with a party added shows `paused=true`).
  The port is faithful, the row is a probe artefact. **Decision:** should `checkInvariants` skip paused
  areas (the probe already has that skip for its `MOVE=1` legs, `soak-area.mjs:243–245`), or start the HP
  grace period only once the clock has advanced? I did not touch the probe (read-only round).
- **Two more `INVARIANTS` rows are data or probe shapes.** `position 2568,1270 outside 2560x1920 (P2)` is
  the probe's own third party member at `entrance.x + 60` when the entrance is against the east edge
  (`soak-area.mjs:145–150`); `position 1074,3547 outside 2560x1920 (None)` is OH6200's own `Pheasant`
  ARE record — `grb-tmp/probe-oob.mjs OH6200` lists `Pheasant x=1074 y=3547` before any port logic runs,
  and `Actor::SetPosition` (`Actor.cpp:5139–5156`) clamps nothing upstream either.
- **"Mod[IE_HITPOINTS] != Base" is not an invariant either.** A copied variant of the soak
  (`grb-tmp/soak-inv.mjs`) also checked the `ArmorClass`/`ToHitStats` mirrors (clean over 423 areas x 60
  ticks) plus `Modified[IE_HITPOINTS] === BaseStats[IE_HITPOINTS]`, which fired twice
  (`AR0011 Khalidd`, `AR6003 bazpat02`, `mod=10 base=13`). Reproduced and traced with
  `grb-tmp/probe-hpmirror.mjs AR0011`: no `setBase(IE_HITPOINTS)` ran that tick, i.e. the write is one of
  the raw `BaseStats[IE_HITPOINTS] =` sites, and upstream has the same ones — `BaseStats[IE_HITPOINTS] +=
damage` in the inverted-drain limb (`Actor.cpp:4519–4521`, port `Actor.js:4511`) and the PCF-less
  `NewBase` paths. Both engines carry the one-tick staleness until `RefreshEffects` rebuilds `Modified`,
  so these two rows are faithful behaviour, not a port bug; the `AC`/`ToHit` half of the check is the
  useful one and is clean.
- **Two cross-scope observations from these soaks, recorded but not proven — they belong to the
  resources subsystem, not to gameplay.** (a) `ERROR [Streams] Invalid seek position: 14724 (limit:
8000)` fires 2x in the area soak (OH7000) and 3x in the creature soak (OHHGHST1 among them). The
  message and the `StreamError` return are upstream's own (`SlicedStream.cpp:70–78`, port
  `SlicedStream.js:64–76`), so what is wrong is the _offset_, i.e. some reader (or that data) asks an
  8 KB resource for byte 14724 — a follow-up needs the stream's owning resource name, which neither log
  carries (upstream does not either). (b) `Nonexistent random item (bad table entry) detected: 212`,
  `: \u0001`, `: NONE` in OHDFAER/OHDTERP alongside the ordinary `RNDMAG03` misses. The message is
  upstream's (`Interface.cpp:3427`) and the port's `resolveRandomItem` mirrors it, so the values are
  either in the data or come from a mis-read random-item payload; `212` and a raw `0x01` do not look like
  resrefs. Both need the resource-parser owner to resolve the name behind the number before they can be
  called a defect.

## Reproduce

```sh
# MECH-1
grep -c "IE_DETECTILLUSIONS" _refs_/gemrb-master/gemrb/core/Scriptable/Actor.cpp        # -> 1
grep -n "IE_DETECTILLUSIONS" _refs_/gemrb-master/gemrb/core/Scriptable/Actor.cpp        # -> 3139 (the skill refresh)
grep -rn "DETECTILLUSIONS" _refs_/gemrb-master/gemrb/plugins/FXOpcodes/FXOpcodes.cpp    # -> 4858, 6223, 7558
awk 'NR>=11496 && NR<=11510' _refs_/gemrb-master/gemrb/core/Scriptable/Actor.cpp        # -> IE_SEEINVISIBLE :11503
awk 'NR>=4890 && NR<=4912' _refs_/gemrb-master/gemrb/plugins/FXOpcodes/FXOpcodes.cpp    # -> the diSkill sweep
grep -n "isInvisibleTo(checker" -A 20 packages/engine/src/core/Scriptable/Actor.js       # -> port reads IE_SEEINVISIBLE too
grep -n "diSkill" packages/engine/src/plugins/FXOpcodes/handlers.js                      # -> 5110, 5115, 5153

# the soak census (BG2:EE, 423 areas, 200 ticks, invariants)
INVARIANTS=1 node --max-old-space-size=1024 scripts/mem-guard.mjs --label soak-area-bg2 --limit 4G \
  -- node --max-old-space-size=1024 scripts/soak-area.mjs all 200 "_blobs_/Baldur's Gate II Enhanced Edition/"
# spells / items
node --max-old-space-size=1024 scripts/mem-guard.mjs --label soak-spells-bg2 --limit 4G \
  -- node --max-old-space-size=1024 scripts/soak-spells.mjs all 25 "_blobs_/Baldur's Gate II Enhanced Edition/"
node --max-old-space-size=1024 scripts/mem-guard.mjs --label soak-items-bg2 --limit 4G \
  -- node --max-old-space-size=1024 scripts/soak-items.mjs all 15 "_blobs_/Baldur's Gate II Enhanced Edition/"
# the three explanations of the invariant rows
node --max-old-space-size=1024 scripts/mem-guard.mjs --label probe-hpmax --limit 4G \
  -- node --max-old-space-size=1024 grb-tmp/probe-hp-max.mjs AR2500 30
node --max-old-space-size=1024 scripts/mem-guard.mjs --label probe-clock --limit 4G \
  -- node --max-old-space-size=1024 grb-tmp/probe-clock.mjs AR2500 12
node --max-old-space-size=1024 scripts/mem-guard.mjs --label probe-oob --limit 4G \
  -- node --max-old-space-size=1024 grb-tmp/probe-oob.mjs OH6200
node --max-old-space-size=1024 scripts/mem-guard.mjs --label probe-hpmirror --limit 4G \
  -- node --max-old-space-size=1024 grb-tmp/probe-hpmirror.mjs AR0011 60
# the AC/ToHit mirror variant of the soak
INVARIANTS=1 node --max-old-space-size=1024 scripts/mem-guard.mjs --label soak-mirror --limit 4G \
  -- node --max-old-space-size=1024 grb-tmp/soak-inv.mjs all 60 "_blobs_/Baldur's Gate II Enhanced Edition/"
```

## Verified clean — do not re-audit

- **`Actor.performAttack`** (`Actor.js:8149–8502`) vs `Actor.cpp:7353–7668`, statement for statement: the
  round re-arm `:7367`, the `attackcount`/`attacksperround` gates, the `nextAttack`/`lastAttack` gate
  `:7388`, hand selection `:7427–7432`, `GetCombatDetails` failure, the initiative roll
  `Clamp(spdfactor + LuckyRoll(1,6,-4,LR_NEGATIVE), 0, 10)` and `round_size*spdfactor/(apr*10)`
  `:7458–7466`, the personal-range re-check, the swing interval `:7485`, puppet mark, smite evil,
  concealment (`(IE_ETHEREALNESS>>8) + (target's & 0x64)`), the crit roll and IWD2's threat-range branch
  `:7530–7542`, dice/alt-dice damage with the `<= 0 -> 1` floor, the strict `roll + rollMod > defense`
  (`resolveNonCriticalAttack`, `:7561–7575`), eye-of-the-sword, the `CriticalMissModifier` threshold, both
  critical-effect limbs and the final `UseItem(... UI_CRITICAL | UI_NOAURA, damage)`.
- **`GetCombatDetails` / `GetProficiencyBonus` / `GetDefense` / `GetTHAbilityBonus` / `TouchAttack`**
  (`Actor.js:6678–6759`, `:7059–7155`, `:4762–4866`, `:2374–2432`, `:10051–10093`) vs `Actor.cpp:6985–7060`,
  `:6890–6983`, `:7219–7318`, `:7162–7210`, `:11853–11897`: same order, same clamps (`PROFS_MASK`,
  `STYLE_STAR_MAX`), same `clasthac`-after-inversion rule, same `WS`/`WSB` selection, same BYPASS /
  ReverseToHit branch, same dex-bonus stripping, same `ACVsCreatureType` subtraction. `WEAPON_*` (incl.
  `FIST = 0`, so the touch-attack `attackType` literals are right) and `UI_*` match `Actor.h:169–174`,
  `:245–256` value for value.
- **AC / to-hit decomposition** (`CombatInfo.js:22–260`) vs `CombatInfo.cpp:21–320`: the fold law (`mod 0`
  cumulative on 2ed, 3ed highest-wins with the cancel-out arm, `mod 1` flat, `mod 2` percent with the
  `int*int` wrap), `RefreshTotal`'s seven-term sum with the `Modified[IE_ARMORCLASS]` mirror,
  `SetNatural → BaseStats`, `GetTotalForAttackNum`'s cascade, `HandleFxBonus`'s ReverseToHit negation.
  `GetWeaponStyleBonus`'s crossed `THAC0Left → "THAC0_RIGHT"` name table (`GameData.js:104–111`,
  `:1235–1244`) is upstream's own (`GameData.cpp:858–875`, `GameData.h:79–90`) — do not "fix" it.
- **`GetSavingThrow`** (`Actor.js:3263–3410`) vs `Actor.cpp:3279–3400`: the 2ed `ret + modifier + IE_LUCK`
  threshold test, the `lastSave.prevType/prevRoll` rate limit, and the whole 3ed branch (poison feats,
  trap reflex via `trapSave`, aura-of-courage scan, halfling/drow/dwarf/gnome/monk/kit bonuses,
  animal-taming DC `5 + caster IE_ANIMALS`, `AdjustSaveVsSchool`). `FX_CAN_RESIST_CAN_DISPEL` is 1
  (`Effect.h:51`), so the dwarf `Resistance <= 1` arm is right. `SAVING_THROWS` order matches `:3276`.
- **Save pre-roll and the save gate**: `rollSaves` (`Actor.js:2979–2988`) vs `Actor.cpp:3233–3242`; the
  gate in `EffectQueue` (`EffectQueue.js:1440–1482`) vs `EffectQueue.cpp:990–1040` (five-type loop with
  first-made-save short circuit, the iwd2 `bonus - SavingThrowBonus` arm, druid-vs-fire/electricity +2,
  the specialist ±2 pair, save-for-half).
- **APR / rounds / haste**: `setBaseAPRandAB` (`Actor.js:9470–9512`), `initRound` (`:7781–7809`),
  `getNumberOfAttacks` (`:2292–2319`), `applyHasteApr` (`:3810–3828`) vs `Actor.cpp:6731–6850`,
  `:2837–2855` — `BAB2APR`'s `(pBAB-1)/decrement + 1` with the `>4 -> 4` cap and `*2` storage, the
  `secondround` half-attack trick with the rats-of-Candlekeep guard, all three haste modes incl. the
  `0x8000` STATE_HASTED bit.
- **HP write path and clamp**: `getHpAdjustment` (`Actor.js:6866–6908`) vs `Actor.cpp:6137–6173`;
  `pcf_hitpoint` (`Actor.js:11093–11130`) vs `Actor.cpp:1145–1175` (max/min clamps, `Die` at `<= 0`, the
  one-third "Hurt" verbal, `EF_PORTRAIT` only on change); `pcf_maxhitpoint`/`pcf_minhitpoint` and the
  delayed pass `Actor.js:3966–3975` vs `Actor.cpp:1177–1196`, `:2822–2836`.
- **`GetDexterityAC` / `GetWisdomAC`** (`Actor.js:2321–2356`) vs `Actor.cpp:2365–2406`.
- **XP and progression**: `getXPLevel` (`Actor.js:1549–1571`) vs `Actor.cpp:5162–5190`; `AddExperience`
  (`Actor.js:5145–5190`) vs `Actor.cpp:8172–8208`; `ProcessKillXP` + its `SX_DIVIDE|SX_COMBAT|SX_CR`
  flags (`Actor.js:8903–8938`) vs `Actor.cpp:5573–5613`; `LevelUp.multiClassed` (`LevelUp.js:71–121`) vs
  `GUICommon.py:471–523`; `getNextLevelExp`/`getLevelFromExp` (`CharGen.js:585–612`) vs `LUCommon.py:12–22`,
  `:250–260`; `canDualClass` (`DualClass.js:24–104`) vs `GUICommon.py:545–642`.
- **Pathfinding bounds (rule 21)**: `MAX_PATH_TRIES` 8 (`Movable.js:76` = `Actor.h:80`), `newPath`'s
  `pathTries > MAX_PATH_TRIES -> ClearPath+Reset` (`Actor.js:1779–1812` = `Actor.cpp:8290–8311`),
  `WalkTo`'s reset (`:1771–1777`), `Map`'s own abandon (`Map.js:1005`), `Backoff`'s two `RAND(...)`
  ranges and `MAX_BUMP_BACK_TRIES`/`MAX_RAND_WALK` (`Movable.js:158–171` = `Movable.cpp:154–162`).
- **Disruption trio**: `getSpellFailure` (`Actor.js:2055–2077`) vs `Actor.cpp:2339–2362`;
  `checkSpellDisruption` (`:5711–5778`) vs `:4144–4196` (all five `concentr.2da` CHECK_MODE arms, the
  `(roll+conc+bonus) <= 10+damage+level` test, the `0x6ee` caster mask); `concentrationCheck`
  (`:2224–2285`) vs `:11582–11617`.
- **Resurrection / level drain**: `Actor.resurrect` (`Actor.js:3672–3705`) vs `Actor.cpp:5455–5508` (flag
  mask, STATE_DEAD base bit, GEN_HUMANOID, AVATARREMOVAL, deadArea, the `IsZero` destination guard,
  morale 10 under `ShouldModifyMorale`, the 1-HP law, `IE_ANI_EMERGE`, both death-variable arms,
  `ResetCommentTime`); `resurrectCore` (`handlers.js:1634–1642`) vs the `Resurrect` helper
  (`FXOpcodes.cpp:942–954`); `fxCureDead` (`:1657–1660`) vs `:2128–2136`; `fxLevelDrain`
  (`:1473–1503`) vs `:6199–6237` (`min(4*mod, maxHP-1)`, saves in death/wands/poly/breath/spell order,
  `mod/2` to-hit, the six hard-coded skills at 20x, lore, the portrait icon, FirstApply-only current-HP
  drop). `resurrection.md`'s numeric claims all re-derived and correct.
- **Opcode descriptor tables**: the name sets of `FXOpcodes.cpp:403–…`, `IWDOpcodes.cpp` and
  `PSTOpcodes.cpp` `effectnames[]` match the port's `makeEffectDesc` sets exactly (376 / 114 / 25 names;
  the only asymmetries are descriptors upstream itself comments out — `Cure:ImprovedInvisible`,
  `PreventAISlowDown`). Every port descriptor wired to `fxGenericEffect` (22 checked) is a name upstream
  also wires to `fx_generic_effect`, and `Unknown` is `fx_unknown` on both sides.
- **`fx_find_traps`** (`handlers.js:5100–5171`) vs `FXOpcodes.cpp:4840–4941`: the four Parameter2 arms
  incl. C++'s `case 2` fall-through into `skill = 256`, `min(15, range)`, the `SEX_ILLUSION`
  self-destruct arm, `diSkill < LuckyRoll(1,100,0,LR_NEGATIVE)`, the nine-level `RemoveLevelEffects`, and
  the container/infopoint sweeps.
- **Journal** (`Journal.js` 146 lines) vs `Game.cpp:1009–1127`: `DeleteJournalEntry`'s INVALID-clears-all
  arm, `DeleteJournalGroup`, `AddJournalEntry`'s same-section no-op / Solved+group delete-then-append /
  in-place modify, the `CHAPTER` global with `NO_NEW_VARIABLES`, the message markup + `SetDisplayText`
  split (`ONSCREEN_TEXT`) and the base-string sound, and the loaded-entry/append overload.
- **Soak census (BG2:EE)**: `INVARIANTS=1` over all 423 areas x 200 ticks — 70 unique issues, **0
  exceptions**, no integer-stat or APR breach; the invariant rows are explained above (party placement,
  OH6200's own data, the paused AR2500) and the logged ERRORs are absent art (`MSKAsp`, `OH*RD`
  overlays), faithful upstream messages (`Nonexistent random item`, `Spell '*'`, `Unknown slot effect
type set: 2` for the FIST slot — upstream's `RemoveSlotEffects` has no FIST arm either,
  `Inventory.cpp:466–470`) or missing music playlists. **1648/1648 spells** cast (6 issues, all GUI),
  **2867/2867 items** used (4 issues, all GUI), **4735/4735 creatures** spawned + ticked (55 issues: the
  probe gives each CRE a dialog whose partners are absent, so `Target for dialog couldn't be found`
  dominates; the rest is absent art and `GetWorldMap: no world map loaded` from the probe's bare map), and
  **2884/2884 dialogs** walked (5768 runs, 3 issues, all the headless load-screen). No exception in any
  of the five soaks.
