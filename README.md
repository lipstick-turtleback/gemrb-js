# GemRB.js (grb-js)

A pure-JavaScript reimplementation of the [GemRB](https://gemrb.org) Infinity Engine
runtime, capable of loading and playing original Baldur's Gate II data files
(starting with GemRB's own redistributable `demo/` game) without converting them.

## Why this exists — preservation

Games like Baldur's Gate II are legendary, but the _software that runs them_
is mortal: 25-year-old executables rot on modern operating systems, 32-bit
support quietly disappears, old DRM dies with its activation servers, and
native builds get abandoned one platform at a time. The game _content_, in
contrast, is immortal — the original data files (`chitin.key`, the `data/`
BIF archives, `dialog.tlk`, every sprite and script) are platform-independent
bytes that read exactly the same in 2001 and in 2031.

So this project reimplements the **engine**, not the game, and loads the
original data untouched. The goal: anyone, on any device with a browser or
Node.js, points the engine at their **original, unmodified game files** and
plays — no conversion, no patches, no platform-specific binaries, nothing to
re-buy or lose when a store closes. Only the platform-independent original
data is needed for the nostalgia to work. Classic gems keep running on modern
hardware, indefinitely; we can show our kids — and theirs — what they missed,
and just press Play.

See [`AGENTS.md`](AGENTS.md) for the working rules (parity law, verify chain,
rendering-layer split, links), and `_plan_/plan.md` for the full architecture
specification. This README tracks what is actually built.

## Status

| Milestone | Area                                                                                                                                                                                                                                                                                                                                                                                                           | Status                                                                                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1        | Resource system: KEY, BIF, TLK, BAM/MOS/TIS/PAL, IDS, 2DA, WED + Node CLI `inspect`                                                                                                                                                                                                                                                                                                                            | done                                                                                                                                                                  |
| M2        | Area rendering (ARE→WED→TIS→MOS floor viewer) + Searchmap/A*/`DoStep` walk sim                                                                                                                                                                                                                                                                                                                                 | done                                                                                                                                                                  |
| M3        | Simulation: tick loop, scripted actors (BCS runner, triggers, actions), combat pass, spells                                                                                                                                                                                                                                                                                                                    | in progress                                                                                                                                                           |
| M4        | Dialog sessions + quest journal (engine-side)                                                                                                                                                                                                                                                                                                                                                                  | done (core)                                                                                                                                                           |
| M5        | GUI layer: Preact overlay windows, display strings, world text popups                                                                                                                                                                                                                                                                                                                                          | in progress                                                                                                                                                           |
| M3        | Effect queue: timing modes, expiry, per-tick re-apply, damage law; stat-mods live (haste/slow, main-ability modifiers, MOVEMENTRATE → walk speed)                                                                                                                                                                                                                                                              | in progress                                                                                                                                                           |
| M3        | Projectiles: `.PRO` decode, projectile registry, cast-through-projectile flight (extensions land later)                                                                                                                                                                                                                                                                                                        | in progress                                                                                                                                                           |
| M2        | Avatar law: vendored GemRB `unhardcoded/` tables, `avatars.2da` lookup + stance suffix laws for body art                                                                                                                                                                                                                                                                                                       | done                                                                                                                                                                  |
| M2        | Paperdoll palettes: `USE_PALETTE=0` bodies rebuilt from CRE colors via `mpalette.bmp` (no more rainbow humanoids)                                                                                                                                                                                                                                                                                              | done                                                                                                                                                                  |
| M2        | Creature inspector: `i`/shift-click/right-click `#inspect` window — parsed CRE + live sim state (APR law, IDS names, inventory, scripts, FX queue)                                                                                                                                                                                                                                                             | done                                                                                                                                                                  |
| M2        | Script harness: `scripts…` page — decodes every BCS an area references, resolves TRIGGER/ACTION ids, tallies unresolved                                                                                                                                                                                                                                                                                        | done                                                                                                                                                                  |
| M2        | Dialog harness: `dialogs…` page — decodes every DLG an area references (or any resref), resolves TLK text, decodes transition flags                                                                                                                                                                                                                                                                            | done                                                                                                                                                                  |
| M1        | Transparent XOR resource encryption (`0xFFFF` + GemRB key, `encr.js`) + GemRB unit-test oracle fixtures for 2DA/IDS parsers                                                                                                                                                                                                                                                                                    | done                                                                                                                                                                  |
| M3        | Ground containers: ARE CONTAINER blocks mounted, ITEM contents + random-treasure resolution, `TileMap` pick law (`specs/containers.md`)                                                                                                                                                                                                                                                                        | done                                                                                                                                                                  |
| M5        | Interaction: GemRB click law as data (`sim/interaction.js`), right-click float menu (`#ctx-menu`), walk-then-act range gate                                                                                                                                                                                                                                                                                    | done                                                                                                                                                                  |
| M3        | Area-entry placement: entrance → pos/face law (`sim/entrance.js`, `Map.cpp:258–338`), no more random PC spawn; failure logs carry area+actor                                                                                                                                                                                                                                                                   | done                                                                                                                                                                  |
| M3        | Thieving: lockpick/bash/trap-detect/disarm/pickpocket laws (`sim/thieving.js`, `specs/thieving.md`), real STRMOD/STRMODEX/XPBONUS/STRINGS/SLOTTYPE tables                                                                                                                                                                                                                                                      | done                                                                                                                                                                  |
| M4        | Inventory & trade: stack model (`sim/inventory.js`, push-back law), real item icons (ITM `inventoryIcon` BAM→PNG, V1 embedded palette), paperdoll + chest windows with take/put (`specs/inventory.md`)                                                                                                                                                                                                         | done                                                                                                                                                                  |
| M5        | Character sheet + equipment: pseudo-random PC (`sim/chargen.js`), slot matrix law (`sim/equip.js` + vendored `unhardcoded/bg2/itemtype.2da`), equip/unequip UI, `c` sheet window                                                                                                                                                                                                                               | done                                                                                                                                                                  |
| M6        | Game log as game-world log: categorized ⚔💬🗨🧰✨ events with timestamps + filter chips; all windows clamped to the viewport; dialog as a wide bottom-docked window with name/race/type header; combat events via `game.onCombatEvent` seam                                                                                                                                                                     | done                                                                                                                                                                  |
| M5        | Equipment stat bonuses: ITM equipping blocks onto the fx queue (`sim/equip-effects.js`), AC cap + per-damage-type AC modifiers (opcode 0, `GetDefense`) + regeneration (98) with signed reads (`specs/equipment-effects.md`)                                                                                                                                                                                   | done                                                                                                                                                                  |
| M5        | Weapon dice: ITM 56-byte extended headers (`core/formats/itm.js`, ITMImporter.cpp:267–330) + melee-header selection (`findWeaponExtHeader`, Item.cpp:119–138); CRE and PC swings honor +N THAC0/damage bonuses (`specs/equipment-effects.md` §10)                                                                                                                                                              | done                                                                                                                                                                  |
| M3        | Banter & area comments: world-tick timer (`sim/banter.js`), INTERACT.2DA cell law, verbal-constant pipeline + vcremap, `BanterBlock*` mutes, 16 % day/night area comment (`specs/banter.md`) — fidelity port, no banter tables on the demo disc                                                                                                                                                                | done                                                                                                                                                                  |
| M5        | To-hit bonus stack: op 54 ToHitModifier (`spells.js`) → `STAT.TOHIT` stack + `thac0` base rewrite, consumed by the hit check with the bonus↔THAC0 form flip (`Actor.cpp:7574`); web host turns Subtitles on (`specs/stat-mods.md`)                                                                                                                                                                             | done                                                                                                                                                                  |
| M5        | Damage-type resistances: opcodes 27–31/84–89 (`FXOpcodes.cpp:2105–2125`) + `dmginfo.2da`-driven reduction inside `damageActor` (port of `Actor::HandleDamageTypeMods`, `Actor.cpp:7811–7871`); melee rerouted through `damageActor` with `ConvertDamageType` (`specs/stat-mods.md`)                                                                                                                            | done                                                                                                                                                                  |
| M5        | CRE resistance seeding: the eleven `RESIST*` slots seeded from CRE bytes at ARE boot in GetActorBG order (`CREImporter.cpp:1311–1321`) via the new raw `StatTable.seedBase`; saves/resists/luck decode **signed** (GemRB `ieByteSigned` over IESDP's unsigned labels) (`specs/stat-mods.md`)                                                                                                                   | done                                                                                                                                                                  |
| M5        | Saving throws: CRE save bytes 9–13 + luck seed at boot, and `EffectQueue::CheckSaves` / `Actor::GetSavingThrow` / `RollSaves` with the shared five-d20 `IF_USEDSAVE` cache, bit-mapped `SavingThrowType` and unsigned halving (`EffectQueue.cpp:994–1076`, `Actor.cpp:3233–3312`) (`specs/saving-throws.md`)                                                                                                   | done                                                                                                                                                                  |
| M5        | THAC0/APR parity: hit check strict `>` under ReverseToHit (`Actor.cpp:7565–7574`); CRE APR byte folded at boot per the importer (`CREImporter.cpp:1302–1305`), `attacksPerRound` ports `InitRound`'s doubled encoding, per-round alternation and the zero-APR (Candlekeep-rat) exemption (`:6814–6849`) (`specs/stat-mods.md`)                                                                                 | done                                                                                                                                                                  |
| M5        | CRE AC-mod seeding: the four damage-type AC mod words after the AC words (`ieWordSigned`, `CREImporter.cpp:1294–1299`) seed `IE_ACCRUSHINGMOD/ACMISSILEMOD/ACPIERCINGMOD/ACSLASHINGMOD` at ARE boot, consumed by the per-weapon `GetDefense` lookup (round 43) (`specs/equipment-effects.md` §5)                                                                                                               | done                                                                                                                                                                  |
| M5        | STR→THAC0 ability row: melee weapons flagged `USESTRENGTH(_HIT)` (`Item.h:55/58`) add the wielder's `strmod`/`strmodex` TO_HIT row to the hit check, negated per `Actor.cpp:7213`; tables shared with thieving, `MaximumAbility` default fixed to 25; the finesse DEX row dug and proven dead on BG2 (`specs/stat-mods.md`)                                                                                    | done                                                                                                                                                                  |
| M5        | strmod DAMAGE column rides the dice: `WeaponDamageBonus` (`Actor.cpp:7675–7689`) gates on `USESTRENGTH                                                                                                                                                                                                                                                                                                         | USESTRENGTH_DMG` (`Item.h:55/57`) — a different flag pair than the hit row — and ADDS the column-1 row (`sim/ability-bonuses.js`, `combat.js`) (`specs/stat-mods.md`) | done                                                                                                                                                                                                                                                                                                  |
| M5        | Immobile/sleep auto-hit: `PerformAttack`'s hit chain runs `Immobile() \| STATE_SLEEP` **before** the natural-1 limb — even a nat 1 lands on a sleeper; `Actor::Immobile` (`Actor.cpp:6662–6678`) reads HELD/CASTERHOLD/STATE_STILL (`combat.js` `immobileTarget`)                                                                                                                                              | done                                                                                                                                                                  |
| M5        | MC_LARGE_CREATURE alt damage dice: ITM headers carrying AltDiceSides swap the weapon's dice for AltDiceThrown × AltDiceSides against targets flagged `MC_LARGE_CREATURE` (0x2000), exchanging only the weapon's own bonus for AltDamageBonus (`Actor.cpp:7548–7558`); the CRE flags dword seeds `IE_MC_FLAGS` at boot (`CreImporter.cpp:829`) (`specs/stat-mods.md`)                                           | done                                                                                                                                                                  |
| M5        | Haste APR applied where upstream applies it — at the tail of the recompute pass (`Actor::RefreshEffects` `Actor.cpp:2837–2855`): `STATE_HASTED` guards a signed-`IE_IMPROVEDHASTE` scaling of the doubled APR slot (×2 / round-to-even / odd-only weak) written **directly** to Modified, bypassing the clamp ("possibly exceeding the limit of 5"), then consumed by `attacksPerRound` (`specs/stat-mods.md`) | done                                                                                                                                                                  |
| M5        | Regeneration complete: op 98 carries **all RPD modes** — SECONDS/POINTS/PERCENT/ROUNDS/TURNS + default — per GemRB's enum (`opcode_params.h:17–26`; SECONDS is 3, not IESDP's 0), on upstream's strict `Parameter5 >= gameTime` guard (first heal one tick after the clock, +1 drift per heal), cadence `Parameter4                                                                                            |                                                                                                                                                                       | 1`s through`GetAdjustedTime`(haste halves — by the Parameter1-quirk — slow doubles), plus the **not-rest-only** CON limb ticking +1 HP per`hpconbon` col-3 seconds inside the map tick (`Actor.cpp:3117–3125`; table absent from the demo → synthetic-table proven) (`specs/equipment-effects.md` §6) | done |
| —         | Saves/loads, stores                                                                                                                                                                                                                                                                                                                                                                                            | not started                                                                                                                                                           |

Recent (regeneration): round 24's regen ported only RPD_SECONDS; round 52
lands the whole `fx_set_regenerating_state` switch (`FXOpcodes.cpp:3501–3516`)
and corrects the clock. The heal guard upstream uses is `Parameter5 >=
gameTime` — so the first heal lands one tick **after** the set clock and every
resync drifts +1; the sim had healed exactly at the dot (the real-disc vampreg
test re-times to 1030-silent/1031-heal). PERCENT converts itself to points on
first apply (`HandlePercentageDamage :958–966`, integer division can floor it
to 0/s), ROUNDS/TURNS scale Parameter1 by `round_sec 6` / `rounds_per_turn 10`,
and the EE override of the ROUNDS line is dead data on BG2 (`EnhancedEffects =
0` in bg2ee — verified). The cadence base passes through `GetAdjustedTime`
(`Actor.cpp:11699–11709`), quirk and all: upstream matches haste by
**Parameter1** though the haste mode lives in Parameter2. The second, separate
finding: CON regen is **not rest-only** — `Actor.cpp:3117–3125` ticks +1 HP on
`GameTime % (hpconbon col3 × tps) == 0` inside every recompute pass; the sim's
`applyConRegen` runs in the same bracket, before the haste APR tail.
`hpconbon.2da` is absent from the demo extraction, so it is disc-silent and
proven with a synthetic table (the banter precedent). `specs/equipment-effects.md`
§6, `decisions.md` 2026-11-09.
Recent (haste APR): round 16 ported the opcode and declared the bonus
unconsumed; round 51 closes the loop. Upstream lands the bonus neither at
cast time nor at attack time but at the tail of the recompute pass: after
every effect re-applied onto the clean base, the block at the tail of
`Actor::RefreshEffects` (`Actor.cpp:2837–2855`) checks `STATE_HASTED`, reads
the doubled `IE_NUMBEROFATTACKS` and scales it by the signed
`IE_IMPROVEDHASTE` rank — improved ×2, normal `+= 2 − apr%2` (upstream's
"// +1" comment only holds for x.5 APR; whole numbers gain +2), weak
speed-only flavor rounds an odd APR up and costs whole numbers nothing —
then writes the result **straight into** the Modified slot (`:2854`),
bypassing the max-table clamp because "possibly exceeding the limit of 5"
(`:2837`). The sim grows a tiny unclamped `setModifiedRaw` (the
Modified-side twin of `seedBase`) to do the same, and the map's per-actor
pass — now one shared `refreshActorEffects` the test brackets call too —
ends with the block; improved haste on a 3/round creature really does park
APR 12 in a slot whose max-table says 10. `specs/stat-mods.md`,
`decisions.md` 2026-11-09.
Recent (alt damage dice): GemRB's comment calls it "another bizarre 2E
feature that's unused, but working" (`Actor.cpp:7551`) — the disc says
_used_. Ten ITM extended headers ship `AltDiceSides=6` (drow blades
SW1H33/SW1H33C/SW1H51/SW2H10, MISC5T/97/9O/9Q, TBAG01, and MORSWORD — the
only one with real alt dice at 5d6), SWSHAMAN (AR0404) and FIRKRA02
(AR1203) wield two of them, and SAHZOMB (flags dword `0xffffffff`) is the
one CRE carrying the `MC_LARGE_CREATURE` bit (0x2000, `ie_stats.h:191`).
A flagged target gets `AltDiceThrown × AltDiceSides` in place of the
weapon's dice, with `AltDamageBonus` replacing **only the weapon's own**
bonus — contextual bonuses ride along (`:7553`). The CRE flags dword now
seeds `IE_MC_FLAGS` (slot 215) at boot (`CreImporter.cpp:829`). The nine
0d6 weapons land in `LuckyRoll`'s `dice < 1` short-circuit (`:10873`):
zero dice, `max(bonus, 1)` — which our plain roll reproduces; the per-die
`IE_LUCK` clamp stays a documented deviation (`specs/stat-mods.md`,
`decisions.md` 2026-11-09).

Recent (auto-hit): the hit chain gained its first limb.
`PerformAttack` (`Actor.cpp:7563–7574`) decides `success = critical` and
otherwise tries `target->Immobile() || (IE_STATE_ID & STATE_SLEEP)` **before**
the natural-1 miss — so even a nat 1 lands on a sleeping target, and the
threshold limb never runs. `combat.js` `immobileTarget()` mirrors the
`Immobile()` fields — effect stacks `IE_HELD` (58)/`IE_CASTERHOLD` (70),
`STATE_STILL` = stunned|frozen|petrified (`ie_stats.h:132`) — plus the
separate `STATE_SLEEP` bit; time-stop is the one limb the sim has no clock
for. The whole demo disc boots mobile and awake (disc test asserts every
slot/state zero), so the limb rides synthetic state tables: nat-1 swings
(doubling as threshold misses) land on sleep/frozen/held/caster-held
targets and still miss awake ones. `specs/stat-mods.md`, `decisions.md`
2026-11-09.

Recent (STR damage row): the other half of round 47's tables now reads. `Actor::WeaponDamageBonus` (`Actor.cpp:7675–7689`, applied as `damage +=` inside the `PerformAttack` roll at `:9669`) consults `GetStrengthBonus(1, IE_STR, IE_STREXTRA)` — the DAMAGE column of the same `strmod`/`strmodex` arrays — but under a **different header gate**: raw bits `0x01 | 0x04` (`USESTRENGTH` or EE's `USESTRENGTH_DMG`, `Item.h:55/57` → `Inventory.cpp:1527/1528`) where the hit row gates on `0x01 | 0x08`. Two masks kept deliberately apart: a `USESTRENGTH_HIT`-only weapon hits harder but not deeper. The bonus ADDS into the dice inside the min-1 floor (damage form — the negation law of `:7213` is per-consumer, not per-table), and the IWD2 150 %/50 % two-handed/off-hand branch (`:7679–7684`) is dead on BG2 like last round's finesse row. Disc pins: DAMAGE 18→+2, 19→+7, strmodex ex50→+1/ex100→+4 — asserted for all four flag combinations so no refactor may merge the gates. `specs/stat-mods.md`, `decisions.md` 2026-11-09.

Recent (STR→THAC0): creatures hit harder with strong arms. `Actor::GetTHAbilityBonus` (`Actor.cpp:7162–7216`) gates the melee Strength bonus on the ITM extended-header flags — `IE_ITEM_USESTRENGTH` / the EE `IE_ITEM_USESTRENGTH_HIT` (`Item.h:55/58`) — and only those weapons consult `GetStrengthBonus(0, IE_STR, IE_STREXTRA)`; the table law (`Interface.cpp:3955–3970`) clamps the score to `MaximumAbility` (25 on BG2 — the thieving port's 18 default was wrong and got fixed) and consults `strmodex` **only at score exactly 18**, so 18/50 and 19 hit with the same row. Upstream stores the bonus negated (`:7213`), so our THAC0 form subtracts it; boot now carries the header `rechargeFlags` onto every weapon (the AR0702 Baby Wyvern's claw header itself carries `USESTRENGTH`, the guards BRELM/STEALGRD add `BREAKABLE` beside it — only bit 1 counts). The big save of the round was a **dead law**: the dagger/shortsword finesse XOR (`ITMImporter.cpp:301`) feeds a DEX branch that requires `HasFeat(WeaponFinesse)` (`Actor.cpp:7176`), and `HasFeat` reads `IE_FEATS1..3` — an IWD2-only CRE field (`CREImporter.cpp:1521–1524`) — so on BG2 discs it provably never fires, and no DEX code was written. Law + disc pins (18→+1, 19→+3, ex100→+2) in `specs/stat-mods.md` "The STR→THAC0 ability row", `decisions.md` 2026-11-09.

Recent (CRE AC mods): the four per-damage-type AC stats learned they were never effect-only. The BG2 CRE importer writes `IE_ACCRUSHINGMOD…ACSLASHINGMOD` directly from four signed words after the AC words (`CREImporter.cpp:1294–1299`), and ARE boot now seeds them with the same raw import write used for resists/saves/APR — so the AR0702 Baby Wyvern carries its −2 AC vs missile out of the file itself (99/3,155 disc CREs carry non-zero mods; beholders crush −4, ankyrs slash +2). The consumer side — `GetDefense` adding the stat matching the weapon's damage type — was ported in round 43, which made this a one-loop landing. Bonus dig, recorded for keeps: the importer **skips** the natural-AC word upstream ("last computed value … useless") and hands the _effective_ word to `AC.SetNatural` (`:1290–1293`) — retro-validating the existing `STAT.AC = effectiveAc` boot seed (`specs/equipment-effects.md` §5, `decisions.md` 2026-11-09).

Recent (THAC0/APR): melee got two boundary laws. First, the hit check is **strict**: BG2 runs `ReverseToHit` (`Actor.cpp:122`, `:1673`), under which `PerformAttack` succeeds only when `roll + defense > tohit` (`:7565–7574`) — the classic `d20 ≥ thac0 − AC` reading was letting one exact-threshold swing through per check, and the fix lands it as a miss. Second, the CRE attacks-per-round byte @0x53 is **not** attacks-per-round: the BG2 importer folds it `byte×2, >10 → −11` (`CREImporter.cpp:1302–1305`), and `InitRound` swings `(S + secondround) >> 1` — half-APR creatures alternate 1/2 swings, x.5 alternates 2/1, the min-1 floor skips true zero-APR creatures (the Candlekeep rats — 4 of them on this disc, and 352 of 3,155 CREs need the fold at all). Both bytes decode signed (`ieByteSigned`), the fold rides the ARE boot import write (`STAT.APR` + `numAttacks`), and `attacksPerRound` is the pure port, pinned by a law table (steady, alternating, zero-exempt) plus disc checks: RIBALD carries THAC0 5 / APR byte 3 raw on disk, the booted Air Mephit carries 17 and folds to steady 2 swings (`specs/stat-mods.md`, `decisions.md` 2026-11-09).

Recent (saving throws): creatures now _save_ — from their own bytes. The CRE save block seeds stats 9–13 (and luck 32) at ARE boot, and spells consult them: `CheckSaves` (`EffectQueue.cpp:994–1076`) runs the fx `SavingThrowType` **bitmask** through GemRB's own table `{spell, breath, death, wands, poly}` (`Actor.cpp:3276` — bit 0 is spells, not the stat order the ids suggest), rolls one shared set of five d20s per spell application (`RollSaves` + the `IF_USEDSAVE` flag law: the flag is armed _before_ the dead check, and re-rolled only after a pass that consumed one), and a successful save drops the effect (all save-for-half data on the demo disc is EE-only, so BG2 spells never halve; the port carries both paths with C-unsigned `>>> 0` division anyway). Fireball-shaped damage now genuinely halves its victims' fate to a die — and the disc proves the numbers: mephits save 13/15/14/16/16, Ribald carries the disc's max luck, 20 (`specs/saving-throws.md`, `decisions.md` 2026-11-09).

Recent (CRE resists on the sheet): the resistance numbers now come from the creatures themselves. ARE boot seeds the eleven `RESIST*` stats straight from the CRE's resistance bytes in GemRB's order (`CREImporter.cpp:1311–1321`), so a Fire Mephit on the demo disc (125 % fire _and_ magic-fire, asserted from the bytes) genuinely drinks a fireball while the Air Mephit next to it burns normally — the round-42 reduction layer finally has real inputs. The dig surfaced two format laws: the saves/resists/luck block is **signed** upstream (`ieByteSigned`, `:1306–1331`; a −50 resist _raises_ damage, and IESDP's unsigned `0-100` labels lose the parity contest), and the importer **bypasses `ClampStat`** when writing `BaseStats` (`SetBase` clamps, `Actor.cpp:2563`) — which is why seeding got its own raw `StatTable.seedBase` write instead of an unclamped twist of `setBase` (`specs/stat-mods.md`, `decisions.md` 2026-11-09).

Recent (resistances): the ten per-damage-type resistance opcodes landed, and damage now _consults_ them: every blow — spell or melee — passes through `damageActor`'s port of `Actor::HandleDamageTypeMods` (`Actor.cpp:7811–7871`), which reads the victim's resistance percent from the stat named by `dmginfo.2da`'s `RESIST_STAT` column (the table is keyed by the hex damage bits of `damages.h`; the plan's `resists.2da`/`dmgtypes.2da` never existed). Truncating percentage math, the buggy-data guard, `DR_IMMUNE`, and `HEAL_ON_100PLUS` (a >100 % victim drinks the blow as a heal) are all pinned by tests, plus two ordering laws: a fully resisted hit leaves `LastHitter` untouched (the gate is post-resist, `:4412`), while took-damage/hit-by triggers fire anyway. Melee swings now convert their weapon header's damage type through `ConvertDamageType` (`Actor.cpp:4729–4782`) before AC and damage — and no longer write HP directly (`specs/stat-mods.md`).

Recent (to-hit bonus): opcode 54 `ToHitModifier` landed — Bless-style "+1 to hit" now moves the real hit check. Upstream stacks it inside `ToHitStats` (base plus fx/weapon/ability bonus lines, `CombatInfo.cpp`); we split the object: the base stays the `target.thac0` field, `STAT.TOHIT` carries the bonus stack, and the hit check subtracts it — every GemRB bonus delta lands negated because upstream rolls `roll + tohit > defense` (bonus form, `Actor.cpp:7574`) while we kept the classic THAC0 threshold (law in [`docs/engine/specs/stat-mods.md`](docs/engine/specs/stat-mods.md)). All six upstream switch branches are ported, including its `default:`-falls-into-additive quirk. Also: the web host now turns **Subtitles** on — BG2 ships that engine var enabled via initvar while the engine fallback is off, so the demo disc (no initvar table) would otherwise mute a feature the retail game enables.

Recent (banter): party banter and area comments now run on the world tick, ported to the letter from [`docs/engine/specs/banter.md`](docs/engine/specs/banter.md) — the frequency/probability gates, the INTERACT.2DA cell law (`* s c i I C`), verbal-constant slot picking with vcremap, the `BanterBlock*` mutes, BeginDialog's BD_INTERACT/BD_NOEMPTY aborts, and the 16 % area comment with its day/night rows, with `BanterBlockFlag`/`BanterBlockTime`/`Interact` as script actions. The demo ships none of the five banter tables, so this is a fidelity port proven by 27 synthetic-table tests — nothing speaks on the disc yet, but the seam (`actor.verbalRefs`, `game.banterTables`) is ready when real data arrives.

Recent (status HUD): the `#status` debug line joined the window layer — it is a real `.grb-win` now (still findable as `#status`, rule 6), always open, draggable and resizable like the rest, fed through a store instead of direct DOM writes.

Recent (per-damage-type AC): armor is not one number. Opcode 0's `parameter2` bits (1 crushing / 2 missile / 4 piercing / 8 slashing) now feed the four AC modifier stats, and the hit check consults them per swing — `Actor::GetDefense` adds the modifier matching the weapon's damage type (`ConvertDamageType`, collapsed to a BG2 switch: 1→piercing, 3/7→slashing, 4→missile, else→crushing; bare fists pierce). Wearing LEAT01 from the disc now genuinely costs you 2 AC against daggers and arrows while warhammers swing at the old number. (The old plan's "op 27 = THAC0" note was wrong — BG2's 27 is acid resistance; THAC0 bonus is op 54, both backlog.)

Recent (weapon dice): equipped weapons now swing real dice. Digging the answer out of `ITMImporter.cpp` re-ported the ITM extended-header table (56-byte records — the old 28-byte "abilities" decode never existed upstream; the disc proves it, `BLUN01` reads 1d6 spd4), `findWeaponExtHeader` picks the swung melee header exactly like `GetWeaponHeaderNumber`, and `sim/combat.js` learned the sign law from `PerformAttack`: the disc stores "+N" as a positive to-hit bonus, so in THAC0 form it subtracts — a +2 warhammer (disc copy, `BLUN17`) now actually lands hits a bare hand would fumble, and its 2d4+2 dice ride the combat log. CREs weapon up at area boot; the paperdoll's weapon slot drives the player's dice.

Recent (windows): the talk window finished its move onto the window layer — `#dlg` is now a real `.grb-win`: wide (up to 880 px), bottom-centred by default, draggable and resizable like every other window (geometry persisted), with the talker's name/race/type in the head and options flowing in columns. `c` opens two windows side by side now: vitals on `#char` (HP/AC/THAC0, abilities, thieving) and the paperdoll on the new `#equip`; the inspect/debug panel flows its sections into columns so a wide window scans 2–3 side by side.

Recent (equipment effects): equipped items now change real numbers. `core/formats/effect.js` decodes the 48-byte classic effect record shared by SPL and ITM, `itm.js` parses the equipping feature block (ITMImporter.cpp:185–188), and `sim/equip-effects.js` stamps each record onto the wearer's fx queue exactly as `AddEffect` does (Inventory.cpp:173–200, Item.cpp:59–62) — unequip runs the `RemoveEquippingEffects` sweep and recomputes the same pass. Two consumers are live: **AC (opcode 0** — `unhardcoded/bg2/effects.ids`, not IESDP's EE-table 2 — where LEAT01's cap record pins AC 10→8 and rings add bonuses) and **regeneration (98)**, so vampreg's 1 HP / 2 s actually heals. AC reads are signed (`getSignedStat`), the vitals window and combat both use the recomputed line, and equipping prints “Your armor class becomes N.” into the game log.

Recent (characters & equipment): the walk sim now boots a
**pseudo-random default PC** (`sim/chargen.js`: 3d6 ability lines, a thief
kit, a starting pack, `CHMB1G1` body palette slots), and the paperdoll can
actually equip it: `sim/equip.js` ports the slot-matrix law (vendored
`unhardcoded/bg2/itemtype.2da` × disc `SLOTTYPE.2DA`, `Interface.cpp:2676–2972`)
with an `autoEquip` verb and a worn-items strip on `c`/the character sheet.
Combat facts reach the log through the new `game.onCombatEvent` seam.

Recent (game log): the message window is the **game log** — world events
only (⚔ combat, 💬 dialogue, 🧰 trade, ✨ status, 🗨 story, 🌍 travel) with
`HH:MM:SS.mmm` timestamps, per-category colors and filter chips; engine
errors stay in the debug console. Every window clamps to the live viewport
(re-clamped on resize), the dialogue window carries the talking creature's
name/race/type from the IDS tables in its head, and the trade pair opens at
the click point with a "⌖ center pair" verb and
"You"/"Container" side tags.

Recent (M5): the Preact overlay layer landed — message/log window, journal
window, and world-space speech bubbles all live in `apps/web/ui/` under a
reusable chrome frame that is mouse-draggable by its title bar and
mouse-resizable by edge handles, with per-window geometry persisted. Script
`DisplayString*` actions route by GemRB's `DS_*` flags; `Scriptable.overHead`
is engine state projected through the camera transform to DOM bubbles.

Recent (diagnostics): the engine is a flight recorder — variable writes,
area switches, dialog open/close, walk/attack orders, combat, world ticks,
and every resource hit/miss/recovered-breakage are logged synchronously on
GemRB's severity levels with an `[Owner]` taxonomy (`Logger.h:33–38`,
`Logging.cpp:40`); the viewer's `#loglevel` dropdown (also `?grbLog=debug`
or `grbLogger` in DevTools) filters the stream live.

Recent (viewer): ARE/CRE actors draw their real body BAMs — animated at
GemRB's 15 fps `Animation::NextFrame` clock (ported literally, pinned by
tests) with idle/walk stance cycles per compass orientation — with TLK
long-name labels above each sprite. Body resolution now follows GemRB's own
law: CRE `AnimID` → floor row of **`avatars.2da`** (GemRB's engine data,
vendored under `packages/core/src/data/unhardcoded/` and mounted as the
lowest-precedence resource sources) → per-animation-type stance suffix law
(CODE_MIRROR/VHR2/LR/LR3/TWENTYTWO) picks the exact BAM file and cycle, so
golems draw brown clay (`MGLCG11`) instead of a rainbow-corrupt family, and
creatures whose animIDs are real BG2 values (Cambion, Shadow Thieves,
duergars, Ulvaryl) draw instead of staying dots. Canvas z-order law: art → debug grid
dots → sprites (painter-sorted by feet-row `Pos.y`, like GemRB) → markers →
system text; HUD DOM above all. New view toggles (`#follow` free-scroll,
`#grid` passable-cell dots with room-scale fade, `#hl-*` per-type highlight
filters); default boot area is AR0602. The full upstream draw/z-order stack
is documented in [`docs/engine/specs/rendering-order.md`](docs/engine/specs/rendering-order.md).

Recent (animation): BAM V1 cycle indices now resolve through the **FLT**
(Frame Lookup Table) exactly like GemRB's `CacheFLT`/`GetCycle`
(`BAMImporter.cpp:233`, `AnimationFactory.cpp:36`) — previously cycles indexed
the physical frame array and creatures drew each other's art. Stance→cycle
selection follows the real avatars.2da laws (round 22, above); the probed
ONE_FILE block law (`CharAnimations.cpp:1242/:1281`) and layout ladder
(16-, 9-, 8-orientation families + single-loop bodies, facing folded
`ReduceToHalf`-style) remain as the fallback for animation types the table
law does not cover yet; standing creatures gliding on walk art is GemRB law
(READY/WALK share a block). A background-free creature sheet harness
(`apps/web/anim-harness.html`, e2e-tested; `?creatures=ALL` sweeps the whole
bundle; the header's **harness…** button opens it against the same install)
proves every block × orientation decodes real art. Hover a creature and press
`i` (or shift-click / right-click it) to open the **creature inspector**: a
draggable window with the full parsed CRE (stats, saves, APR in GemRB's
`N/2` display, IDS-resolved class/race, items with equipped markers, scripts)
plus live sim state refreshed while open — one place to verify the
get→parse→store→show→update chain for every creature field. The header's
**scripts…** button opens the **script harness**: pick an area and it decodes
every compiled BCS that area references (area script, ARE actor overrides,
CRE script slots), showing each IF/THEN block with every trigger/action id
resolved through `TRIGGER.ids`/`ACTION.ids` and tallying the unresolved ones —
the script-runner port's coverage report per area. The **dialogs…** button
opens the **dialog harness**: pick an area and it lists every DLG referenced
by its ARE actors (or load any resref directly), rendering states with their
raw script triggers, NPC lines resolved through `dialog.tlk`, and the
transition tables with `IE_DLG_TR_*` flags, conditions/actions, journal refs
and cross-dialog links — the dialog system's parse smoke-test and dialogue
browser at once. The full law is in
[`docs/engine/specs/actor-animations.md`](docs/engine/specs/actor-animations.md).

See [`docs/engine/decisions.md`](docs/engine/decisions.md) for the dated log
of design decisions and [`docs/engine/implementation-plan.md`](docs/engine/implementation-plan.md) §0
for the current position in the execution order.

## Stack decisions

- Plain JavaScript ES modules + JSDoc types — **no TypeScript compilation**, no transpiling.
- **Node.js first**: `npm install` + `node --test` run everything; Bun is deferred (may return
  if we later pick Electrobun). Biome as linter/formatter (`npm run check`), esbuild as the
  only bundler (devDep, for the web host only — the core stays bundler-agnostic ESM).
- Engine core (`packages/core`) has **zero runtime dependencies** and must not import
  `node:*` or browser APIs — everything platform-specific is injected (filesystem,
  compression, clock, …).
- Engine behavior specs (tick loop, scripts, effects, movement, dialog, saves)
  live in [`docs/engine/`](docs/engine/) — grounded in verified GemRB source
  behavior; [`docs/engine/implementation-plan.md`](docs/engine/implementation-plan.md)
  sequences what gets ported next and what stays mocked until it matters.
- Hosts: Node.js CLI first; browser and Electron/Apple-silicon shells come with M2+.
- License: GPL-2.0-or-later (behavioral port of GemRB, GPL-2.0-or-later). Upstream
  reference checkout is pinned at `_blobs_/gemrb-master` (read-only, never shipped).

## Layout

```
packages/core            dependency-free engine (formats, resources, …)
packages/platform-node   Node filesystem + compression adapters
packages/platform-web    browser adapters (File System Access API, CompressionStream)
apps/cli                 inspect/developer CLI
apps/web                 browser host: area floor viewer (pan/zoom; esbuild-bundled)
scripts/                 data extraction (BG2 demo ISO) + web dev server
tests/fixtures           synthetic + GPL demo fixtures
docs/                    architecture, compatibility, milestones notes
port-manifest.json       source-to-target porting status (machine-readable)
```

## Usage

```sh
npm install
npm test                       # all unit tests (node --test)
npm run check                  # biome lint + format
node apps/cli/index.js inspect _blobs_/gemrb-master/demo   # inspect the GemRB demo game data
npm run dev                    # browser host → http://127.0.0.1:8080/ (esbuild watch + serve)
```

`npm run build:web` produces a single `apps/web/dist/main.js` bundle; `npm run dev`
bundles the same way on every change (esbuild watch), serves `apps/web` only — the
repo and `_blobs_` stay out of reach — and reloads the browser via esbuild's
`/esbuild` SSE endpoint. Game data never crosses HTTP: the page reads your picked
folder through the File System Access API. Open it in
Chrome/Edge, click **Open game folder…**, and select an extracted game root —
the same one `scripts/extract-bg2-demo.sh` publishes (e.g. `_blobs_/bg2-demo/game`).
Areas are listed from `mastarea.2da`; floor tiles compose via the same
ARE→WED→TIS pipeline as the CLI.

To point it at a real (purchased) BG2 installation, pass its directory — never
commit game data to this repository.

## Test data locations

- `_blobs_/gemrb-master/demo` — GemRB's redistributable demo game (GPL fixtures
  are copied from here into `packages/core/test/fixtures/gemrb-demo/`).
- `_blobs_/bg2-demo/game` — canonical BG2 demo data root (chitin.key,
  dialog.tlk, `data/*.bif`, `override/`) used to exercise the loaders against
  shipped data. Build it from the original ISO with
  [`scripts/extract-bg2-demo.sh`](scripts/extract-bg2-demo.sh); the ISO
  source and layout rationale are documented in
  [`docs/bg2-demo-data.md`](docs/bg2-demo-data.md). Its bytes must stay out
  of git.
- Everything above is commercial or extractable data and is **local only,
  never committed**. One exception: the GemRB source backup below — free
  software, not game data.

## Upstream GemRB — our oracle, and our thanks

This project is a behavioral port of [GemRB](https://gemrb.org), the free
(open-source, GPL-2.0-or-later) Infinity Engine runtime. Every mechanic in
these packages was first read out of GemRB's C++ and re-expressed in
JavaScript; when we hit a question about how the engine _actually_ behaves,
GemRB's source is the answer.

To keep that oracle durable, the exact upstream checkout we port from is
committed at [`_blobs_/gemrb-master.zip`](_blobs_/gemrb-master.zip) —
GitHub archive of `gemrb/gemrb` at commit
`cf82209b9b668ffb3ff888dc64080214044cc304` (master, 2026-11-05). Extract it
to `_blobs_/gemrb-master/` (the path all `File.cpp:NNNN` citations resolve
against); the extracted tree stays untracked, the zip is the source of
truth. GemRB's own GPL-2.0-or-later license (in `COPYING` inside the archive)
also covers any vendored GemRB asset — e.g. `gemrb/unhardcoded/` engine
configuration tables, which are part of GemRB's own distribution, not of the
game install; those may be vendored into `packages/core/src/data/` with a
provenance note in [`docs/engine/decisions.md`](docs/engine/decisions.md).

We owe this project's existence to the GemRB team and contributors —
a couple of decades of patient reverse engineering of the Infinity Engine,
documented in the open, plus the IESDP community behind
[the file-format documentation](https://gemrb.org/iesdp/) this port leans on
every day (mirrored at [`docs/refs/iesdp`](docs/refs/iesdp)). Thank you —
this port exists because you made the originals free.
