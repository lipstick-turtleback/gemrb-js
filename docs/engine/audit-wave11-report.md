# Audit wave 11 report — six-verifier whole-project parity + quality sweep (2026-12-02/03)

**What this is.** A read-only, whole-project audit driven by **six** verifier
subagents, each owning a slice of the tree, followed by a fixing pass. Every
finding carries a JavaScript `file:line` **and** a GemRB oracle cite (paths
relative to `_blobs_/gemrb-master/gemrb/`). The verifiers also re-checked the
still-open rows of the two previous sweeps
([`audit-truthfulness-sweep-2026-12-02.md`](audit-truthfulness-sweep-2026-12-02.md),
[`audit-wave10-report.md`](audit-wave10-report.md)) and classified them
STILL-OPEN / NOW-FIXED / DISPROVEN.

**Baseline.** Branch `truthfulness-sweep`, HEAD **`6cc20b73`**, 2026-12-02/03 UTC.
The fixing pass ran against the working tree at the same HEAD.

**Method / honesty.** Each verifier read its files against the matching `.cpp` /
`.py` and declares its own in-depth share (`full` / `partial` / `census`). The
shares are low (12–33 % of the slice) because the slices are 20 k–37 k lines;
`census` means "function/constant inventory diff and targeted greps", and is
labelled as such rather than claimed clean. Raw per-slice reports:
`grb-tmp/audit-w11-{world,scriptable,effects,uicore,guisc,services}.md`
(gitignored).

## Slices

| slice        | scope                                                                                                                                                  |   lines | new P0 | new P1 | new P2 | HIGH/MED known rows re-verified                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------: | -----: | -----: | -----: | --------------------------------------------------- |
| `world`      | `core/Game`, `Map*`, `Tile*`, `Searchmap`, `PathFinder*`, `WorldMap`, `SaveGame*`, `Region`/`Geometry`/`Polygon`, `FogRenderer`, `data/**`, `apps/cli` |   ~25 k |      1 |      2 |      6 | 19 rows (2 open, 14 fixed, 1 disproven, 2 accepted) |
| `scriptable` | `core/Scriptable/**` (Actor 11 k), `CharAnimations`, `Animation*`, `Avatars`, `Paperdoll`, `PolymorphCache`, sprite/palette layer                      |  20 066 |      0 |      0 |      6 | 25 rows (14 open, 8 fixed, 3 disproven)             |
| `effects`    | `Effect*`, `OpcodeRegistry`, `Projectile*`, `Spell*`, `Item*`, `Inventory`, `LevelUp`, `DualClass`, `Store*`, `FX`/`IWD`/`PST` opcodes, `EFFImporter`  |  23 091 |      1 |      3 |      3 | 20 rows (3 open, 15 fixed, 1 clean, 1 out)          |
| `uicore`     | `core/GUI/**`, `Interface`, `CharGen`, `FontManager`, `DisplayMessage`, `KeyMap`, `Video/**`, GUI/bitmap importers                                     |  26 232 |      1 |      4 |      5 | 3 rows (1 open, 2 fixed)                            |
| `guisc`      | `GUIScripts/**` (82 modules), `plugins/GUIScript/**`, `apps/game/**`, `platform-web`                                                                   | ~33.6 k |      0 |     16 |     10 | 40 rows (21 open, 17 fixed, 2 disproven)            |
| `services`   | `boot.js`, `index.js`, resource/stream/string/log/system layers, infra classes, format importers, audio/video cores, `platform-node`, `scripts/**`     |   ~35 k |      0 |      4 |      5 | 10 rows (8 open, 8 fixed)                           |

## P0 (behavioural divergences) — all fixed in the same round

| #              | where                                                   | what                                                                                                                                                                                                                                                                                                                                                                                    | oracle                                                             | status                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W11-TS-P0-1    | `core/Scriptable/Actor.js:5812`                         | `hitter?.type` (property is `Type`) → `damager` always null: the `<DAMAGER>` damage messages and the `DR_IMMUNE && damager` branch were dead                                                                                                                                                                                                                                            | `Scriptable.h` `Type`, `Actor.cpp:4583–4680`                       | **fixed r1694** + pin `r1694-truthfulness-highs.test.js`                                                                                                                                                          |
| W11-TS-P0-2    | `core/Game.js:291`                                      | _claimed_ `getPC(onlyAlive)` let a dead PC consume a slot                                                                                                                                                                                                                                                                                                                               | `Game.cpp:222–239`                                                 | **DISPROVEN** — upstream's `--slot` is outside the `IsAlive` test, so the slot **is** the array index and a dead occupant yields nullptr. The port already matched; the sweep misread it. Comment corrected + pin |
| W11-TS-P0-3    | `core/GUI/GameControl.js:1610–1624`                     | controller switch compared numeric `ce.button` against `"Y"/"X"/"BACK"` (Y/X/BACK dead) and `default` returned `false` instead of the View chain (A/B/stick/START/GUIDE lost)                                                                                                                                                                                                           | `GameControl.cpp:2491–2504`, `EventMgr.h:73–89`                    | **fixed r1694** + pin; `gamecontrol-core-seams.test.js` re-pinned off the string law                                                                                                                              |
| W11-TS-P0-4    | `GUIScripts/GUISTORE.js` (store panes)                  | (a) shopping rows never carried `LeftIndex`/`RightIndex` → `OpenBag` always took row 0; (b) the heal window's `ValueChange` binding was overwritten by a later `update` → `TopIndex` never synced; (c) `SetupScrollBar` never bound its dictionary variable (identify/heal/rumour/steal columns stuck on row 0); (d) `ButtonState.ENABLED` did not exist (`IE_GUI_BUTTON_ENABLED == 0`) | `GUISTORE.py:104–109,346,355,446,455,529,743`; `GUIDefines.py:115` | **fixed r1694** + 4 pins                                                                                                                                                                                          |
| W11-TS-P0-5    | `GUIScripts/GUIINV.js:79`, `InventoryCommon.js:345`     | (a) `selectPickerColor(svc, stat)` called without `pc` → TypeError on the clothing-colour buttons; (b) `slot ? …` treated 0-based slot 0 (helmet) as empty → no handlers                                                                                                                                                                                                                | `PaperDoll.py:330–334`, `InventoryCommon.py:806–813`               | **fixed r1694** + pin                                                                                                                                                                                             |
| W11-TS-P0-6    | `GUIScripts/DualClass.js:414`, `LUProfsSelection.js:88` | (a) priest spells learned _before_ the core seam stripped the old class's casting → dual-classing into a priest yielded no spells; (b) the kit's own weapprof column (`kitlist.PROFICIENCY`) was ignored → kitted PCs got the base class's caps                                                                                                                                         | `DualClass.py:167–182,214`, `LUProfsSelection.py:228–241`          | **fixed r1694**                                                                                                                                                                                                   |
| W11-EFF-P0-1   | `plugins/PSTOpcodes/PSTOpcodes.js:840,888`              | overlay VVC lifetime subtracted `gameTime` (per-AI-update clock) where the oracle subtracts `Game::Ticks` (per-frame) → every PST overlay VVC lived far too long                                                                                                                                                                                                                        | `PSTOpcodes.cpp:947,1003`                                          | **fixed r1694**                                                                                                                                                                                                   |
| W11-UI-P0-1    | `core/GUI/GameControl.js:1610`                          | same finding as W11-TS-P0-3 (both verifiers found it independently)                                                                                                                                                                                                                                                                                                                     | —                                                                  | fixed r1694                                                                                                                                                                                                       |
| W11-WORLD-P0-1 | `core/Game.js:1256`                                     | `getGlobalTint()` read the hour from `svc().getHour`, which the boot services never supplied → `?? 0` pinned every outdoor/day-night area to the **night** tint at all hours (dusk unreachable, daytime never null)                                                                                                                                                                     | `Game.cpp:2205–2212` (`core->Time.GetHour(GameTime)`)              | **fixed r1694** + pin                                                                                                                                                                                             |

## P1 — fixed in this round

| #              | where                                     | what                                                                                                                                                                                                                                                                                                    | oracle                                                    |
| -------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| W11-SCR-3      | `Actor.js:3124`                           | 3ed poison saves passed feat **names** into `hasFeat(feat)` (index math needs the enum) → always tested bit 0                                                                                                                                                                                           | `Actor.cpp:3329–3330,10442–10451`                         |
| W11-SCR-4      | `PCStatStruct.js:355,372`                 | favourite resrefs compared case-sensitively; `ResRef` equality is `strnicmp`                                                                                                                                                                                                                            | `PCStatStruct.cpp:186–216`, `ie_types.h:104`              |
| W11-SCR-5      | `Actor.js:3954`                           | `WeaponIneffective` spoken by the defender; upstream the **attacker** speaks (autopause keeps the defender)                                                                                                                                                                                             | `Actor.cpp:7808–7811`                                     |
| W11-SCR-6      | `Actor.js:3792`                           | specific damage bonus resolved `"DamageBonusModifier"`; the stat is `"DamageBonusModifier2"`                                                                                                                                                                                                            | `Actor.cpp:228–229,7832`                                  |
| W11-SCR-7      | `Actor.js:2302`                           | ranged-target +4 read `target.weaponInfo[target.usedLeftHand]`; upstream indexes the **attacker's** hand                                                                                                                                                                                                | `Actor.cpp:7113`                                          |
| W11-SCR-8      | `Actor.js:2929`                           | `svc().IMM_GUARDIAN` defaulted to `0`; the mask is `0x80000000` → Guardian Mantle immunity could never fire                                                                                                                                                                                             | `EffectQueue.h:77`                                        |
| W11-SCR-9      | `Actor.js:2958–2968`                      | `isDualWielding`/`getWeapon`/`usedWeaponPresent`/`getStars` seams had **no default** and no boot supplier → single-weapon / sword-and-shield style AC, the dual-wield to-hit branch and IWD2's off-hand +2 APR were dead code                                                                           | `Actor.cpp:7246–7263,7075–7086,6700–6704`                 |
| W11-SCR-10     | `Actor.js:2159,2220,2266`                 | stale cites for `GetNumberOfAttacks`/`GetTHAbilityBonus`/`GetToHit`                                                                                                                                                                                                                                     | `Actor.cpp:6689–6714,7162–7210,7070–7150`                 |
| W11-UI-1       | `core/Interface.js:2241`                  | scroll-cursor cycle could not reproduce the `uint8_t` wrap: orient 14/15 gave cycle 0, upstream 7                                                                                                                                                                                                       | `Interface.cpp:3616–3622`                                 |
| W11-UI-2       | `core/GUI/Window.js`                      | missing `IsOpaque()` override (window opaque iff `AlphaChannel` clear) → dirty-region culling and `hitTest` diverged both ways                                                                                                                                                                          | `Window.h:139`, `View.cpp:491–498`                        |
| W11-UI-3       | `plugins/BMPImporter/BMPImporter.js:194`  | `normShift` compared the unsigned mask with a signed `0xff << 24` → `0xFF000000` gave shift 0, alpha rendered as red on V3/V5 `BI_BITFIELDS`                                                                                                                                                            | `BMPImporter.cpp:101–116`                                 |
| W11-UI-4       | `core/GUI/TextArea.js`                    | missing the forced `IsOpaque() == false` override                                                                                                                                                                                                                                                       | `TextArea.h:131`                                          |
| W11-UI-5       | `core/GUI/ScrollBar.js:121`               | `scrollDelta` early-out read only `p.y`; upstream reads the selected axis (`SLIDER_HORIZONTAL ? p.x : p.y`)                                                                                                                                                                                             | `ScrollBar.cpp:47–58`                                     |
| W11-EFF-P1-1   | `core/EffectQueue.js:1163,1243`           | unknown delay type / unknown `FX_RESULT` logged ERROR and continued; upstream `error()` is FATAL + throw                                                                                                                                                                                                | `EffectQueue.cpp:1249,1311`                               |
| W11-EFF-P1-2   | `core/Spell.js` (11 cites)                | function-range cites re-pinned (`GetCastingDistance` 330–355 not 288–313, `GetEffectBlock` 189–289, `AddCastingGlow` 77–187, `GetProjectile` 291–328, `ContainsDamage/TamingOpcode`, `AdjustPSTDurations`, `AddSpellFocusBonus`; the `Spell.cpp:1346` copy-ctor cite became `Scriptable.cpp:1348–1349`) | `core/Spell.cpp`                                          |
| W11-EFF-P1-3   | `core/Store.js` (17 cites)                | whole cite batch was off by −6…−13                                                                                                                                                                                                                                                                      | `core/Store.cpp`                                          |
| W11-EFF-P1-4   | `core/EffectQueue.js:1104`                | `ProbabilityRangeMax` from a stat was not truncated to `ieWord`                                                                                                                                                                                                                                         | `EffectQueue.cpp:1151`                                    |
| W11-SVC-1      | `core/Inventory.js:1846`                  | `getUsedWeapon` could ask for the module-level `SLOT_MAGIC` on an inventory smaller than the last loaded `slottype.2da` → `InvalidSlot` throw (upstream cannot: both come from one table). Guard is a documented port addition for multi-engine/harness processes                                       | `Inventory.cpp:1561–1597`                                 |
| W11-SVC-2      | `plugins/ACMReader/ACMReader.js`          | filler modes 1, 2, 25, 28, 30, 31 are `return0` — a graceful end-of-block; the port threw and lost the whole sound                                                                                                                                                                                      | `unpacker.cpp:46–51,128–130`, `ACMReader.cpp:66–68,81–86` |
| W11-SVC-3      | `plugins/IDSImporter/IDSImporter.js:92`   | cited `TableMgr.cpp:63–69`, which does not exist                                                                                                                                                                                                                                                        | `IDSImporter.cpp:100–112`                                 |
| W11-SVC-4      | `core/System/VFS.js:96`                   | stale `ResolveCase` range                                                                                                                                                                                                                                                                               | `VFS.cpp:318–347,349–375`                                 |
| W11-SVC-5      | `boot.js:2226`                            | the missing-gametime fallback substituted the vendored BG2 table silently where upstream throws → now a rule-12 WARNING                                                                                                                                                                                 | `Interface.cpp:896–902`                                   |
| W11-SVC-6      | `core/System/FileFilters.js:31`           | `EndsWithFilter` was signed (`fname.slice(negative)` counted from the end), upstream's `size_t fpos` wraps and never matches → `".abc"` was accepted for the suffix `"abc"`                                                                                                                             | `FileFilters.h:33–49`                                     |
| W11-WORLD-P1-1 | `core/IniSpawn.js:267,272`                | an invented `x !== 0 && y !== 0` test discarded a _successfully parsed_ `point=`; only a parse failure resets it                                                                                                                                                                                        | `IniSpawn.cpp:62–72`                                      |
| W11-GUI-2      | `GUIScripts/GUIMG.js:324`, `GUIPR.js:229` | the "clear the unused spell buttons" loop started at `i` instead of `i + 1`, so with no known spells (`i = -1`) it cleared **control 26**                                                                                                                                                               | `GUIMG.py:225–226` (`range(i+1, btncount)`)               |
| W11-GUI-3      | `GUIScripts/GUIOPT.js:97`                 | the version label was blanked instead of showing `GemRB.Version`                                                                                                                                                                                                                                        | `GUIOPT.py:73–74`, `GUIScript.cpp:13212`                  |
| W11-GUI-4      | `GUIScripts/GUIOPT.js:78`                 | the main Options Return button was never `MakeEscape`d                                                                                                                                                                                                                                                  | `GUIOPT.py:37–41`                                         |
| W11-GUI-5      | `GUIScripts/GUIOPT.js:486`                | the forced `Effect Text Level                                                                                                                                                                                                                                                                           | = 64` was missing                                         | `GUIOPT.py:365–366` |
| W11-GUI-6      | `GUIScripts/LevelUp.js:240`               | Done had `MakeDefault` but not `MakeEscape` (the anti-stacking guard)                                                                                                                                                                                                                                   | `LevelUp.py:76–78`                                        |
| W11-GUI-7      | `GUIScripts/ActionsWindow.js:327`         | `TamingPressed` was assignable but had no handler                                                                                                                                                                                                                                                       | `ActionsWindow.py:845–852`                                |
| W11-GUI-8      | `GUIScripts/GUISTORE.js:556`              | an ineligible row used `LOCKED`, which `Button::OnPress` does not block → clickable                                                                                                                                                                                                                     | `GUISTORE.py:1658,1687–1689`                              |
| W11-GUI-9      | `GUIScripts/GUISTORE.js:630,643`          | stock and sell prices had no `max(1, …)` floor (0-gold rows)                                                                                                                                                                                                                                            | `GUISTORE.py:1664,1676`                                   |
| W11-GUI-10     | `boot.js:3972`                            | the authored `[vars]` section and `MaxPartySize` never reached the GUI dictionary                                                                                                                                                                                                                       | `Interface.cpp:315–316`                                   |
| W11-GUI-11     | `apps/game/gui-window.js:313`             | `.catch(() => {})` on a label prefetch — a silent failure (rule 12)                                                                                                                                                                                                                                     | host seam                                                 |
| W11-GUI-1      | `core/GUI/Button.js:189`                  | `setState` range guard let `undefined` through and corrupted `ButtonState`; `ButtonState.ENABLED` (`IE_GUI_BUTTON_ENABLED`) was missing                                                                                                                                                                 | `Button.cpp:315–331`, `GUIDefines.py:115`                 |

Rule-14 wording leaks fixed: `GameControl.js:259` ("host canvas" → "presentation
surface"), `Video/Pixels.js:75` ("canvas hosts" → "an RGBA output buffer").

## P2 / still open (recorded, not fixed in this round)

- ~~`core/GUI/GameControl.js` event gates + the missing enter-game attach~~
  **fixed (r1694e)** — `attachGameControl()` ports
  `Interface.cpp:879–882` (`AddSubviewInFrontOfView(gc)`, `SetDisabled(false)`,
  `SetVisible(true)`, `Focus()`) and `runEnterGame` calls it right after the
  host's map entry. All three game-control gates now read upstream's
  `!window || window->IsDisabled() || (Flags() & IgnoreEvents)`
  (`GameControl.cpp:436,689,735,1672`) and the host-invented
  `services.ignoreEvents` seam is **deleted**. Pinned by
  `r1694-truthfulness-highs.test.js`, `r1678-reveal-details.test.js`,
  `gamecontrol-input.test.js` and the real-data `gui-spellbar.test.js`.
- ~~`core/Item.js:352`~~ **fixed (r1694b)** — `getEffectBlock` defaulted to an add-only
  plain-object queue; it now builds a real `EffectQueue` through
  `EffectQueueFactory.js`, exactly like `Spell.defaultQueue` (Item.cpp:42,
  pinned by `item.test.js` "real EffectQueue").
- ~~`core/DualClass.js:196` THAC0 row~~ **fixed (r1694b)** — `ThacoTable.GetValue(NewClassId-1, 0)`
  (`DualClass.py:229`), i.e. the zero-based class id and column 0; pinned in
  `r1689-wave10-effects-tail.test.js`. The `:126` half is **disproven**: the
  core gate mirrors `GUICommon.CanDual` (`GetPlayerStat(..., 1)` → base), while
  the per-button gate lives in `GUIScripts/DualClass.js canDualInto`, which
  already reads `pc.getStat` (modified) like `DualClass.py:429`.
- ~~`core/Interface.js` cursor mask~~ **fixed (r1694b)** — `GameControl.cursor()`
  now uses upstream's `lastCursor & ~IE_CURSOR_GRAY` (`GameControl.cpp:1288`)
  instead of the 7-bit `IE_CURSOR_MASK`.
- ~~`plugins/TLKImporter.js:229`~~ **fixed (r1694b)** — `hasAltTLK` now reads the
  importer's own `language`, fed by `parseTlk`'s header word through boot
  (`TLKImporter.cpp:83,426–431`), pinned in `r1690-wave10-plugins.test.js`.
- ~~`plugins/WAVReader.js:163–190`~~ **disproven** — the 8-bit
  unsigned→signed conversion (`(byte - 0x80) << 8`) and the bytes-vs-samples
  accounting both match `WAVReader.cpp:57–110` after r1690 W10-PLG-4; the row
  was written from the older note.
- ~~`core/AreaAnimation.js` PST `AUTOMAP_INI` dword skip; V9.1
  `AreaDifficulty`~~ **fixed (r1694b)** — `parseAre` takes a `hasFeature` options
  bag and skips the PST header dword (`AREImporter.cpp:355–357`); V9.1's
  `OrigAreaDifficulty` is parsed and resolved into `AreaDifficulty`
  1/2/4 against the average party level (`:301–320`), which `AreaCheck` and
  `IniSpawn.2da` read. Pinned in `are-writer.test.js`.
- ~~`plugins/GAMImporter` bestiary cursor~~ **fixed (r1694b)** — the bestiary is
  now read from the familiar block itself (`FamiliarsOffset` for PST, `+72` for
  the other versions, `GAMImporter.cpp:262–288`), not from whatever cursor the
  previous section left; pinned in `gam.test.js`. Upstream's own four-byte
  read/write disagreement is reproduced with a FIXME cite.
- ~~`platform-node/filesystem.js:202–220`~~ **fixed (r1694b)** — `EEXIST` counts as
  created, like `VFS.cpp:452` (the odd shape is logged); `scripts/mem-watchdog.mjs`
  now matches the checkout as a **path prefix** per argv token, and its predicate
  is exported and pinned (`scripts/mem-watchdog.test.js`).
- `scriptable` P2 batch: Door sound preset/channel, `stances.2da` junk-name id,
  shadow-palette aliasing, the inventoried `services.updateDoor` dead seam,
  `svc().roll` fake default, a stale "spell-cast pipeline pending" header.
- `services` P2 batch: 8-line `Readiness: replaced` codec stubs (BIK/MVE/VLC/
  SDL audio+video) without a decisions cite, `PosixFile.js:105–107` silent
  `write()` on a read-only handle.
- Known-open rows carried over: `W10-OPC-15` (~150 shortened `fx_*` handler
  names), `W10-OPC-16` (245 optional-seam calls vs 25 log sites), the
  `w10-guisc` LOW batch, `W10-PLG-3`.

## Disproven in this round

- **`getPC(onlyAlive)`** (W11-TS-P0-2 above) — upstream's decrement is
  unconditional, so the port's array indexing is correct. Pinned.
- `plugins/TISImporter` `pvrzName` night-`N` claim (from the truthfulness sweep)
  — re-read against `TISImporter.cpp` and disproven by the `uicore` verifier.

## What the verifiers confirmed clean

`core/Effect.js` (all constants, clone/equals/persistent/prepareDuration),
`core/GUI/WindowManager.js` (all methods vs `WindowManager.cpp:60–807`),
`core/GUI/Tooltip.js`, `plugins/CHUImporter` (full), `plugins/BMPImporter`
(apart from the mask), `core/GameData` vendored-table reads, and the byte
identity of every file under `packages/engine/src/data/**` against the pinned
GemRB checkout.

## Cross-cutting theme

Three of the six slices independently landed on the same two families:

1. **A seam whose default was not the law.** `services.<x>?.()` with no default
   (or a fake default) turns a ported branch into dead code while the code still
   reads correctly: `isDualWielding`/`getWeapon`/`usedWeaponPresent`/`getStars`,
   `hasFeat` (name vs enum), `IMM_GUARDIAN`, `updateDoor`, `tlk.language`. The
   rule that keeps fixing this: **a seam default must be the actor's/engine's own
   method**, and `grep` for every `services.<name>` must find a provider.
2. **Sign/width and clock.** Seven of the P0/P1 rows are a JS number standing in
   for an unsigned or 8/16-bit C++ field (`normShift`, `EndsWithFilter`'s
   `size_t`, `getScrollCursorSprite`'s `uint8_t`, `ProbabilityRangeMax`'s
   `ieWord`, `isDualWielding`'s `usedLeftHand` 0/1) or the wrong clock
   (`gameTime` vs `Ticks`). Both classes are invisible until a boundary value is
   hit, so they need the boundary in the pin.
